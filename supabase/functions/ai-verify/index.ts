// Supabase Edge Function: ai-verify
// Compares before-repair and after-repair images using Gemini Vision (server-side only).
// Deploy with: supabase functions deploy ai-verify

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';

const allowedOrigin = Deno.env.get('ALLOWED_ORIGIN') || '*';
const corsHeaders = {
  'Access-Control-Allow-Origin': allowedOrigin,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const RETRYABLE_STATUSES = new Set([429, 503]);
const MAX_TRANSIENT_RETRIES = 1;
const DEFAULT_RETRY_DELAY_MS = 1000;

function computeRetryDelayMs(res: Response): number {
  const retryAfter = res.headers.get('Retry-After');
  if (retryAfter && /^\d+(\.\d+)?$/.test(retryAfter.trim())) {
    const ms = Number(retryAfter.trim()) * 1000;
    return Math.min(2500, Math.max(250, ms));
  }
  return DEFAULT_RETRY_DELAY_MS;
}

async function fetchGeminiWithBoundedRetry(
  endpoint: string,
  body: Record<string, unknown>
): Promise<{ res: Response; retried: boolean }> {
  let attempt = 0;
  let retried = false;
  while (true) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok || !RETRYABLE_STATUSES.has(res.status) || attempt >= MAX_TRANSIENT_RETRIES) {
      return { res, retried };
    }
    retried = true;
    attempt += 1;
    const delayMs = computeRetryDelayMs(res);
    // Drain body cleanly before retrying
    await res.body?.cancel().catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  // Require Bearer JWT header (verify_jwt is enabled by default in Supabase Edge Functions)
  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return new Response(
      JSON.stringify({ error: 'Authentication required.' }),
      { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  try {
    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: 'GEMINI_API_KEY not configured.', fallbackRequired: true }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const {
      beforeBase64,
      afterBase64,
      mimeType = 'image/jpeg',
      beforeMimeType,
      afterMimeType,
      category,
      description,
      language = 'en',
    } = await req.json();

    const resolvedBeforeMime = beforeMimeType || mimeType;
    const resolvedAfterMime = afterMimeType || mimeType;
    const langName =
      language === 'hi' ? 'Hindi (हिन्दी)' : language === 'te' ? 'Telugu (తెలుగు)' : 'English';

    const prompt = `You are CivicPulse Resolution Verifier. Compare the BEFORE complaint photo (first image) and AFTER repair photo (second image) for a "${category}" issue: "${description}".
Never claim proof conclusively. Flag uncertain or mismatched images for manual review.
Write summary and checks[].label / checks[].detail in ${langName}.
Return ONLY valid JSON:
- assessmentStatus ("likely_improved" | "uncertain_manual_review" | "issue_persists" | "unrelated_image")
- confidence (0.0 to 1.0)
- summary (concise 1-2 sentences in ${langName})
- checks (array of 4 objects: { label, passed: true | false | "uncertain", detail })`;

    const geminiModel = Deno.env.get('GEMINI_MODEL') || 'gemini-3.8-flash';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${apiKey}`;
    const { res, retried } = await fetchGeminiWithBoundedRetry(endpoint, {
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: resolvedBeforeMime, data: beforeBase64 } },
            { inline_data: { mime_type: resolvedAfterMime, data: afterBase64 } },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.1,
        thinkingConfig: { thinkingLevel: 'low' },
      },
    });

    if (!res.ok) {
      return new Response(
        JSON.stringify({
          error: 'Upstream Gemini error',
          status: res.status,
          model: geminiModel,
          retried,
          fallbackRequired: true,
        }),
        { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const payload = await res.json();
    const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return new Response(
        JSON.stringify({ error: 'Invalid JSON returned from model.', fallbackRequired: true }),
        { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({
        ...parsed,
        provider: 'gemini_edge',
        model: geminiModel,
        caveat: 'Automated visual comparison assists review only; final approval requires an authorized municipal reviewer.',
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch {
    return new Response(
      JSON.stringify({ error: 'AI verification request failed.', fallbackRequired: true }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});

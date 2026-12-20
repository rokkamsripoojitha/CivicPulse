// Supabase Edge Function: ai-analyze
// Deploy with: supabase functions deploy ai-analyze
// Set secret securely: supabase secrets set GEMINI_API_KEY=your_key_here
// NEVER expose GEMINI_API_KEY in frontend code.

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
        JSON.stringify({ error: 'GEMINI_API_KEY is not configured in Edge Function secrets.', fallbackRequired: true }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { imageBase64, mimeType, description, language = 'en' } = await req.json();
    if (!description && !imageBase64) {
      return new Response(
        JSON.stringify({ error: 'Provide an image or description for analysis.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const langName =
      language === 'hi' ? 'Hindi (हिन्दी)' : language === 'te' ? 'Telugu (తెలుగు)' : 'English';
    const prompt = `You are CivicPulse AI, a municipal civic issue analyzer for cities like Hyderabad, India.
Analyze the citizen report (language: ${langName}) and optional photo.
Write detectedIssue, explanation, and recommendedAction in ${langName}. Keep aiSummary as a concise 1-sentence English summary for municipal officers.
Return ONLY valid JSON with these keys:
- detectedIssue (concise title in ${langName})
- suggestedCategory (one of: garbage, pothole, streetlight, water_leakage, drainage, infrastructure, other)
- estimatedSeverity (one of: low, medium, high, critical)
- confidence (0.0 to 1.0 number)
- explanation (1-2 sentences in ${langName} describing what is visible/reported without overstating certainty)
- recommendedAction (1 clear municipal next step in ${langName})
- suggestedDepartmentCode (one of: SAN, RDI, WTR, DRN, ELC, GEN)
- aiSummary (concise 1-sentence English summary for authorities)
- translatedEnglish (English translation if description is Hindi or Telugu)

Citizen description: ${description || '(Image only)'}`;

    const parts: Array<Record<string, unknown>> = [{ text: prompt }];
    if (imageBase64 && mimeType) {
      parts.push({ inline_data: { mime_type: mimeType, data: imageBase64 } });
    }

    const geminiModel = Deno.env.get('GEMINI_MODEL') || 'gemini-3.8-flash';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${apiKey}`;
    const { res, retried } = await fetchGeminiWithBoundedRetry(endpoint, {
      contents: [{ parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.2,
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
        caveat: 'AI prediction — please verify before submitting or taking official action.',
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch {
    return new Response(
      JSON.stringify({ error: 'AI analysis request failed.', fallbackRequired: true }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});

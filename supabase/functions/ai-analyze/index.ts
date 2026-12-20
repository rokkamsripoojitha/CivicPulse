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

    const prompt = `You are CivicPulse AI, a municipal civic issue analyzer for cities like Hyderabad, India.
Analyze the citizen report (language: ${language}) and optional photo.
Return ONLY valid JSON with these keys:
- detectedIssue (concise title)
- suggestedCategory (one of: garbage, pothole, streetlight, water_leakage, drainage, infrastructure, other)
- estimatedSeverity (one of: low, medium, high, critical)
- confidence (0.0 to 1.0 number)
- explanation (1-2 sentences describing what is visible/reported without overstating certainty)
- recommendedAction (1 clear municipal next step)
- suggestedDepartmentCode (one of: SAN, RDI, WTR, DRN, ELC, GEN)
- aiSummary (concise 1-sentence English summary for authorities)
- translatedEnglish (English translation if description is Hindi or Telugu)

Citizen description: ${description || '(Image only)'}`;

    const parts: Array<Record<string, unknown>> = [{ text: prompt }];
    if (imageBase64 && mimeType) {
      parts.push({ inline_data: { mime_type: mimeType, data: imageBase64 } });
    }

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
        }),
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      return new Response(
        JSON.stringify({ error: 'Upstream Gemini error', detail: errText, fallbackRequired: true }),
        { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const payload = await res.json();
    const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
    const parsed = JSON.parse(rawText);

    return new Response(
      JSON.stringify({
        ...parsed,
        provider: 'gemini_edge',
        caveat: 'AI prediction — please verify before submitting or taking official action.',
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: String(err), fallbackRequired: true }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});

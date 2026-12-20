// Supabase Edge Function: ai-verify
// Compares before-repair and after-repair images using Gemini Vision (server-side only).
// Deploy with: supabase functions deploy ai-verify

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: 'GEMINI_API_KEY not configured.', fallbackRequired: true }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { beforeBase64, afterBase64, mimeType = 'image/jpeg', category, description } = await req.json();

    const prompt = `You are CivicPulse Resolution Verifier. Compare the BEFORE complaint photo (first image) and AFTER repair photo (second image) for a "${category}" issue: "${description}".
Never claim proof conclusively. Flag uncertain or mismatched images for manual review.
Return ONLY valid JSON:
- assessmentStatus ("likely_improved" | "uncertain_manual_review" | "issue_persists" | "unrelated_image")
- confidence (0.0 to 1.0)
- summary (concise 1-2 sentences)
- checks (array of 4 objects: { label, passed: true | false | "uncertain", detail })`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: beforeBase64 } },
                { inline_data: { mime_type: mimeType, data: afterBase64 } },
              ],
            },
          ],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
        }),
      }
    );

    const payload = await res.json();
    const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
    const parsed = JSON.parse(rawText);

    return new Response(
      JSON.stringify({
        ...parsed,
        provider: 'gemini_edge',
        caveat: 'Automated visual comparison assists review only; final approval requires an authorized municipal reviewer.',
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

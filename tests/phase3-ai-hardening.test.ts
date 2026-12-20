import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  isAllowedSignedSupabaseImageUrl,
  resolveVerifyImageInput,
} from '@/services/aiEngine';

/**
 * Loads an Edge Function TS file into an executable handler by stubbing
 * Deno's `serve` and `Deno.env`, and stripping TypeScript annotations with
 * Vite/esbuild's built-in transform so we execute the REAL Edge Function code!
 */
async function loadEdgeHandler(
  relPath: string,
  env: Record<string, string | undefined>,
  mockFetch: typeof fetch
): Promise<(req: Request) => Promise<Response>> {
  const esbuild = await import('esbuild');
  const abs = path.resolve(relPath);
  const rawTs = fs
    .readFileSync(abs, 'utf-8')
    .replace(/import\s*\{\s*serve\s*\}\s*from\s*'[^']+';/, '');
  const { code } = await esbuild.transform(rawTs, { loader: 'ts', target: 'es2022' });

  let captured: ((req: Request) => Promise<Response>) | null = null;
  const fakeDeno = {
    env: {
      get: (k: string) => env[k],
    },
  };
  const fakeServe = (fn: (req: Request) => Promise<Response>) => {
    captured = fn;
  };
  const fastTimeout = (fn: () => void) => setTimeout(fn, 1);

  const runner = new Function(
    'Deno',
    'serve',
    'fetch',
    'setTimeout',
    'Response',
    code
  );
  runner(fakeDeno, fakeServe, mockFetch, fastTimeout, Response);
  if (!captured) throw new Error(`Handler not captured from ${relPath}`);
  return captured;
}

const VALID_ORIGIN = 'https://safgexample.supabase.co';
const VALID_SIGNED_COMPLAINT_URL = `${VALID_ORIGIN}/storage/v1/object/sign/complaint-images/uid-123/before.jpg?token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.validtokenvalue`;
const VALID_SIGNED_EVIDENCE_URL = `${VALID_ORIGIN}/storage/v1/object/sign/resolution-evidence/uid-456/after.png?token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.validtokenvalue`;

describe('Phase 3 AI Hardening — Edge Functions (thinkingConfig + bounded retries)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const functions = [
    {
      name: 'ai-analyze',
      file: 'supabase/functions/ai-analyze/index.ts',
      body: { imageBase64: 'AAAA', mimeType: 'image/jpeg', description: 'Pothole near gate', language: 'en' },
      sampleModelJson: {
        detectedIssue: 'Pothole',
        suggestedCategory: 'pothole',
        estimatedSeverity: 'high',
        confidence: 0.88,
        explanation: 'Deep crater visible on asphalt.',
        recommendedAction: 'Dispatch RDI team.',
        suggestedDepartmentCode: 'RDI',
        aiSummary: 'Pothole near school gate.',
        translatedEnglish: '',
      },
      expectedKeys: [
        'detectedIssue',
        'suggestedCategory',
        'estimatedSeverity',
        'confidence',
        'explanation',
        'recommendedAction',
        'suggestedDepartmentCode',
        'aiSummary',
        'provider',
        'model',
        'caveat',
      ],
    },
    {
      name: 'ai-verify',
      file: 'supabase/functions/ai-verify/index.ts',
      body: {
        beforeBase64: 'AAAA',
        afterBase64: 'BBBB',
        beforeMimeType: 'image/jpeg',
        afterMimeType: 'image/png',
        category: 'pothole',
        description: 'Pothole repair check',
      },
      sampleModelJson: {
        assessmentStatus: 'likely_improved',
        confidence: 0.85,
        summary: 'Asphalt surface appears patched.',
        checks: [
          { label: 'Distinct photo', passed: true, detail: 'Different frame.' },
          { label: 'Surface change', passed: true, detail: 'Patched surface.' },
          { label: 'Context match', passed: true, detail: 'Curb matches.' },
          { label: 'Clarity', passed: true, detail: 'Well-lit photo.' },
        ],
      },
      expectedKeys: ['assessmentStatus', 'confidence', 'summary', 'checks', 'provider', 'model', 'caveat'],
    },
  ];

  for (const fn of functions) {
    it(`${fn.name}: sends thinkingLevel='low', uses gemini-3.8-flash default, respects GEMINI_MODEL override & preserves schema`, async () => {
      const capturedBodies: any[] = [];
      const capturedUrls: string[] = [];
      const mockFetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
        capturedUrls.push(String(url));
        capturedBodies.push(JSON.parse(String(init?.body)));
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify(fn.sampleModelJson) }] } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as unknown as typeof fetch;

      // Default model
      const handler = await loadEdgeHandler(
        fn.file,
        { GEMINI_API_KEY: 'test-key-never-logged', ALLOWED_ORIGIN: 'http://localhost:5173' },
        mockFetch
      );
      const res = await handler(
        new Request(`https://example.supabase.co/functions/v1/${fn.name}`, {
          method: 'POST',
          headers: { Authorization: 'Bearer fake.jwt.token', 'Content-Type': 'application/json' },
          body: JSON.stringify(fn.body),
        })
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173');
      expect(capturedUrls[0]).toContain('/models/gemini-3.8-flash:generateContent');
      expect(capturedBodies[0].generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'low' });
      expect(JSON.stringify(capturedBodies[0])).not.toContain('"minimal"');

      const data = await res.json();
      expect(data.provider).toBe('gemini_edge');
      expect(data.model).toBe('gemini-3.8-flash');
      for (const k of fn.expectedKeys) expect(data).toHaveProperty(k);

      // Verify ai-verify preserves distinct before/after MIME types
      if (fn.name === 'ai-verify') {
        const parts = capturedBodies[0].contents[0].parts;
        expect(parts[1].inline_data.mime_type).toBe('image/jpeg');
        expect(parts[2].inline_data.mime_type).toBe('image/png');
      }

      // GEMINI_MODEL override
      const handlerOverride = await loadEdgeHandler(
        fn.file,
        { GEMINI_API_KEY: 'test-key-never-logged', GEMINI_MODEL: 'gemini-custom-test' },
        mockFetch
      );
      const res2 = await handlerOverride(
        new Request(`https://example.supabase.co/functions/v1/${fn.name}`, {
          method: 'POST',
          headers: { Authorization: 'Bearer fake.jwt.token', 'Content-Type': 'application/json' },
          body: JSON.stringify(fn.body),
        })
      );
      expect(res2.status).toBe(200);
      expect(capturedUrls[1]).toContain('/models/gemini-custom-test:generateContent');
      const data2 = await res2.json();
      expect(data2.model).toBe('gemini-custom-test');
    });

    it(`${fn.name}: retries ONCE on transient 503 and succeeds on 2nd attempt`, async () => {
      const mockFetch = vi
        .fn()
        .mockResolvedValueOnce(new Response('overloaded', { status: 503 }))
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: JSON.stringify(fn.sampleModelJson) }] } }],
            }),
            { status: 200 }
          )
        ) as unknown as typeof fetch;

      const handler = await loadEdgeHandler(fn.file, { GEMINI_API_KEY: 'test-key' }, mockFetch);
      const res = await handler(
        new Request(`https://example.supabase.co/functions/v1/${fn.name}`, {
          method: 'POST',
          headers: { Authorization: 'Bearer fake.jwt.token', 'Content-Type': 'application/json' },
          body: JSON.stringify(fn.body),
        })
      );
      expect(res.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it(`${fn.name}: retries ONCE on transient 429 and succeeds on 2nd attempt`, async () => {
      const mockFetch = vi
        .fn()
        .mockResolvedValueOnce(new Response('rate limited', { status: 429, headers: { 'Retry-After': '0.25' } }))
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: JSON.stringify(fn.sampleModelJson) }] } }],
            }),
            { status: 200 }
          )
        ) as unknown as typeof fetch;

      const handler = await loadEdgeHandler(fn.file, { GEMINI_API_KEY: 'test-key' }, mockFetch);
      const res = await handler(
        new Request(`https://example.supabase.co/functions/v1/${fn.name}`, {
          method: 'POST',
          headers: { Authorization: 'Bearer fake.jwt.token', 'Content-Type': 'application/json' },
          body: JSON.stringify(fn.body),
        })
      );
      expect(res.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it(`${fn.name}: caps retries at ONE on persistent 503 and hides raw upstream body`, async () => {
      const mockFetch = vi
        .fn()
        .mockResolvedValue(new Response('SECRET_UPSTREAM_TRACE_DO_NOT_LEAK', { status: 503 })) as unknown as typeof fetch;

      const handler = await loadEdgeHandler(fn.file, { GEMINI_API_KEY: 'test-key' }, mockFetch);
      const res = await handler(
        new Request(`https://example.supabase.co/functions/v1/${fn.name}`, {
          method: 'POST',
          headers: { Authorization: 'Bearer fake.jwt.token', 'Content-Type': 'application/json' },
          body: JSON.stringify(fn.body),
        })
      );
      expect(res.status).toBe(502);
      expect(mockFetch).toHaveBeenCalledTimes(2); // Initial + strictly 1 retry
      const text = await res.text();
      expect(text).not.toContain('SECRET_UPSTREAM_TRACE_DO_NOT_LEAK');
      const json = JSON.parse(text);
      expect(json.retried).toBe(true);
      expect(json.status).toBe(503);
      expect(json.fallbackRequired).toBe(true);
    });

    it(`${fn.name}: does NOT retry permanent errors (400, 401, 403, 404)`, async () => {
      for (const status of [400, 401, 403, 404]) {
        const mockFetch = vi
          .fn()
          .mockResolvedValue(new Response('permanent error', { status })) as unknown as typeof fetch;

        const handler = await loadEdgeHandler(fn.file, { GEMINI_API_KEY: 'test-key' }, mockFetch);
        const res = await handler(
          new Request(`https://example.supabase.co/functions/v1/${fn.name}`, {
            method: 'POST',
            headers: { Authorization: 'Bearer fake.jwt.token', 'Content-Type': 'application/json' },
            body: JSON.stringify(fn.body),
          })
        );
        expect(res.status).toBe(502);
        expect(mockFetch).toHaveBeenCalledTimes(1);
        const json = await res.json();
        expect(json.retried).toBe(false);
        expect(json.status).toBe(status);
        expect(json.fallbackRequired).toBe(true);
      }
    });

    it(`${fn.name}: rejects unauthenticated requests with 401 without calling Gemini`, async () => {
      const mockFetch = vi.fn() as unknown as typeof fetch;
      const handler = await loadEdgeHandler(fn.file, { GEMINI_API_KEY: 'test-key' }, mockFetch);
      const res = await handler(
        new Request(`https://example.supabase.co/functions/v1/${fn.name}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(fn.body),
        })
      );
      expect(res.status).toBe(401);
      expect(mockFetch).not.toHaveBeenCalled();
    });
  }
});

describe('Phase 3 AI Hardening — Signed HTTPS Image Validation & Conversion', () => {
  it('allows only signed HTTPS Supabase Storage URLs matching the configured origin', () => {
    expect(isAllowedSignedSupabaseImageUrl(VALID_SIGNED_COMPLAINT_URL, VALID_ORIGIN)).toBe(true);
    expect(isAllowedSignedSupabaseImageUrl(VALID_SIGNED_EVIDENCE_URL, VALID_ORIGIN)).toBe(true);

    // SSRF / protocol downgrade / untrusted hosts / credentials / non-signed paths
    expect(isAllowedSignedSupabaseImageUrl(VALID_SIGNED_COMPLAINT_URL.replace('https://', 'http://'), VALID_ORIGIN)).toBe(false);
    expect(isAllowedSignedSupabaseImageUrl('https://evil.example.com/storage/v1/object/sign/complaint-images/a/b.jpg?token=123456789012', VALID_ORIGIN)).toBe(false);
    expect(isAllowedSignedSupabaseImageUrl('https://169.254.169.254/latest/meta-data/?token=123456789012', 'https://169.254.169.254')).toBe(false);
    expect(isAllowedSignedSupabaseImageUrl('https://localhost/storage/v1/object/sign/complaint-images/a/b.jpg?token=123456789012', 'https://localhost')).toBe(false);
    expect(isAllowedSignedSupabaseImageUrl(`https://user:pass@safgexample.supabase.co/storage/v1/object/sign/complaint-images/a/b.jpg?token=123456789012`, VALID_ORIGIN)).toBe(false);
    expect(isAllowedSignedSupabaseImageUrl(`${VALID_ORIGIN}/storage/v1/object/public/complaint-images/a/b.jpg?token=123456789012`, VALID_ORIGIN)).toBe(false);
    expect(isAllowedSignedSupabaseImageUrl(`${VALID_ORIGIN}/storage/v1/object/sign/other-bucket/a/b.jpg?token=123456789012`, VALID_ORIGIN)).toBe(false);
    expect(isAllowedSignedSupabaseImageUrl(`${VALID_ORIGIN}/storage/v1/object/sign/complaint-images/a/b.jpg`, VALID_ORIGIN)).toBe(false);
  });

  it('converts valid data:image/* URIs and rejects invalid MIME / oversized payloads', async () => {
    const out = await resolveVerifyImageInput('data:image/jpeg;base64,/9j/4AAQ');
    expect(out.mimeType).toBe('image/jpeg');
    expect(out.base64).toBe('/9j/4AAQ');

    await expect(resolveVerifyImageInput('data:image/svg+xml;base64,PHN2Zz4=')).rejects.toThrow(/JPG, PNG, and WebP/i);
    await expect(resolveVerifyImageInput('data:image/png;base64,not!valid@b64')).rejects.toThrow(/Invalid base64/i);

    const hugeB64 = Buffer.alloc(5 * 1024 * 1024 + 100).toString('base64');
    await expect(resolveVerifyImageInput(`data:image/jpeg;base64,${hugeB64}`)).rejects.toThrow(/5 MB/i);
  });

  it('fetches valid signed HTTPS URL with credentials omit & redirect error and converts to base64', async () => {
    const sampleBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const mockFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.credentials).toBe('omit');
      expect(init?.redirect).toBe('error');
      return new Response(sampleBytes, {
        status: 200,
        headers: { 'Content-Type': 'image/png; charset=binary', 'Content-Length': String(sampleBytes.byteLength) },
      });
    }) as unknown as typeof fetch;

    const out = await resolveVerifyImageInput(VALID_SIGNED_EVIDENCE_URL, {
      allowedOrigin: VALID_ORIGIN,
      fetchImpl: mockFetch,
    });
    expect(out.mimeType).toBe('image/png');
    expect(out.base64).toBe(Buffer.from(sampleBytes).toString('base64'));
  });

  it('handles expired, unauthorized, untrusted, non-image, and oversized signed URLs gracefully without leaking tokens', async () => {
    // Expired signed URL (400/403)
    const expiredFetch = vi.fn(async () => new Response('Signature expired', { status: 400 })) as unknown as typeof fetch;
    await expect(
      resolveVerifyImageInput(VALID_SIGNED_COMPLAINT_URL, { allowedOrigin: VALID_ORIGIN, fetchImpl: expiredFetch })
    ).rejects.toSatisfy((err: Error) => /expired or inaccessible/i.test(err.message) && !err.message.includes('validtokenvalue'));

    // Untrusted origin (SSRF blocked before fetch)
    const neverCalledFetch = vi.fn() as unknown as typeof fetch;
    await expect(
      resolveVerifyImageInput('https://attacker.example/storage/v1/object/sign/complaint-images/a/b.jpg?token=secret123456', {
        allowedOrigin: VALID_ORIGIN,
        fetchImpl: neverCalledFetch,
      })
    ).rejects.toSatisfy((err: Error) => /authorized signed/i.test(err.message) && !err.message.includes('secret123456'));
    expect(neverCalledFetch).not.toHaveBeenCalled();

    // Non-image content-type
    const htmlFetch = vi.fn(async () => new Response('<html/>', { status: 200, headers: { 'Content-Type': 'text/html' } })) as unknown as typeof fetch;
    await expect(
      resolveVerifyImageInput(VALID_SIGNED_COMPLAINT_URL, { allowedOrigin: VALID_ORIGIN, fetchImpl: htmlFetch })
    ).rejects.toThrow(/JPG, PNG, or WebP/i);

    // Oversized image (>5 MB)
    const hugeFetch = vi.fn(
      async () =>
        new Response(new Uint8Array(10), {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg', 'Content-Length': String(6 * 1024 * 1024) },
        })
    ) as unknown as typeof fetch;
    await expect(
      resolveVerifyImageInput(VALID_SIGNED_COMPLAINT_URL, { allowedOrigin: VALID_ORIGIN, fetchImpl: hugeFetch })
    ).rejects.toThrow(/5 MB/i);
  });
});

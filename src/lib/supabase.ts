import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type DataMode = 'demo' | 'supabase';

const rawMode = (import.meta.env.VITE_DATA_MODE as string | undefined)?.trim().toLowerCase();
const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const supabaseAnonKey = (
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ??
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)
)?.trim();

/**
 * Safety check: refuse to boot if a privileged key is accidentally placed in frontend env!
 * Blocks BOTH:
 *  - New secret keys (`sb_secret_...`)
 *  - Legacy `service_role` JWTs
 */
export function detectServiceRoleKey(key?: string): boolean {
  if (!key) return false;
  const trimmed = key.trim();
  if (trimmed.startsWith('sb_secret_')) return true;
  const parts = trimmed.split('.');
  if (parts.length !== 3) return false;
  try {
    const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const decoded = JSON.parse(atob(normalized)) as { role?: string };
    return decoded?.role === 'service_role';
  } catch {
    return false;
  }
}

export function resolveDataModeConfig(env: {
  mode?: string;
  url?: string;
  anonKey?: string;
  publishableKey?: string;
  enableEdgeAi?: string;
}) {
  const mode: DataMode = env.mode === 'supabase' ? 'supabase' : 'demo';
  const clientKey = (env.publishableKey ?? env.anonKey)?.trim();
  const hasServiceRoleLeak = detectServiceRoleKey(clientKey);
  const envValid = Boolean(
    env.url &&
      clientKey &&
      env.url.startsWith('http') &&
      clientKey.length > 20 &&
      !hasServiceRoleLeak
  );

  let configError: string | null = null;
  if (hasServiceRoleLeak) {
    configError =
      'SECURITY ERROR: A privileged Supabase secret key (sb_secret_ or service_role JWT) was detected in frontend env vars. Remove it immediately and use only the public sb_publishable_ or anon key.';
  } else if (mode === 'supabase' && !envValid) {
    configError =
      'VITE_DATA_MODE=supabase requires valid VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (or VITE_SUPABASE_ANON_KEY) values. CivicPulse will NOT silently fall back to local Demo Mode.';
  }

  const isLive = mode === 'supabase' && envValid && !configError;
  return {
    mode,
    isSupabaseConfigured: envValid,
    isSupabaseDataConnected: isLive,
    isDemoModeActive: mode === 'demo' && !hasServiceRoleLeak,
    isEdgeAiEnabled: isLive && env.enableEdgeAi === 'true',
    configError,
  };
}

const resolved = resolveDataModeConfig({
  mode: rawMode,
  url: supabaseUrl,
  anonKey: supabaseAnonKey,
  enableEdgeAi: import.meta.env.VITE_ENABLE_EDGE_AI as string | undefined,
});

export const requestedDataMode: DataMode = resolved.mode;
export const isSupabaseConfigured: boolean = resolved.isSupabaseConfigured;
export const isSupabaseDataConnected: boolean = resolved.isSupabaseDataConnected;
export const isDemoModeActive: boolean = resolved.isDemoModeActive;
export const isEdgeAiEnabled: boolean = resolved.isEdgeAiEnabled;
export const supabaseConfigError: string | null = resolved.configError;
export const supabaseProjectOrigin: string | null = (() => {
  if (!supabaseUrl) return null;
  try {
    const parsed = new URL(supabaseUrl);
    return parsed.protocol === 'https:' ? parsed.origin : null;
  } catch {
    return null;
  }
})();

let client: SupabaseClient | null = null;

if (resolved.isSupabaseDataConnected && supabaseUrl && supabaseAnonKey) {
  client = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}

export const supabase = client;

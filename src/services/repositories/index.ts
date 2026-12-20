import {
  isSupabaseDataConnected,
  supabase,
  supabaseConfigError,
} from '@/lib/supabase';
import { createSupabaseAuthAdapter } from './supabaseAuthAdapter';
import { createSupabaseDataAdapter } from './supabaseDataAdapter';
import type { AuthRepository, DataRepository } from './types';

export type { AuthRepository, DataRepository } from './types';

let cachedAuthRepo: AuthRepository | null = null;
let cachedDataRepo: DataRepository | null = null;

/**
 * Returns the live Supabase Auth repository ONLY when explicit
 * VITE_DATA_MODE=supabase is validly configured.
 * Returns null in explicit Demo Mode (never silently switches!).
 */
export function getLiveAuthRepository(): AuthRepository | null {
  if (supabaseConfigError) throw new Error(supabaseConfigError);
  if (!isSupabaseDataConnected || !supabase) return null;
  if (!cachedAuthRepo) cachedAuthRepo = createSupabaseAuthAdapter(supabase);
  return cachedAuthRepo;
}

/**
 * Returns the live Supabase Data repository ONLY when explicit
 * VITE_DATA_MODE=supabase is validly configured.
 */
export function getLiveDataRepository(): DataRepository | null {
  if (supabaseConfigError) throw new Error(supabaseConfigError);
  if (!isSupabaseDataConnected || !supabase) return null;
  if (!cachedDataRepo) cachedDataRepo = createSupabaseDataAdapter(supabase);
  return cachedDataRepo;
}

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Profile } from '@/types/database';
import type { AuthRepository, ProfileUpdatePatch, RegisterCitizenInput } from './types';

function mapProfileRow(row: Record<string, any>): Profile {
  return {
    id: String(row.id),
    email: String(row.email),
    full_name: String(row.full_name),
    phone: row.phone ?? undefined,
    // SECURITY: Role ALWAYS comes from the server-authoritative profiles table
    role: row.role,
    department_id: row.department_id ?? null,
    preferred_language: row.preferred_language || 'en',
    locality: row.locality ?? undefined,
    avatar_url: row.avatar_url ?? undefined,
    notifications_enabled: Boolean(row.notifications_enabled ?? true),
    nearby_alerts_enabled: Boolean(row.nearby_alerts_enabled ?? true),
    is_demo: Boolean(row.is_demo ?? false),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

/**
 * Real Supabase Auth adapter.
 * NEVER trusts role information supplied by the browser; profiles.role is
 * read from PostgreSQL after JWT verification, and signUp omits role metadata
 * completely so the DB trigger always creates 'citizen'.
 */
export function createSupabaseAuthAdapter(client: SupabaseClient): AuthRepository {
  async function loadServerProfile(userId: string): Promise<Profile> {
    const { data, error } = await client
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();
    if (error || !data) {
      throw new Error(error?.message || 'Unable to load authorized user profile.');
    }
    return mapProfileRow(data);
  }

  return {
    async getSessionProfile() {
      const { data, error } = await client.auth.getSession();
      if (error || !data.session?.user) return null;
      return loadServerProfile(data.session.user.id);
    },

    async signIn(email: string, password: string) {
      const { data, error } = await client.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error || !data.user) {
        throw new Error(error?.message || 'Invalid email or password.');
      }
      return loadServerProfile(data.user.id);
    },

    async registerCitizen(input: RegisterCitizenInput) {
      const cleanPhone = input.phone?.trim() || null;
      const cleanLocality = input.locality?.trim() || null;
      const { data, error } = await client.auth.signUp({
        email: input.email.trim().toLowerCase(),
        password: input.password,
        options: {
          // SECURITY: Never send role or department_id in user metadata!
          // DB trigger handle_new_user() strictly enforces role = 'citizen' & department_id = NULL.
          data: {
            full_name: input.fullName.trim(),
            preferred_language: input.preferredLanguage || 'en',
            phone: cleanPhone,
            locality: cleanLocality,
          },
        },
      });
      if (error || !data.user) {
        throw new Error(error?.message || 'Registration failed.');
      }
      if (!data.session) {
        throw new Error(
          'Account created! Please check your email to verify your address before signing in.'
        );
      }
      // Also ensure phone/locality match if an existing profile row lacked them
      if (cleanPhone || cleanLocality) {
        await client
          .from('profiles')
          .update({
            phone: cleanPhone,
            locality: cleanLocality,
          })
          .eq('id', data.user.id);
      }
      return loadServerProfile(data.user.id);
    },

    async signOut() {
      const { error } = await client.auth.signOut();
      if (error) throw new Error(error.message);
    },

    async requestPasswordReset(email: string) {
      const redirectTo =
        typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined;
      const { error } = await client.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo,
      });
      if (error) throw new Error(error.message);
    },

    async updateProfile(actor: Profile, patch: ProfileUpdatePatch) {
      // Explicitly whitelist non-privileged columns ONLY (never role or department_id)
      const safePatch: Record<string, unknown> = {};
      if (patch.full_name !== undefined) safePatch.full_name = patch.full_name;
      if (patch.phone !== undefined) safePatch.phone = patch.phone;
      if (patch.locality !== undefined) safePatch.locality = patch.locality;
      if (patch.preferred_language !== undefined)
        safePatch.preferred_language = patch.preferred_language;
      if (patch.notifications_enabled !== undefined)
        safePatch.notifications_enabled = patch.notifications_enabled;
      if (patch.nearby_alerts_enabled !== undefined)
        safePatch.nearby_alerts_enabled = patch.nearby_alerts_enabled;

      const { data, error } = await client
        .from('profiles')
        .update(safePatch)
        .eq('id', actor.id)
        .select('*')
        .single();
      if (error || !data) {
        throw new Error(error?.message || 'Failed to update profile.');
      }
      return mapProfileRow(data);
    },

    onAuthChange(cb) {
      const { data } = client.auth.onAuthStateChange(async (_event, session) => {
        if (!session?.user) {
          cb(null);
          return;
        }
        try {
          const prof = await loadServerProfile(session.user.id);
          cb(prof);
        } catch {
          cb(null);
        }
      });
      return () => data.subscription.unsubscribe();
    },
  };
}

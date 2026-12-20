import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { toast } from 'sonner';
import {
  isDemoModeActive,
  isSupabaseConfigured,
  isSupabaseDataConnected,
  supabaseConfigError,
} from '@/lib/supabase';
import {
  authenticateUser,
  getDb,
  getStoredSessionUserId,
  registerCitizen,
  setStoredSessionUserId,
  updateUserProfile,
} from '@/services/dataStore';
import { getLiveAuthRepository } from '@/services/repositories';
import type { Profile, SupportedLanguage } from '@/types/database';

interface AuthContextValue {
  user: Profile | null;
  loading: boolean;
  isDemoMode: boolean;
  supabaseEnvDetected: boolean;
  isSupabaseLive: boolean;
  configError: string | null;
  login: (email: string, password: string) => Promise<Profile>;
  register: (input: {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
    locality?: string;
    preferredLanguage?: SupportedLanguage;
  }) => Promise<Profile>;
  logout: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  updateProfile: (
    patch: Partial<
      Pick<
        Profile,
        | 'full_name'
        | 'phone'
        | 'locality'
        | 'preferred_language'
        | 'notifications_enabled'
        | 'nearby_alerts_enabled'
      >
    >
  ) => Promise<Profile>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (supabaseConfigError) {
      setLoading(false);
      return;
    }

    let active = true;
    const liveAuth = getLiveAuthRepository();

    if (liveAuth) {
      (async () => {
        try {
          const prof = await liveAuth.getSessionProfile();
          if (active) setUser(prof);
        } catch (err) {
          console.error('Failed to load Supabase session:', err);
        } finally {
          if (active) setLoading(false);
        }
      })();
      const unsub = liveAuth.onAuthChange?.((prof) => {
        if (active) setUser(prof);
      });
      return () => {
        active = false;
        unsub?.();
      };
    }

    // Explicit Demo Mode session restore
    (async () => {
      try {
        const db = await getDb();
        const sessionId = getStoredSessionUserId();
        if (sessionId && active) {
          const found = db.users.find((u) => u.profile.id === sessionId);
          if (found) setUser(found.profile);
          else setStoredSessionUserId(null);
        }
      } catch (err) {
        console.error('Failed to restore demo session:', err);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const liveAuth = getLiveAuthRepository();
    const profile = liveAuth
      ? await liveAuth.signIn(email, password)
      : await authenticateUser(email, password);
    setUser(profile);
    toast.success(`Welcome back, ${profile.full_name.split(' ')[0]}!`);
    return profile;
  }, []);

  const register = useCallback(
    async (input: {
      fullName: string;
      email: string;
      password: string;
      phone?: string;
      locality?: string;
      preferredLanguage?: SupportedLanguage;
    }) => {
      const liveAuth = getLiveAuthRepository();
      const profile = liveAuth
        ? await liveAuth.registerCitizen(input)
        : await registerCitizen(input);
      setUser(profile);
      toast.success('Account created! Welcome to CivicPulse.');
      return profile;
    },
    []
  );

  const logout = useCallback(async () => {
    const liveAuth = getLiveAuthRepository();
    if (liveAuth) {
      await liveAuth.signOut();
    } else {
      setStoredSessionUserId(null);
    }
    setUser(null);
    toast.info('Signed out safely.');
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    const liveAuth = getLiveAuthRepository();
    if (liveAuth) {
      await liveAuth.requestPasswordReset(email);
      toast.success(`Password recovery link sent to ${email}.`);
    } else {
      toast.info(
        'Demo Mode: no email is sent. Demo account password is Demo@1234. Set VITE_DATA_MODE=supabase for real recovery emails.'
      );
    }
  }, []);

  const updateProfile = useCallback(
    async (
      patch: Partial<
        Pick<
          Profile,
          | 'full_name'
          | 'phone'
          | 'locality'
          | 'preferred_language'
          | 'notifications_enabled'
          | 'nearby_alerts_enabled'
        >
      >
    ) => {
      if (!user) throw new Error('Not signed in.');
      const liveAuth = getLiveAuthRepository();
      const updated = liveAuth
        ? await liveAuth.updateProfile(user, patch)
        : await updateUserProfile(user, patch);
      setUser(updated);
      toast.success('Profile preferences saved.');
      return updated;
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isDemoMode: isDemoModeActive,
        supabaseEnvDetected: isSupabaseConfigured,
        isSupabaseLive: isSupabaseDataConnected,
        configError: supabaseConfigError,
        login,
        register,
        logout,
        requestPasswordReset,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

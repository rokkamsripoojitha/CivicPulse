import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { toast } from 'sonner';
import { isSupabaseConfigured } from '@/lib/supabase';
import {
  authenticateUser,
  getDb,
  getStoredSessionUserId,
  registerCitizen,
  setStoredSessionUserId,
  updateUserProfile,
} from '@/services/dataStore';
import type { Profile, SupportedLanguage } from '@/types/database';

interface AuthContextValue {
  user: Profile | null;
  loading: boolean;
  isDemoMode: boolean;
  login: (email: string, password: string) => Promise<Profile>;
  register: (input: {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
    locality?: string;
    preferredLanguage?: SupportedLanguage;
  }) => Promise<Profile>;
  logout: () => void;
  updateProfile: (
    patch: Partial<Pick<Profile, 'full_name' | 'phone' | 'locality' | 'preferred_language' | 'notifications_enabled' | 'nearby_alerts_enabled'>>
  ) => Promise<Profile>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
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
        console.error('Failed to restore session:', err);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const profile = await authenticateUser(email, password);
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
      const profile = await registerCitizen(input);
      setUser(profile);
      toast.success('Account created! Welcome to CivicPulse.');
      return profile;
    },
    []
  );

  const logout = useCallback(() => {
    setStoredSessionUserId(null);
    setUser(null);
    toast.info('Signed out safely.');
  }, []);

  const updateProfile = useCallback(
    async (
      patch: Partial<Pick<Profile, 'full_name' | 'phone' | 'locality' | 'preferred_language' | 'notifications_enabled' | 'nearby_alerts_enabled'>>
    ) => {
      if (!user) throw new Error('Not signed in.');
      const updated = await updateUserProfile(user, patch);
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
        isDemoMode: !isSupabaseConfigured,
        login,
        register,
        logout,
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

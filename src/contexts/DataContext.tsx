import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { isSupabaseDataConnected, supabaseConfigError } from '@/lib/supabase';
import { getDb, resetDemoDatabase, subscribeDB } from '@/services/dataStore';
import { getCachedImageSync, hydrateImageRefs, isMediaRef } from '@/services/imageStorage';
import { getLiveDataRepository } from '@/services/repositories';
import type { DataSnapshot } from '@/services/repositories/types';
import type {
  AuditLog,
  CivicAlert,
  CommunityConfirmation,
  Complaint,
  ComplaintAssignment,
  ComplaintComment,
  ComplaintFeedback,
  ComplaintStatusHistory,
  Department,
  NotificationItem,
  Profile,
  ResolutionEvidence,
  ResolutionReview,
  Worker,
} from '@/types/database';

interface DataContextValue {
  ready: boolean;
  realtimeConnected: boolean;
  error: string | null;
  complaints: Complaint[];
  departments: Department[];
  workers: Worker[];
  statusHistory: ComplaintStatusHistory[];
  assignments: ComplaintAssignment[];
  confirmations: CommunityConfirmation[];
  resolutionEvidence: ResolutionEvidence[];
  resolutionReviews: ResolutionReview[];
  feedback: ComplaintFeedback[];
  notifications: NotificationItem[];
  comments: ComplaintComment[];
  auditLogs: AuditLog[];
  alerts: CivicAlert[];
  refresh: () => Promise<void>;
  resetDemoData: (actor: Profile) => Promise<void>;
}

const DataContext = createContext<DataContextValue | undefined>(undefined);

function resolveUrl(url?: string): string {
  if (!url) return '';
  if (!isMediaRef(url)) return url;
  return getCachedImageSync(url) || '';
}

const EMPTY_SNAPSHOT: DataSnapshot = {
  version: 1,
  departments: [],
  workers: [],
  complaints: [],
  statusHistory: [],
  assignments: [],
  confirmations: [],
  resolutionEvidence: [],
  resolutionReviews: [],
  feedback: [],
  notifications: [],
  comments: [],
  auditLogs: [],
  alerts: [],
};

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [snapshot, setSnapshot] = useState<DataSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [realtimeConnected, setRealtimeConnected] = useState(false);

  const load = useCallback(async () => {
    if (supabaseConfigError) return;
    setError(null);

    if (isSupabaseDataConnected) {
      if (!user) {
        setSnapshot(EMPTY_SNAPSHOT);
        return;
      }
      try {
        const liveRepo = getLiveDataRepository();
        if (!liveRepo) return;
        const data = await liveRepo.fetchSnapshot(user);
        setSnapshot(data);
      } catch (err: any) {
        setError(err?.message || 'Failed to load data from Supabase.');
      }
      return;
    }

    // Explicit Demo Mode
    try {
      const next = await getDb();
      await hydrateImageRefs([
        ...next.complaints.map((c) => c.image_url),
        ...next.resolutionEvidence.flatMap((e) => [e.before_image_url, e.after_image_url]),
        ...next.feedback.map((f) => f.evidence_image_url),
      ]);
      setSnapshot({
        version: next.version,
        complaints: next.complaints.map((c) => ({ ...c, image_url: resolveUrl(c.image_url) })),
        departments: [...next.departments],
        workers: [...next.workers],
        statusHistory: [...next.statusHistory],
        assignments: [...next.assignments],
        confirmations: [...next.confirmations],
        resolutionEvidence: next.resolutionEvidence.map((e) => ({
          ...e,
          before_image_url: resolveUrl(e.before_image_url),
          after_image_url: resolveUrl(e.after_image_url),
        })),
        resolutionReviews: [...next.resolutionReviews],
        feedback: next.feedback.map((f) => ({
          ...f,
          evidence_image_url: f.evidence_image_url ? resolveUrl(f.evidence_image_url) : undefined,
        })),
        notifications: [...next.notifications],
        comments: [...next.comments],
        auditLogs: [...next.auditLogs],
        alerts: [...next.alerts],
      });
    } catch (err: any) {
      setError(err?.message || 'Failed to load local demo store.');
    }
  }, [user]);

  useEffect(() => {
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        void load();
      }, 120);
    };

    load();

    // Always subscribe to local mutation notifications (ensures immediate UI updates in both Demo and Live Supabase modes)
    const unsubLocal = subscribeDB(scheduleRefresh);

    if (isSupabaseDataConnected) {
      if (!user) {
        return () => {
          if (refreshTimer) clearTimeout(refreshTimer);
          unsubLocal();
        };
      }
      const liveRepo = getLiveDataRepository();
      if (!liveRepo?.subscribeRealtime) {
        return () => {
          if (refreshTimer) clearTimeout(refreshTimer);
          unsubLocal();
        };
      }
      setRealtimeConnected(true);
      const unsubRealtime = liveRepo.subscribeRealtime(user, scheduleRefresh);
      return () => {
        if (refreshTimer) clearTimeout(refreshTimer);
        setRealtimeConnected(false);
        unsubRealtime();
        unsubLocal();
      };
    }

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      unsubLocal();
    };
  }, [load, user]);

  const resetDemoData = useCallback(
    async (actor: Profile) => {
      if (isSupabaseDataConnected) {
        throw new Error('Demo reset is disabled in live Supabase production mode.');
      }
      await resetDemoDatabase(actor);
      await load();
    },
    [load]
  );

  return (
    <DataContext.Provider
      value={{
        ready: Boolean(snapshot),
        realtimeConnected,
        error,
        complaints: snapshot?.complaints ?? [],
        departments: snapshot?.departments ?? [],
        workers: snapshot?.workers ?? [],
        statusHistory: snapshot?.statusHistory ?? [],
        assignments: snapshot?.assignments ?? [],
        confirmations: snapshot?.confirmations ?? [],
        resolutionEvidence: snapshot?.resolutionEvidence ?? [],
        resolutionReviews: snapshot?.resolutionReviews ?? [],
        feedback: snapshot?.feedback ?? [],
        notifications: snapshot?.notifications ?? [],
        comments: snapshot?.comments ?? [],
        auditLogs: snapshot?.auditLogs ?? [],
        alerts: snapshot?.alerts ?? [],
        refresh: load,
        resetDemoData,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used within DataProvider');
  return ctx;
}

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { getDb, resetDemoDatabase, subscribeDB } from '@/services/dataStore';
import type { CivicPulseDB } from '@/services/seedData';
import type {
  AuditLog,
  CivicAlert,
  CommunityConfirmation,
  Complaint,
  ComplaintComment,
  ComplaintFeedback,
  ComplaintStatusHistory,
  Department,
  NotificationItem,
  ResolutionEvidence,
  ResolutionReview,
  Worker,
} from '@/types/database';

interface DataContextValue {
  ready: boolean;
  complaints: Complaint[];
  departments: Department[];
  workers: Worker[];
  statusHistory: ComplaintStatusHistory[];
  confirmations: CommunityConfirmation[];
  resolutionEvidence: ResolutionEvidence[];
  resolutionReviews: ResolutionReview[];
  feedback: ComplaintFeedback[];
  notifications: NotificationItem[];
  comments: ComplaintComment[];
  auditLogs: AuditLog[];
  alerts: CivicAlert[];
  refresh: () => Promise<void>;
  resetDemoData: () => Promise<void>;
}

const DataContext = createContext<DataContextValue | undefined>(undefined);

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<CivicPulseDB | null>(null);

  const load = useCallback(async () => {
    const next = await getDb();
    // Shallow clone to trigger clean React re-renders
    setDb({
      ...next,
      complaints: [...next.complaints],
      departments: [...next.departments],
      workers: [...next.workers],
      statusHistory: [...next.statusHistory],
      confirmations: [...next.confirmations],
      resolutionEvidence: [...next.resolutionEvidence],
      resolutionReviews: [...next.resolutionReviews],
      feedback: [...next.feedback],
      notifications: [...next.notifications],
      comments: [...next.comments],
      auditLogs: [...next.auditLogs],
      alerts: [...next.alerts],
    });
  }, []);

  useEffect(() => {
    load();
    const unsub = subscribeDB(() => {
      load();
    });
    return unsub;
  }, [load]);

  const resetDemoData = useCallback(async () => {
    await resetDemoDatabase();
    await load();
  }, [load]);

  return (
    <DataContext.Provider
      value={{
        ready: Boolean(db),
        complaints: db?.complaints ?? [],
        departments: db?.departments ?? [],
        workers: db?.workers ?? [],
        statusHistory: db?.statusHistory ?? [],
        confirmations: db?.confirmations ?? [],
        resolutionEvidence: db?.resolutionEvidence ?? [],
        resolutionReviews: db?.resolutionReviews ?? [],
        feedback: db?.feedback ?? [],
        notifications: db?.notifications ?? [],
        comments: db?.comments ?? [],
        auditLogs: db?.auditLogs ?? [],
        alerts: db?.alerts ?? [],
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

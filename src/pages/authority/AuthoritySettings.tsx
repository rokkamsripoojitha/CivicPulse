import React from 'react';
import { toast } from 'sonner';
import { Brain, Database, RotateCcw, Settings, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { isEdgeAiEnabled, isSupabaseConfigured, isSupabaseDataConnected } from '@/lib/supabase';
import { formatDateTime } from '@/lib/utils';
import { Button, Card } from '@/components/ui/primitives';

export const AuthoritySettings: React.FC = () => {
  const { user } = useAuth();
  const { auditLogs, resetDemoData, realtimeConnected } = useData();

  const handleReset = async () => {
    if (!user) return;
    try {
      await resetDemoData(user);
      toast.success('Demo database reset to fresh Hyderabad seed state.');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Settings className="w-6 h-6 text-indigo-600" /> System Settings & Audit Logs
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Integration health, security configuration, and immutable authority action trail.
          </p>
        </div>
        {!isSupabaseDataConnected && (
          <Button variant="outline" size="sm" onClick={handleReset}>
            <RotateCcw className="w-3.5 h-3.5" /> Reset Demo Data
          </Button>
        )}
      </div>

      {/* Integration Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-5 space-y-2">
          <div className="flex items-center justify-between">
            <Database className="w-5 h-5 text-indigo-600" />
            <span
              className={
                isSupabaseDataConnected
                  ? 'rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700'
                  : 'rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800'
              }
            >
              {isSupabaseDataConnected
                ? 'CONNECTED'
                : isSupabaseConfigured
                  ? 'ENV DETECTED · DEMO'
                  : 'LOCAL DEMO'}
            </span>
          </div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Database & Storage</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isSupabaseDataConnected
              ? `Connected to live Supabase PostgreSQL + Private Storage (Signed URLs) · Realtime: ${realtimeConnected ? 'Subscribed' : 'Connecting'}.`
              : isSupabaseConfigured
                ? 'Supabase env variables detected while VITE_DATA_MODE=demo. Running explicit local Demo Mode (localStorage + IndexedDB).'
                : 'Running explicit Demo Mode (localStorage metadata + IndexedDB image storage). No cloud Supabase database is connected.'}
          </p>
        </Card>

        <Card className="p-5 space-y-2">
          <div className="flex items-center justify-between">
            <Brain className="w-5 h-5 text-indigo-600" />
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
              {isEdgeAiEnabled ? 'GEMINI EDGE' : 'FALLBACK ENGINE'}
            </span>
          </div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">AI Provider</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isEdgeAiEnabled
              ? 'Calling Gemini via secure server-side Supabase Edge Functions.'
              : 'Using transparent Local Heuristic + Canvas Fallback. No API keys are exposed in browser bundles.'}
          </p>
        </Card>

        <Card className="p-5 space-y-2">
          <div className="flex items-center justify-between">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
              ENFORCED
            </span>
          </div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Security & RBAC</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Route guards, citizen-only registration, priority override reasons, file MIME/size validation, and audit logging active.
          </p>
        </Card>
      </div>

      {/* Audit Logs */}
      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Immutable Audit Trail ({auditLogs.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Timestamp</th>
                <th className="px-4 py-2.5">Actor</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditLogs.slice(0, 25).map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{formatDateTime(log.created_at)}</td>
                  <td className="px-4 py-2.5 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                    {log.actor_name}{' '}
                    <span className="text-[10px] text-slate-400 capitalize">({log.actor_role.replace('_', ' ')})</span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                      {log.action}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

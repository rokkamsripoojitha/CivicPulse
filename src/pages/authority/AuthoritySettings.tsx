import React from 'react';
import { toast } from 'sonner';
import { Brain, Database, RotateCcw, Settings, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { isEdgeAiEnabled, isSupabaseConfigured, isSupabaseDataConnected } from '@/lib/supabase';
import { formatDateTime } from '@/lib/utils';
import { Button, Card } from '@/components/ui/primitives';

export const AuthoritySettings: React.FC = () => {
  const { user } = useAuth();
  const { auditLogs, resetDemoData, realtimeConnected } = useData();
  const { t, roleLabel } = useLanguage();

  const handleReset = async () => {
    if (!user) return;
    try {
      await resetDemoData(user);
      toast.success(t('set.resetToast'));
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Settings className="w-6 h-6 text-indigo-600" /> {t('set.title')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('set.subtitle')}
          </p>
        </div>
        {!isSupabaseDataConnected && (
          <Button variant="outline" size="sm" onClick={handleReset}>
            <RotateCcw className="w-3.5 h-3.5" /> {t('set.resetBtn')}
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
                ? t('set.badgeConnected')
                : isSupabaseConfigured
                  ? t('set.badgeEnvDemo')
                  : t('set.badgeLocalDemo')}
            </span>
          </div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">{t('set.dbTitle')}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isSupabaseDataConnected
              ? t('set.dbLive', { state: realtimeConnected ? t('set.rtSubscribed') : t('set.rtConnecting') })
              : isSupabaseConfigured
                ? t('set.dbEnvDemo')
                : t('set.dbLocalDemo')}
          </p>
        </Card>

        <Card className="p-5 space-y-2">
          <div className="flex items-center justify-between">
            <Brain className="w-5 h-5 text-indigo-600" />
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
              {isEdgeAiEnabled ? t('set.aiEdge') : t('set.aiFallback')}
            </span>
          </div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">{t('set.aiTitle')}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isEdgeAiEnabled ? t('set.aiEdgeDesc') : t('set.aiFallbackDesc')}
          </p>
        </Card>

        <Card className="p-5 space-y-2">
          <div className="flex items-center justify-between">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
              {t('set.secEnforced')}
            </span>
          </div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">{t('set.secTitle')}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('set.secDesc')}
          </p>
        </Card>
      </div>

      {/* Audit Logs */}
      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            {t('set.auditTitle', { count: auditLogs.length })}
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">{t('set.colTime')}</th>
                <th className="px-4 py-2.5">{t('set.colActor')}</th>
                <th className="px-4 py-2.5">{t('set.colAction')}</th>
                <th className="px-4 py-2.5">{t('set.colDetails')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditLogs.slice(0, 25).map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{formatDateTime(log.created_at)}</td>
                  <td className="px-4 py-2.5 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                    {log.actor_name}{' '}
                    <span className="text-[10px] text-slate-400">({roleLabel(log.actor_role)})</span>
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

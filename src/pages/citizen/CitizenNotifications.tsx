import React, { useMemo, useState } from 'react';
import { Bell, CheckCheck, AlertTriangle, CheckCircle2, Users, ClipboardCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { markNotificationRead } from '@/services/dataStore';
import { EmptyState } from '@/components/common/Controls';
import { ComplaintDetailDrawer } from '@/components/complaints/ComplaintDetailDrawer';
import { Button, Card } from '@/components/ui/primitives';
import { cn, timeAgo } from '@/lib/utils';
import type { Complaint } from '@/types/database';

export const CitizenNotifications: React.FC = () => {
  const { user } = useAuth();
  const { notifications, complaints } = useData();
  const { t } = useLanguage();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [selected, setSelected] = useState<Complaint | null>(null);

  const items = useMemo(
    () =>
      notifications
        .filter((n) => n.user_id === user?.id)
        .filter((n) => (filter === 'unread' ? !n.read : true)),
    [notifications, user?.id, filter]
  );

  const unreadCount = notifications.filter((n) => n.user_id === user?.id && !n.read).length;

  const iconFor = (type: string) => {
    switch (type) {
      case 'alert': return AlertTriangle;
      case 'verification': return CheckCircle2;
      case 'community': return Users;
      case 'assignment': return ClipboardCheck;
      default: return Bell;
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {t('notif.title')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {unreadCount === 1
              ? t('notif.unreadSingle', { count: unreadCount })
              : t('notif.unreadPlural', { count: unreadCount })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={filter === 'all' ? 'secondary' : 'outline'}
            onClick={() => setFilter('all')}
          >
            {t('common.all')}
          </Button>
          <Button
            size="sm"
            variant={filter === 'unread' ? 'secondary' : 'outline'}
            onClick={() => setFilter('unread')}
          >
            {t('notif.unreadTab', { count: unreadCount })}
          </Button>
          {unreadCount > 0 && user && (
            <Button size="sm" variant="ghost" onClick={() => markNotificationRead(user.id)}>
              <CheckCheck className="w-4 h-4" /> {t('common.markAllRead')}
            </Button>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={<Bell className="w-6 h-6" />}
          title={t('notif.emptyTitle')}
          description={t('notif.emptyDesc')}
        />
      ) : (
        <Card className="divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {items.map((n) => {
            const Icon = iconFor(n.type);
            return (
              <div
                key={n.id}
                onClick={async () => {
                  if (user && !n.read) await markNotificationRead(user.id, n.id);
                  if (n.complaint_id) {
                    const found = complaints.find((c) => c.id === n.complaint_id);
                    if (found) setSelected(found);
                  }
                }}
                className={cn(
                  'flex items-start gap-3.5 p-4 transition-colors cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60',
                  !n.read && 'bg-indigo-50/40 dark:bg-indigo-950/20'
                )}
              >
                <span
                  className={cn(
                    'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                    !n.read
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                  )}
                >
                  <Icon className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{n.title}</p>
                    <span className="text-[11px] text-slate-400 whitespace-nowrap">
                      {timeAgo(n.created_at)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                    {n.message}
                  </p>
                </div>
                {!n.read && <span className="mt-2 h-2 w-2 rounded-full bg-indigo-600 shrink-0" />}
              </div>
            );
          })}
        </Card>
      )}

      <ComplaintDetailDrawer complaint={selected} onClose={() => setSelected(null)} />
    </div>
  );
};

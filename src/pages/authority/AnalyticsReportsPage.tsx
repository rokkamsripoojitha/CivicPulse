import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LineChart,
  Line,
  Legend,
} from 'recharts';
import { Download, BarChart3 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useTheme } from '@/contexts/ThemeContext';
import { scopeComplaintsForAuthority } from '@/services/dataStore';
import { CATEGORIES, HYDERABAD_LOCALITIES } from '@/lib/constants';
import { exportToCsv } from '@/lib/utils';
import { Button, Card } from '@/components/ui/primitives';

export const AnalyticsReportsPage: React.FC = () => {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { t, categoryLabel } = useLanguage();
  const { complaints: allComplaints, departments: allDepartments, feedback } = useData();

  const complaints = useMemo(
    () => (user ? scopeComplaintsForAuthority(user, allComplaints) : []),
    [user, allComplaints]
  );
  const departments = useMemo(
    () =>
      user?.role === 'department_manager' && user.department_id
        ? allDepartments.filter((d) => d.id === user.department_id)
        : allDepartments,
    [user, allDepartments]
  );

  const gridStroke = theme === 'dark' ? '#1e293b' : '#e2e8f0';
  const tickColor = theme === 'dark' ? '#94a3b8' : '#64748b';
  const tooltipStyle =
    theme === 'dark'
      ? { backgroundColor: '#0f172a', borderColor: '#334155', color: '#f1f5f9', borderRadius: 12, fontSize: 12 }
      : { backgroundColor: '#ffffff', borderColor: '#e2e8f0', color: '#0f172a', borderRadius: 12, fontSize: 12 };

  const byLocality = useMemo(
    () =>
      HYDERABAD_LOCALITIES.map((loc) => {
        const list = complaints.filter((c) => c.locality === loc.name && c.status !== 'withdrawn');
        return {
          locality: loc.name,
          open: list.filter((c) => c.status !== 'resolved').length,
          resolved: list.filter((c) => c.status === 'resolved').length,
          total: list.length,
        };
      }),
    [complaints]
  );

  const byCategory = useMemo(
    () =>
      CATEGORIES.map((cat) => {
        const list = complaints.filter((c) => c.category === cat.id && c.status !== 'withdrawn');
        const avgPriority = list.length
          ? Math.round(list.reduce((s, c) => s + c.priority_score, 0) / list.length)
          : 0;
        return {
          name: categoryLabel(cat.id, true),
          count: list.length,
          avgPriority,
        };
      }),
    [complaints, categoryLabel]
  );

  const deptComparison = useMemo(
    () =>
      departments.map((d) => {
        const list = complaints.filter((c) => c.department_id === d.id && c.status !== 'withdrawn');
        const resolved = list.filter((c) => c.status === 'resolved').length;
        return {
          code: d.code,
          name: d.name,
          total: list.length,
          resolved,
          rate: list.length ? Math.round((resolved / list.length) * 100) : 0,
        };
      }),
    [departments, complaints]
  );

  const avgRating = feedback.length
    ? (feedback.reduce((s, f) => s + f.rating, 0) / feedback.length).toFixed(1)
    : '—';

  const handleExport = () => {
    exportToCsv(
      'civicpulse-analytics-summary.csv',
      byLocality.map((l) => ({ Locality: l.locality, Open: l.open, Resolved: l.resolved, Total: l.total }))
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-indigo-600" /> {t('ana.title')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('ana.subtitle', { rating: avgRating })}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={handleExport}>
          <Download className="w-3.5 h-3.5" /> {t('ana.exportBtn')}
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
            {t('ana.byLocalityTitle')}
          </h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byLocality} layout="vertical" margin={{ left: 24 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: tickColor }} />
                <YAxis type="category" dataKey="locality" tick={{ fontSize: 11, fill: tickColor }} width={90} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ color: tickColor, fontSize: 12 }} />
                <Bar dataKey="open" stackId="a" fill="#4F46E5" name={t('ov.openSeries')} radius={[0, 0, 0, 0]} />
                <Bar dataKey="resolved" stackId="a" fill="#10B981" name={t('ov.resolvedSeries')} radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
            {t('ana.byCategoryTitle')}
          </h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={byCategory}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: tickColor }} />
                <YAxis yAxisId="left" tick={{ fontSize: 11, fill: tickColor }} allowDecimals={false} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: tickColor }} domain={[0, 100]} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ color: tickColor, fontSize: 12 }} />
                <Line yAxisId="left" type="monotone" dataKey="count" stroke="#4F46E5" strokeWidth={2.5} name={t('ana.complaintsSeries')} />
                <Line yAxisId="right" type="monotone" dataKey="avgPriority" stroke="#F59E0B" strokeWidth={2.5} name={t('ana.avgPrioritySeries')} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card className="p-5">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
          {t('ana.deptRateTitle')}
        </h2>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={deptComparison}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: tickColor }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: tickColor }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="rate" fill="#0EA5E9" radius={[6, 6, 0, 0]} name={t('ana.rateSeries')} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  );
};

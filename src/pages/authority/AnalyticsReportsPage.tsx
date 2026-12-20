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
import { useData } from '@/contexts/DataContext';
import { CATEGORIES, HYDERABAD_LOCALITIES } from '@/lib/constants';
import { exportToCsv } from '@/lib/utils';
import { Button, Card } from '@/components/ui/primitives';

export const AnalyticsReportsPage: React.FC = () => {
  const { complaints, departments, feedback } = useData();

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
          name: cat.shortLabel,
          count: list.length,
          avgPriority,
        };
      }),
    [complaints]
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
            <BarChart3 className="w-6 h-6 text-indigo-600" /> Analytics & Reports
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Operational KPIs across localities, categories, and departments (avg citizen rating: {avgRating}★).
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={handleExport}>
          <Download className="w-3.5 h-3.5" /> Export Locality CSV
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
            Open vs Resolved by Hyderabad Locality
          </h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byLocality} layout="vertical" margin={{ left: 24 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="locality" tick={{ fontSize: 11 }} width={90} />
                <Tooltip />
                <Legend />
                <Bar dataKey="open" stackId="a" fill="#4F46E5" name="Open" radius={[0, 0, 0, 0]} />
                <Bar dataKey="resolved" stackId="a" fill="#10B981" name="Resolved" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
            Category Volume vs Avg AI Priority Score
          </h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={byCategory}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} domain={[0, 100]} />
                <Tooltip />
                <Legend />
                <Line yAxisId="left" type="monotone" dataKey="count" stroke="#4F46E5" strokeWidth={2.5} name="Complaints" />
                <Line yAxisId="right" type="monotone" dataKey="avgPriority" stroke="#F59E0B" strokeWidth={2.5} name="Avg Priority" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card className="p-5">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
          Department Resolution Rate (%)
        </h2>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={deptComparison}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="rate" fill="#0EA5E9" radius={[6, 6, 0, 0]} name="Resolution Rate %" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  );
};

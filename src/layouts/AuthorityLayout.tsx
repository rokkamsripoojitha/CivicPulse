import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Brain,
  Building2,
  CheckSquare,
  ClipboardList,
  HardHat,
  LayoutDashboard,
  LogOut,
  Map,
  MapPin,
  Menu,
  Scale,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { isDemoModeActive } from '@/lib/supabase';
import { BrandLogo } from '@/components/common/BrandLogo';
import { LanguageSwitcher, ThemeToggle } from '@/components/common/Controls';
import { AssistantPanel } from '@/components/assistant/AssistantPanel';
import { NotificationsPopover } from '@/components/common/NotificationsPopover';
import { scopeComplaintsForAuthority } from '@/services/dataStore';
import { cn, getInitials } from '@/lib/utils';

export const AuthorityLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const { complaints, resolutionEvidence, realtimeConnected } = useData();
  const { t, roleLabel } = useLanguage();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');

  const scopedComplaints = user ? scopeComplaintsForAuthority(user, complaints) : [];
  const scopedIds = new Set(scopedComplaints.map((c) => c.id));
  const openCount = scopedComplaints.filter(
    (c) => !['resolved', 'withdrawn', 'rejected'].includes(c.status)
  ).length;
  const pendingVerifyCount = resolutionEvidence.filter(
    (e) => e.review_status === 'pending' && scopedIds.has(e.complaint_id)
  ).length;
  const dupFlagCount = scopedComplaints.filter((c) => c.is_duplicate_flagged).length;

  const navItems = [
    { to: '/authority', label: t('nav.overview'), icon: LayoutDashboard, end: true },
    { to: '/authority/map', label: t('nav.liveIssueMap'), icon: Map, badge: openCount },
    { to: '/authority/complaints', label: t('nav.allComplaints'), icon: ClipboardList, badge: scopedComplaints.length },
    { to: '/authority/ai-insights', label: t('nav.aiInsights'), icon: Brain, badge: dupFlagCount || undefined, badgeColor: 'amber' as const },
    { to: '/authority/departments', label: t('nav.departments'), icon: Building2 },
    { to: '/authority/workers', label: t('nav.workerRoster'), icon: HardHat },
    { to: '/authority/verification', label: t('nav.resolutionVerify'), icon: CheckSquare, badge: pendingVerifyCount || undefined, badgeColor: 'red' as const },
    { to: '/authority/analytics', label: t('nav.analyticsReports'), icon: BarChart3 },
    { to: '/authority/wards', label: t('nav.wardIntelligence'), icon: MapPin },
    { to: '/authority/accountability', label: t('nav.publicAccountability'), icon: Scale },
    ...(user?.role === 'admin'
      ? [{ to: '/authority/settings', label: t('nav.settingsAudit'), icon: Settings }]
      : []),
  ];

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(`/authority/complaints${globalQuery.trim() ? `?q=${encodeURIComponent(globalQuery.trim())}` : ''}`);
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-4 dark:border-[#1E2B4A]">
          <div>
            <BrandLogo />
            <p className="mt-0.5 pl-[44px] text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {t('nav.opsConsole')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close authority navigation"
            className="lg:hidden rounded-lg p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="p-3 space-y-0.5 overflow-y-auto">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[13px] font-medium transition-all',
                  isActive
                    ? 'bg-[#5145F5] text-white shadow-sm shadow-[#5145F5]/25'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#A1AFC5] dark:hover:bg-[#1A2644] dark:hover:text-white'
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span className="flex items-center gap-2.5 truncate">
                    <item.icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span
                      className={cn(
                        'rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums',
                        isActive
                          ? 'bg-white/20 text-white'
                          : item.badgeColor === 'red'
                            ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                            : item.badgeColor === 'amber'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      )}
                    >
                      {item.badge}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="border-t border-slate-100 p-3 dark:border-[#1E2B4A] space-y-2">
        <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-[#0B1228]">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0F2547] text-xs font-bold text-white dark:bg-indigo-600">
            {getInitials(user?.full_name || 'A')}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {user?.full_name}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
              {user ? roleLabel(user.role) : ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            logout();
            navigate('/login', { replace: true });
          }}
          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-600 transition-colors dark:text-slate-400 dark:hover:bg-red-950/40 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" /> {t('common.signOut')}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#080D20]">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-62 shrink-0 border-r border-slate-200 bg-white dark:border-[#1E2B4A] dark:bg-[#111A30] sticky top-0 h-screen overflow-y-auto">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-[#080D20]/65 backdrop-blur-xs" onClick={() => setSidebarOpen(false)} />
          <aside className="relative z-10 h-full w-68 bg-white shadow-2xl dark:bg-[#111A30]">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 flex h-15 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 lg:px-6 backdrop-blur dark:border-[#1E2B4A] dark:bg-[#111A30]/95">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open authority navigation"
              className="lg:hidden rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300"
            >
              <Menu className="w-5 h-5" />
            </button>
            <form onSubmit={handleGlobalSearch} className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder={t('authority.globalSearchPlaceholder')}
                aria-label="Global authority search"
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </form>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={cn(
                'hidden sm:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium',
                isDemoModeActive
                  ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300'
              )}
            >
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  isDemoModeActive
                    ? 'bg-amber-500'
                    : realtimeConnected
                      ? 'bg-emerald-500 animate-pulse'
                      : 'bg-emerald-500'
                )}
              />
              {isDemoModeActive
                ? t('common.demoMode')
                : realtimeConnected
                  ? t('common.liveRealtime')
                  : t('common.liveSupabase')}
            </span>
            <LanguageSwitcher className="hidden md:inline-flex" />
            <NotificationsPopover
              onSelectComplaintId={(id) => navigate(`/authority/complaints?open=${encodeURIComponent(id)}`)}
            />
            <ThemeToggle />
          </div>
        </header>

        <main className="flex-1 min-w-0 p-4 sm:p-5 lg:p-6">
          <div className="mx-auto max-w-[1440px]">
            <Outlet />
          </div>
        </main>
      </div>

      <AssistantPanel />
    </div>
  );
};

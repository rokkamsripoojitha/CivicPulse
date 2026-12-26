import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  Bell,
  Compass,
  FileText,
  LayoutDashboard,
  LogOut,
  PlusCircle,
  Scale,
  Search,
  Settings,
  Users,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { BrandLogo } from '@/components/common/BrandLogo';
import { LanguageSwitcher, ThemeToggle } from '@/components/common/Controls';
import { AssistantPanel } from '@/components/assistant/AssistantPanel';
import { cn, getInitials } from '@/lib/utils';

export const CitizenLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const { notifications } = useData();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const unreadCount = notifications.filter((n) => n.user_id === user?.id && !n.read).length;

  const navItems = [
    { to: '/citizen', label: t('nav.dashboard'), icon: LayoutDashboard, end: true },
    { to: '/citizen/report', label: t('nav.reportIssue'), icon: PlusCircle },
    { to: '/citizen/complaints', label: t('nav.myComplaints'), icon: FileText },
    { to: '/citizen/nearby', label: t('nav.nearbyIssues'), icon: Compass },
    { to: '/citizen/community', label: t('nav.community'), icon: Users },
    { to: '/citizen/accountability', label: t('nav.transparency'), icon: Scale },
    { to: '/citizen/notifications', label: t('nav.notifications'), icon: Bell, badge: unreadCount },
    { to: '/citizen/profile', label: t('nav.profileSettings'), icon: Settings },
  ];

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(`/citizen/nearby${search.trim() ? `?q=${encodeURIComponent(search.trim())}` : ''}`);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#080D20]">
      {/* Top Navy Header */}
      <header className="sticky top-0 z-30 h-16 bg-[#0F2547] text-white shadow-md dark:bg-[#111A30] dark:border-b dark:border-[#1E2B4A]">
        <div className="mx-auto flex h-full items-center justify-between gap-3 px-4 lg:px-5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="lg:hidden rounded-lg p-2 text-indigo-100 hover:bg-white/10 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <NavLink to="/citizen" className="flex items-center">
              <BrandLogo variant="light" />
            </NavLink>
            <span className="hidden sm:inline-flex rounded-full bg-indigo-500/30 border border-indigo-300/25 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-indigo-100">
              {t('nav.citizenPortal')}
            </span>
          </div>

          <form onSubmit={handleSearch} className="hidden md:flex flex-1 max-w-md mx-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchPlaceholder')}
              aria-label="Search civic issues"
              className="h-9 w-full rounded-xl bg-white/95 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400 dark:bg-slate-800 dark:text-white"
            />
          </form>

          <div className="flex items-center gap-2">
            <LanguageSwitcher light className="hidden sm:inline-flex" />
            <ThemeToggle light />
            <NavLink
              to="/citizen/notifications"
              aria-label={`Notifications (${unreadCount} unread)`}
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/20 bg-white/10 text-white hover:bg-white/20 transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <motion.span
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  className="absolute -top-1 -right-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white tabular-nums shadow"
                >
                  {unreadCount}
                </motion.span>
              )}
            </NavLink>
            <NavLink
              to="/citizen/profile"
              className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 py-1 pl-1 pr-2.5 hover:bg-white/20 transition-colors"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500 text-xs font-bold text-white">
                {getInitials(user?.full_name || 'C')}
              </span>
              <span className="hidden xl:block text-xs font-medium text-white max-w-[110px] truncate">
                {user?.full_name.split(' ')[0]}
              </span>
            </NavLink>
          </div>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Desktop left rail */}
        <aside className="hidden lg:flex w-58 shrink-0 flex-col justify-between border-r border-slate-200 bg-white p-3 dark:border-[#1E2B4A] dark:bg-[#111A30]">
          <div className="space-y-1">
            <NavLink
              to="/citizen/report"
              className="mb-3 flex items-center justify-center gap-2 rounded-xl bg-[#5145F5] px-3 py-2.5 text-sm font-semibold text-white shadow-sm shadow-[#5145F5]/25 hover:bg-[#4338CA] transition-colors"
            >
              <PlusCircle className="w-4 h-4" />
              {t('nav.reportIssue')}
            </NavLink>
            {navItems
              .filter((i) => i.to !== '/citizen/report')
              .map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                    )
                  }
                >
                  <span className="flex items-center gap-2.5">
                    <item.icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </span>
                  {item.badge ? (
                    <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                      {item.badge}
                    </span>
                  ) : null}
                </NavLink>
              ))}
          </div>

          <div className="border-t border-slate-200 pt-3 dark:border-slate-800 space-y-2">
            <div className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
              <p className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate">
                {user?.full_name}
              </p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                {user?.locality || 'Hyderabad'} · {t('role.citizen')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                logout();
                navigate('/login', { replace: true });
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 hover:bg-red-50 hover:text-red-600 transition-colors dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              {t('common.signOut')}
            </button>
          </div>
        </aside>

        {/* Mobile slide drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div
              className="absolute inset-0 bg-slate-950/50"
              onClick={() => setMobileMenuOpen(false)}
            />
            <nav className="relative z-10 flex h-full w-72 flex-col justify-between bg-white p-4 shadow-2xl dark:bg-slate-900">
              <div className="space-y-1">
                <div className="mb-4 flex items-center justify-between">
                  <BrandLogo />
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Close navigation menu"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                {navItems.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium',
                        isActive
                          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                          : 'text-slate-600 dark:text-slate-300'
                      )
                    }
                  >
                    <span className="flex items-center gap-2.5">
                      <item.icon className="w-4 h-4" />
                      {item.label}
                    </span>
                    {item.badge ? (
                      <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {item.badge}
                      </span>
                    ) : null}
                  </NavLink>
                ))}
              </div>
              <div className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                <LanguageSwitcher className="w-full" />
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    navigate('/login', { replace: true });
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
                >
                  <LogOut className="w-4 h-4" /> {t('common.signOut')}
                </button>
              </div>
            </nav>
          </div>
        )}

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 overflow-x-hidden pb-20 lg:pb-8">
          <div className="mx-auto max-w-[1440px] p-4 sm:p-5 lg:p-6">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 inset-x-0 z-30 flex items-center justify-around border-t border-slate-200 bg-white/95 backdrop-blur py-1.5 px-2 lg:hidden dark:border-[#1E2B4A] dark:bg-[#111A30]/95"
      >
        {[
          { to: '/citizen', label: t('nav.dashboard'), icon: LayoutDashboard, end: true },
          { to: '/citizen/complaints', label: t('nav.complaints'), icon: FileText },
          { to: '/citizen/report', label: t('nav.report'), icon: PlusCircle, primary: true },
          { to: '/citizen/nearby', label: t('nav.nearby'), icon: Compass },
          { to: '/citizen/community', label: t('nav.community'), icon: Users },
        ].map((item) =>
          item.primary ? (
            <NavLink
              key={item.to}
              to={item.to}
              className="flex -mt-5 h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-600/35"
              aria-label="Report an Issue"
            >
              <PlusCircle className="w-6 h-6" />
            </NavLink>
          ) : (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center gap-0.5 px-2 py-1 text-[10px] font-medium rounded-lg',
                  isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500 dark:text-slate-400'
                )
              }
            >
              <item.icon className="w-4.5 h-4.5" />
              <span>{item.label}</span>
            </NavLink>
          )
        )}
      </nav>

      <AssistantPanel />
    </div>
  );
};

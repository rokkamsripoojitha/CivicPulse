import React from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { HardHat, LogOut } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { BrandLogo } from '@/components/common/BrandLogo';
import { NotificationsPopover } from '@/components/common/NotificationsPopover';
import { LanguageSwitcher, ThemeToggle } from '@/components/common/Controls';
import { AssistantPanel } from '@/components/assistant/AssistantPanel';
import { getInitials } from '@/lib/utils';

export const WorkerLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#080D20]">
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 lg:px-6 dark:border-[#1E2B4A] dark:bg-[#111A30]">
        <div className="flex items-center gap-3">
          <BrandLogo />
          <span className="hidden sm:inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-amber-800 dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/15 dark:text-[#FCD34D]">
            <HardHat className="w-3 h-3 shrink-0" /> {t('nav.fieldPortal')}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <LanguageSwitcher className="hidden sm:inline-flex" />
          <NotificationsPopover />
          <ThemeToggle />
          <div className="hidden sm:flex items-center gap-2 rounded-xl bg-slate-100 px-2.5 py-1.5 dark:bg-slate-800">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-indigo-600 text-[10px] font-bold text-white">
              {getInitials(user?.full_name || 'W')}
            </span>
            <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
              {user?.full_name}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              logout();
              navigate('/login', { replace: true });
            }}
            aria-label={t('common.signOut')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-red-50 hover:text-red-600 hover:border-red-200 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('common.signOut')}</span>
          </button>
        </div>
      </header>
      <main className="flex-1 mx-auto w-full max-w-6xl p-4 sm:p-6">
        <Outlet />
      </main>
      <AssistantPanel />
    </div>
  );
};

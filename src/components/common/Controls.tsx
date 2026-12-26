import React from 'react';
import { ChevronDown, Globe, Moon, Sun, Info } from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { isDemoModeActive } from '@/lib/supabase';
import { LANGUAGE_LABELS } from '@/lib/constants';
import type { SupportedLanguage } from '@/types/database';
import { cn } from '@/lib/utils';

export const ThemeToggle: React.FC<{ className?: string; light?: boolean }> = ({ className, light }) => {
  const { theme, toggleTheme } = useTheme();
  const { t } = useLanguage();
  const label = theme === 'light' ? t('common.darkMode') : t('common.lightMode');
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors cursor-pointer',
        light
          ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800',
        className
      )}
    >
      {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
    </button>
  );
};

export const LanguageSwitcher: React.FC<{ className?: string; light?: boolean }> = ({ className, light }) => {
  const { language, setLanguage, t } = useLanguage();
  const { user, updateProfile } = useAuth();

  const handleChange = (next: SupportedLanguage) => {
    setLanguage(next);
    // Persist preference cleanly to authenticated user profile (demo or live Supabase)
    if (user && user.preferred_language !== next) {
      void updateProfile({ preferred_language: next }).catch(() => {
        // Keep instant UI language active even if profile persistence fails offline
      });
    }
  };

  return (
    <div className={cn('relative inline-flex items-center', className)}>
      <Globe
        className={cn(
          'w-3.5 h-3.5 absolute left-2.5 pointer-events-none',
          light ? 'text-indigo-200' : 'text-slate-500 dark:text-slate-400'
        )}
      />
      <select
        value={language}
        onChange={(e) => handleChange(e.target.value as SupportedLanguage)}
        aria-label={t('common.selectLanguage')}
        className={cn(
          'h-9 rounded-lg border pl-8 pr-7 text-xs font-medium transition-colors cursor-pointer appearance-none focus:outline-none focus:ring-2 focus:ring-indigo-500/40',
          light
            ? 'border-white/25 bg-white/10 text-white hover:bg-white/20 [&>option]:bg-white [&>option]:text-slate-900 dark:[&>option]:bg-slate-900 dark:[&>option]:text-slate-100'
            : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 [&>option]:bg-white [&>option]:text-slate-900 dark:[&>option]:bg-slate-900 dark:[&>option]:text-slate-100'
        )}
      >
        {(Object.keys(LANGUAGE_LABELS) as SupportedLanguage[]).map((code) => (
          <option
            key={code}
            value={code}
            className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100"
          >
            {LANGUAGE_LABELS[code].native}
          </option>
        ))}
      </select>
      <ChevronDown
        className={cn(
          'w-3.5 h-3.5 absolute right-2 pointer-events-none',
          light ? 'text-indigo-200' : 'text-slate-500 dark:text-slate-400'
        )}
      />
    </div>
  );
};

export const DemoBanner: React.FC<{ className?: string }> = ({ className }) => {
  const { t } = useLanguage();
  // Never display misleading "Demo Data" banner in live Supabase mode
  if (!isDemoModeActive) return null;
  return (
    <div
      className={cn(
        'flex items-center gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/70 px-3.5 py-2 text-xs text-indigo-800 dark:border-indigo-900/70 dark:bg-indigo-950/40 dark:text-indigo-200',
        className
      )}
    >
      <Info className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
      <span>
        <strong className="font-semibold">{t('common.demoBadge')}:</strong> {t('common.demoNotice')}
      </span>
    </div>
  );
};

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}> = ({ icon, title, description, action, className }) => (
  <div
    className={cn(
      'flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900/40',
      className
    )}
  >
    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
      {icon}
    </div>
    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h3>
    <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

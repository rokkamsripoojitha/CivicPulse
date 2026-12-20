import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { UI_TRANSLATIONS } from '@/lib/constants';
import { TRANSLATIONS, type TranslationKey } from '@/i18n';
import type {
  ComplaintStatus,
  IssueCategory,
  IssueSeverity,
  SupportedLanguage,
  UserRole,
} from '@/types/database';

export type AnyTranslationKey = TranslationKey | (string & {});

interface LanguageContextValue {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  t: (key: AnyTranslationKey, vars?: Record<string, string | number>) => string;
  statusLabel: (status: ComplaintStatus) => string;
  categoryLabel: (category: IssueCategory, compact?: boolean) => string;
  severityLabel: (severity: IssueSeverity) => string;
  roleLabel: (role: UserRole) => string;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);
const LANG_KEY = 'civicpulse_lang';

function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_m, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLangState] = useState<SupportedLanguage>(() => {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (saved === 'en' || saved === 'hi' || saved === 'te') return saved;
    } catch {
      // ignore storage restrictions
    }
    return 'en';
  });

  // Keep <html lang="..."> synchronized for accessibility, screen readers, and Indic font shaping
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
  }, [language]);

  const setLanguage = useCallback((lang: SupportedLanguage) => {
    setLangState(lang);
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      // ignore storage restrictions
    }
  }, []);

  const t = useCallback(
    (key: AnyTranslationKey, vars?: Record<string, string | number>): string => {
      const dict = TRANSLATIONS[language] as Record<string, string>;
      const enDict = TRANSLATIONS.en as Record<string, string>;
      const raw =
        dict[key] ??
        UI_TRANSLATIONS[language]?.[key] ??
        enDict[key] ??
        UI_TRANSLATIONS.en[key] ??
        key;
      return interpolate(raw, vars);
    },
    [language]
  );

  const statusLabel = useCallback(
    (status: ComplaintStatus) => t(`status.${status}` as TranslationKey),
    [t]
  );

  const categoryLabel = useCallback(
    (category: IssueCategory, compact?: boolean) =>
      t((compact ? `category.${category}.short` : `category.${category}`) as TranslationKey),
    [t]
  );

  const severityLabel = useCallback(
    (severity: IssueSeverity) => t(`severity.${severity}` as TranslationKey),
    [t]
  );

  const roleLabel = useCallback(
    (role: UserRole) => t(`role.${role}` as TranslationKey),
    [t]
  );

  return (
    <LanguageContext.Provider
      value={{ language, setLanguage, t, statusLabel, categoryLabel, severityLabel, roleLabel }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}

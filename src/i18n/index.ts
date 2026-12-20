import type { SupportedLanguage } from '@/types/database';
import {
  en as baseEn,
  hi as baseHi,
  te as baseTe,
  type TranslationKey as BaseTranslationKey,
} from './translations';
import {
  citizenEn,
  citizenHi,
  citizenTe,
  type CitizenExtraKey,
} from './pagesCitizen';
import {
  opsEn,
  opsHi,
  opsTe,
  type OpsExtraKey,
} from './pagesOperations';

export type TranslationKey = BaseTranslationKey | CitizenExtraKey | OpsExtraKey;

export const en: Record<TranslationKey, string> = {
  ...baseEn,
  ...citizenEn,
  ...opsEn,
};

export const hi: Record<TranslationKey, string> = {
  ...baseHi,
  ...citizenHi,
  ...opsHi,
};

export const te: Record<TranslationKey, string> = {
  ...baseTe,
  ...citizenTe,
  ...opsTe,
};

export const TRANSLATIONS: Record<SupportedLanguage, Record<TranslationKey, string>> = {
  en,
  hi,
  te,
};

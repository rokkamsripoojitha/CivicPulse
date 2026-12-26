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
import {
  smartCityEn,
  smartCityHi,
  smartCityTe,
  type SmartCityExtraKey,
} from './pagesSmartCity';

export type TranslationKey = BaseTranslationKey | CitizenExtraKey | OpsExtraKey | SmartCityExtraKey;

export const en: Record<TranslationKey, string> = {
  ...baseEn,
  ...citizenEn,
  ...opsEn,
  ...smartCityEn,
};

export const hi: Record<TranslationKey, string> = {
  ...baseHi,
  ...citizenHi,
  ...opsHi,
  ...smartCityHi,
};

export const te: Record<TranslationKey, string> = {
  ...baseTe,
  ...citizenTe,
  ...opsTe,
  ...smartCityTe,
};

export const TRANSLATIONS: Record<SupportedLanguage, Record<TranslationKey, string>> = {
  en,
  hi,
  te,
};

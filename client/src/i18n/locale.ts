export type Locale = 'en' | 'pt-BR';

export const LOCALE_STORAGE_KEY = 'sdq-locale';
export const DEFAULT_LOCALE: Locale = 'pt-BR';
export const LOCALE_CHANGE_EVENT = 'sdq:localechange';

const VALID_LOCALES = new Set<Locale>(['en', 'pt-BR']);

function resolveStorage(storage?: Storage): Storage {
  if (storage) {
    return storage;
  }
  if (typeof localStorage === 'undefined') {
    throw new Error('localStorage is not available');
  }
  return localStorage;
}

function isLocale(value: string): value is Locale {
  return VALID_LOCALES.has(value as Locale);
}

export function applyDocumentLanguage(locale: Locale): void {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale;
  }
}

/** Idioma do navegador de quem vê, para quando não há escolha salva (AD-135). */
export function localeFromLanguage(language: string | null | undefined): Locale {
  return language?.trim().toLowerCase().startsWith('en') ? 'en' : 'pt-BR';
}

let viewerFallback: Locale | null = null;

/**
 * Link compartilhado (`/play?d=`): a UI segue quem vê, não o autor (AD-135). Com `sdq-locale` salvo vale ele;
 * sem, vale `navigator.language` nesta aba, sem gravar nada (a landing em `/` continua PT para quem nunca escolheu).
 */
export function adoptViewerLocale(storage?: Storage, language: string | null | undefined = typeof navigator === 'undefined' ? null : navigator.language): Locale {
  let stored: string | null = null;
  try {
    stored = resolveStorage(storage).getItem(LOCALE_STORAGE_KEY);
  } catch {
    stored = null;
  }
  const locale = stored && isLocale(stored) ? stored : localeFromLanguage(language);
  if (!(stored && isLocale(stored))) viewerFallback = locale;
  applyDocumentLanguage(locale);
  return locale;
}

/** Testes: esquece o idioma adotado do navegador. */
export function resetViewerLocale(): void {
  viewerFallback = null;
}

export function getLocale(storage?: Storage): Locale {
  let raw: string | null;
  try {
    raw = resolveStorage(storage).getItem(LOCALE_STORAGE_KEY);
  } catch {
    return viewerFallback ?? DEFAULT_LOCALE;
  }
  if (!raw || !isLocale(raw)) {
    return viewerFallback ?? DEFAULT_LOCALE;
  }
  return raw;
}

export function setLocale(locale: Locale, storage?: Storage): void {
  if (!isLocale(locale)) {
    return;
  }
  resolveStorage(storage).setItem(LOCALE_STORAGE_KEY, locale);
  applyDocumentLanguage(locale);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LOCALE_CHANGE_EVENT, { detail: { locale } }));
  }
}

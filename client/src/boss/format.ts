import { getLocale } from '../i18n/locale';

export function formatMultiplier(multiplier: number): string {
  const locale = getLocale() === 'en' ? 'en-US' : 'pt-BR';
  return `×${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(multiplier)}`;
}

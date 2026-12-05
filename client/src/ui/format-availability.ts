import { getLocale } from '../i18n/locale';
import { tReplace } from '../i18n/t';

/** CANVAS-V2 §5: two decimals when the value is within 0.1 pp of the SLO, else one. */
export function availabilityDigits(value: number, slo: number): number {
  return Math.abs(value - slo) < 0.1 ? 2 : 1;
}

function fmt(value: number, digits: number): string {
  return new Intl.NumberFormat(getLocale() === 'en' ? 'en-US' : 'pt-BR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Math.floor(value * 10 ** digits + 1e-9) / 10 ** digits);
}

export function formatAvailability(value: number, slo: number): { value: string; slo: string } {
  const digits = availabilityDigits(value, slo);
  return { value: `${fmt(value, digits)}%`, slo: `${fmt(slo, digits)}%` };
}

/** "0,02 pp abaixo" / "0.02 pp below"; empty when the value meets the SLO. */
export function availabilityGap(value: number, slo: number): string {
  if (value >= slo) return '';
  const gap = slo - value;
  return tReplace('availability.below', { n: fmt(Math.max(gap, 0.01), gap < 0.1 ? 2 : 1) });
}

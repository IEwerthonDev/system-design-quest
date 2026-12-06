import { inject } from '@vercel/analytics';
import { injectSpeedInsights } from '@vercel/speed-insights';

/** Scripts servidos pela própria Vercel no mesmo domínio: a CSP (`script-src 'self'`, `connect-src 'self'`) não muda. */
export const ANALYTICS_SCRIPT = '/_vercel/insights/script.js';
export const SPEED_INSIGHTS_SCRIPT = '/_vercel/speed-insights/script.js';
/** Speed Insights no Hobby: 10 mil eventos em 30 dias; cada visita gera vários (LCP, INP, CLS…). */
export const SPEED_INSIGHTS_SAMPLE_RATE = 0.25;

const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|\[?::1\]?|0\.0\.0\.0)$|\.local$/;

/** Só no site publicado: preview local e testes automatizados não contam visita nem gastam cota. */
export function shouldInjectWebMetrics(hostname: string, webdriver = false): boolean {
  return !webdriver && hostname !== '' && !LOCAL_HOST.test(hostname);
}

let injected = false;

export function injectWebMetrics(
  loc: Pick<Location, 'hostname'> = location,
  nav: Pick<Navigator, 'webdriver'> = navigator,
): boolean {
  if (injected || !shouldInjectWebMetrics(loc.hostname, Boolean(nav.webdriver))) return false;
  injected = true;
  inject({ mode: 'production', scriptSrc: ANALYTICS_SCRIPT });
  injectSpeedInsights({ scriptSrc: SPEED_INSIGHTS_SCRIPT, sampleRate: SPEED_INSIGHTS_SAMPLE_RATE });
  return true;
}

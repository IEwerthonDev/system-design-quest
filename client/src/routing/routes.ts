/**
 * Rotas do client (LANDING-V2 §7): `/` é a landing em PT, `/en` a mesma landing em EN, `/play` e `/play/*` são o jogo.
 * `public/route-guard.js` repete `legacyRedirect` e `routeOf` antes do primeiro paint
 * (script clássico, sem bundle); `routes.test.ts` confere que os dois concordam.
 */
export type RouteName = 'landing' | 'play';

export const PLAY_PATH = '/play';
export const EN_LANDING_PATH = '/en';
export const SANDBOX_PATH = '/play/sandbox';
const SHARE_PREFIX = '#sdq1.';

export interface UrlParts {
  pathname: string;
  search: string;
  hash: string;
}

export function isEnLandingPath(pathname: string): boolean {
  return pathname === EN_LANDING_PATH || pathname === `${EN_LANDING_PATH}/` || pathname === `${EN_LANDING_PATH}/index.html`;
}

export function isLandingPath(pathname: string): boolean {
  return pathname === '' || pathname === '/' || pathname === '/index.html' || isEnLandingPath(pathname);
}

/** Idioma que a URL da landing fixa: `/en` é sempre EN; `/` não fixa (vale a preferência guardada). */
export function landingLocaleOf(pathname: string): 'en' | null {
  return isEnLandingPath(pathname) ? 'en' : null;
}

/** Caminho canônico da landing em cada idioma. */
export function landingPath(locale: 'pt-BR' | 'en'): string {
  return locale === 'en' ? EN_LANDING_PATH : '/';
}

export function isPlayPath(pathname: string): boolean {
  return pathname === PLAY_PATH || pathname.startsWith(`${PLAY_PATH}/`);
}

/** Tudo que não é landing vai pro jogo; caminho desconhecido mostra a tela de "não encontrado" dele. */
export function routeOf(pathname: string): RouteName {
  return isLandingPath(pathname) ? 'landing' : 'play';
}

/**
 * Links antigos que caíam em `/`: share (`/#sdq1.…`), volta do OAuth (`/?auth=…`) e semente do Ultimato (`/?ultimato=…`) vão direto pro
 * jogo sem passar pela landing; `/?intro=1` vira `/`; `/?lang=en` vira `/en` (e `/en?lang=pt`, `/`).
 * Devolve a URL nova ou null.
 */
export function legacyRedirect({ pathname, search, hash }: UrlParts): string | null {
  if (!isLandingPath(pathname)) return null;
  const params = new URLSearchParams(search);
  const hadIntro = params.has('intro');
  params.delete('intro');
  const lang = params.get('lang');
  if (hash.startsWith(SHARE_PREFIX) || params.has('auth') || params.has('ultimato')) {
    const query = params.toString();
    return `${PLAY_PATH}${query ? `?${query}` : ''}${hash}`;
  }
  params.delete('lang');
  const en = lang === 'en' || (isEnLandingPath(pathname) && lang !== 'pt' && lang !== 'pt-BR');
  const target = en ? EN_LANDING_PATH : '/';
  const query = params.toString();
  if (hadIntro || lang !== null || pathname !== target) return `${target}${query ? `?${query}` : ''}${hash}`;
  return null;
}

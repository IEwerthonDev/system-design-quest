/**
 * Rotas do client (LANDING-V2 §7): `/` é a landing, `/play` e `/play/*` são o jogo.
 * `public/route-guard.js` repete `legacyRedirect` e `routeOf` antes do primeiro paint
 * (script clássico, sem bundle); `routes.test.ts` confere que os dois concordam.
 */
export type RouteName = 'landing' | 'play';

export const PLAY_PATH = '/play';
export const SANDBOX_PATH = '/play/sandbox';
const SHARE_PREFIX = '#sdq1.';

export interface UrlParts {
  pathname: string;
  search: string;
  hash: string;
}

export function isLandingPath(pathname: string): boolean {
  return pathname === '' || pathname === '/' || pathname === '/index.html';
}

export function isPlayPath(pathname: string): boolean {
  return pathname === PLAY_PATH || pathname.startsWith(`${PLAY_PATH}/`);
}

/** Tudo que não é landing vai pro jogo; caminho desconhecido mostra a tela de "não encontrado" dele. */
export function routeOf(pathname: string): RouteName {
  return isLandingPath(pathname) ? 'landing' : 'play';
}

/**
 * Links antigos que caíam em `/`: share (`/#sdq1.…`) e volta do OAuth (`/?auth=…`) vão direto pro
 * jogo sem passar pela landing; `/?intro=1` vira `/`. Devolve a URL nova ou null.
 */
export function legacyRedirect({ pathname, search, hash }: UrlParts): string | null {
  if (!isLandingPath(pathname)) return null;
  const params = new URLSearchParams(search);
  const hadIntro = params.has('intro');
  params.delete('intro');
  const query = params.toString();
  const qs = query ? `?${query}` : '';
  if (hash.startsWith(SHARE_PREFIX) || params.has('auth')) return `${PLAY_PATH}${qs}${hash}`;
  if (hadIntro || pathname !== '/') return `/${qs}${hash}`;
  return null;
}

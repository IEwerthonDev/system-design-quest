import { describe, expect, it } from 'vitest';
import guardSource from '../../public/route-guard.js?raw';
import { isPlayPath, landingLocaleOf, landingPath, legacyRedirect, routeOf, type UrlParts } from './routes';

const CASES: Array<[string, UrlParts, string | null]> = [
  ['plain home', { pathname: '/', search: '', hash: '' }, null],
  ['old English link goes to /en', { pathname: '/', search: '?lang=en', hash: '' }, '/en'],
  ['English landing', { pathname: '/en', search: '', hash: '' }, null],
  ['English landing after the 308 (query kept by the CDN)', { pathname: '/en', search: '?lang=en', hash: '' }, '/en'],
  ['English landing with a trailing slash', { pathname: '/en/', search: '', hash: '' }, '/en'],
  ['English landing keeps other params', { pathname: '/en', search: '?lang=en&utm=x', hash: '' }, '/en?utm=x'],
  ['?lang=pt on /en goes to /', { pathname: '/en', search: '?lang=pt', hash: '' }, '/'],
  ['?lang=pt on / just drops the param', { pathname: '/', search: '?lang=pt', hash: '' }, '/'],
  ['old intro link', { pathname: '/', search: '?intro=1', hash: '' }, '/'],
  ['old intro link keeps the language', { pathname: '/', search: '?intro=1&lang=en', hash: '' }, '/en'],
  ['share link on /en', { pathname: '/en', search: '', hash: '#sdq1.abc' }, '/play#sdq1.abc'],
  ['old share link', { pathname: '/', search: '', hash: '#sdq1.abc' }, '/play#sdq1.abc'],
  ['old OAuth return', { pathname: '/', search: '?auth=ok', hash: '' }, '/play?auth=ok'],
  ['old OAuth error', { pathname: '/', search: '?auth=error', hash: '' }, '/play?auth=error'],
  ['Ultimato seed link (RG-01.3)', { pathname: '/', search: '?ultimato=123&r=1', hash: '' }, '/play?ultimato=123&r=1'],
  ['index.html', { pathname: '/index.html', search: '', hash: '' }, '/'],
  ['game route untouched', { pathname: '/play', search: '?auth=ok', hash: '#sdq1.x' }, null],
  ['unknown route untouched', { pathname: '/nope', search: '?intro=1', hash: '' }, null],
];

function runGuard(parts: UrlParts): { replaced: string | null; route: string | null } {
  let replaced: string | null = null;
  let route: string | null = null;
  const fakeWindow = {
    location: parts,
    history: { state: null, replaceState: (_s: unknown, _t: string, url: string) => (replaced = url) },
    document: { documentElement: { setAttribute: (_k: string, v: string) => (route = v) } },
  };
  new Function('window', guardSource)(fakeWindow);
  return { replaced, route };
}

describe('routes (LANDING-V2 §7)', () => {
  it('/ is the landing; /play and /play/* are the game; anything else goes to the game (not found)', () => {
    expect(routeOf('/')).toBe('landing');
    expect(routeOf('/index.html')).toBe('landing');
    expect(routeOf('/play')).toBe('play');
    expect(routeOf('/play/sandbox')).toBe('play');
    expect(routeOf('/elsewhere')).toBe('play');
    expect(isPlayPath('/playground')).toBe(false);
    expect(routeOf('/en')).toBe('landing');
    expect(routeOf('/en/')).toBe('landing');
    expect(routeOf('/enx')).toBe('play');
  });

  it('/en pins the English landing; / follows the saved preference', () => {
    expect(landingLocaleOf('/en')).toBe('en');
    expect(landingLocaleOf('/')).toBeNull();
    expect(landingPath('en')).toBe('/en');
    expect(landingPath('pt-BR')).toBe('/');
  });

  it.each(CASES)('legacy redirect: %s', (_name, parts, expected) => {
    expect(legacyRedirect(parts)).toBe(expected);
  });

  it.each(CASES)('route-guard.js agrees with routes.ts: %s', (_name, parts, expected) => {
    const { replaced, route } = runGuard(parts);
    expect(replaced).toBe(expected);
    expect(route).toBe(routeOf(expected ? new URL(expected, 'http://x').pathname : parts.pathname));
  });
});

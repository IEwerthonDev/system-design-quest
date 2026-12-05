import './theme/global.css';
import './landing/landing.css';
import { getLocale, setLocale } from './i18n/locale';
import { isLandingLocale, type LandingLocale } from './landing/copy';
import { enableDeferredCss } from './landing/deferred-css';
import { mountLanding, type Landing } from './landing/landing-page';
import { PLAY_PATH } from './routing/routes';
import { startRouter, type Router } from './routing/router';
import { hasPriorVisit, markIntroSeen } from './storage/intro';

type GameModule = typeof import('./game/start-game');

/** Trocado no build pela lista de arquivos do chunk do jogo (plugin `game-preload` do vite.config). */
const GAME_PRELOAD = '__SG_GAME_PRELOAD__';

let game: Promise<GameModule> | null = null;
const loadGame = (): Promise<GameModule> => (game ??= import('./game/start-game'));

function preloadGame(): void {
  if (game) return;
  if (GAME_PRELOAD.startsWith('__')) {
    void loadGame();
    return;
  }
  for (const file of GAME_PRELOAD.split(',')) {
    if (!file || document.head.querySelector(`link[href="/${file}"]`)) continue;
    const link = document.createElement('link');
    link.rel = 'modulepreload';
    link.href = `/${file}`;
    document.head.append(link);
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

function initialLocale(storage: Storage | undefined): LandingLocale {
  const param = new URLSearchParams(location.search).get('lang');
  const fromParam = param === 'pt' ? 'pt-BR' : param;
  if (isLandingLocale(fromParam)) {
    if (storage) setLocale(fromParam, storage);
    return fromParam;
  }
  if (!storage) return 'pt-BR';
  const stored = getLocale(storage);
  return isLandingLocale(stored) ? stored : 'pt-BR';
}

async function checkAuth(): Promise<boolean> {
  await new Promise((r) => setTimeout(r, 0));
  const res = await fetch('/api/auth/me', { credentials: 'include' });
  if (!res.ok) return false;
  const me = (await res.json()) as { authenticated?: boolean };
  return me.authenticated === true;
}

enableDeferredCss();

const storage = safeStorage();
const landingRoot = document.getElementById('landing');
const app = document.getElementById('app');
let landing: Promise<Landing> | null = null;
let router: Router | null = null;

function showLanding(): void {
  if (!landingRoot) return;
  if (landing) {
    const locale = initialLocale(storage);
    void landing.then((l) => {
      l.setLocale(locale);
      l.setReturning(hasPriorVisit(storage));
      l.show();
    });
    return;
  }
  landing = mountLanding(landingRoot, {
    locale: initialLocale(storage),
    returning: hasPriorVisit(storage),
    checkAuth,
    onPlay: () => {
      markIntroSeen(storage);
      router?.navigate(PLAY_PATH);
    },
    onPrefetch: preloadGame,
    onLocaleChange: (next) => {
      if (storage) setLocale(next, storage);
    },
  });
}

function showGame(): void {
  if (!app) return;
  void loadGame().then((m) => m.startGame(app));
}

router = startRouter({
  onRoute: (route) => (route === 'landing' ? showLanding() : showGame()),
});

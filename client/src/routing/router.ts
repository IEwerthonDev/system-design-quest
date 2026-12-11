import { isLandingPath, isPlayPath, legacyRedirect, routeOf, type RouteName } from './routes';

export interface RouterHandlers {
  onRoute(route: RouteName, previous: RouteName | null): void;
}

export interface Router {
  current(): RouteName;
  navigate(path: string): void;
  destroy(): void;
}

interface SavedState {
  sgScroll?: number;
}

/**
 * Quatro rotas não pedem biblioteca: pushState + popstate. A landing guarda a rolagem no
 * history.state, então "voltar" do Quadro de missões cai no mesmo ponto da página.
 */
export function startRouter(handlers: RouterHandlers, win: Window = window): Router {
  const { history, location, document } = win;
  const legacy = legacyRedirect(location);
  if (legacy) history.replaceState(history.state, '', legacy);
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  let route: RouteName | null = null;
  const apply = (): void => {
    const next = routeOf(location.pathname);
    document.documentElement.dataset.route = next;
    if (next === route) return;
    const previous = route;
    route = next;
    handlers.onRoute(next, previous);
    if (next === 'landing') {
      const y = (history.state as SavedState | null)?.sgScroll ?? 0;
      win.scrollTo(0, y);
    } else {
      win.scrollTo(0, 0);
    }
  };

  const navigate = (path: string): void => {
    const target = new URL(path, location.href);
    const href = `${target.pathname}${target.search}${target.hash}`;
    if (href === `${location.pathname}${location.search}${location.hash}`) return;
    if (route === 'landing') history.replaceState({ ...(history.state as object | null), sgScroll: win.scrollY }, '');
    history.pushState(null, '', href);
    apply();
  };

  const onPop = (): void => apply();

  /** Links internos pra `/` ou `/play…` navegam sem recarregar. */
  const onClick = (ev: MouseEvent): void => {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    const a = (ev.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || !(isLandingPath(url.pathname) || isPlayPath(url.pathname))) return;
    if (url.pathname === location.pathname && url.search === location.search && url.hash) return;
    ev.preventDefault();
    navigate(`${url.pathname}${url.search}${url.hash}`);
  };

  /**
   * O jogo continua montado (e escondido) na landing: os atalhos de teclado dele não podem disparar. O convite do X
   * (AD-127, `data-follow-x`) abre por cima da landing e precisa do Esc e do Tab; o seletor de paleta do topo
   * (AD-148) precisa das setas, Enter e Esc.
   */
  const onKey = (ev: KeyboardEvent): void => {
    if (route === 'landing' && !(ev.target as Element | null)?.closest?.('[data-follow-x], [data-palette-popover], [data-palette-open]')) ev.stopImmediatePropagation();
  };

  win.addEventListener('popstate', onPop);
  document.addEventListener('click', onClick);
  win.addEventListener('keydown', onKey, true);
  win.addEventListener('keyup', onKey, true);
  apply();

  return {
    current: () => route ?? routeOf(location.pathname),
    navigate,
    destroy() {
      win.removeEventListener('popstate', onPop);
      document.removeEventListener('click', onClick);
      win.removeEventListener('keydown', onKey, true);
      win.removeEventListener('keyup', onKey, true);
    },
  };
}

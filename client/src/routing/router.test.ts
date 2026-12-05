import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startRouter, type Router } from './router';

describe('router (pushState + popstate)', () => {
  let router: Router | null = null;
  beforeEach(() => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  });
  afterEach(() => {
    router?.destroy();
    router = null;
    window.history.replaceState(null, '', '/');
    vi.restoreAllMocks();
  });

  it('navigates / → /play and back without reloading, telling the app each time', () => {
    window.history.replaceState(null, '', '/');
    const onRoute = vi.fn();
    router = startRouter({ onRoute });
    expect(onRoute).toHaveBeenLastCalledWith('landing', null);
    router.navigate('/play');
    expect(window.location.pathname).toBe('/play');
    expect(document.documentElement.dataset.route).toBe('play');
    expect(onRoute).toHaveBeenLastCalledWith('play', 'landing');
    window.history.replaceState(null, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(onRoute).toHaveBeenLastCalledWith('landing', 'play');
  });

  it('rewrites the old share link before telling the app the route', () => {
    window.history.replaceState(null, '', '/#sdq1.abc');
    const onRoute = vi.fn();
    router = startRouter({ onRoute });
    expect(`${window.location.pathname}${window.location.hash}`).toBe('/play#sdq1.abc');
    expect(onRoute).toHaveBeenCalledWith('play', null);
  });

  it('a hash change inside /play (sharing a design) does not re-route', () => {
    window.history.replaceState(null, '', '/play');
    const onRoute = vi.fn();
    router = startRouter({ onRoute });
    window.history.replaceState(null, '', '/play#sdq1.x');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(onRoute).toHaveBeenCalledTimes(1);
  });

  it('internal links to / and /play are handled in place; external ones are not', () => {
    window.history.replaceState(null, '', '/play');
    const onRoute = vi.fn();
    router = startRouter({ onRoute });
    const home = Object.assign(document.createElement('a'), { href: '/' });
    const out = Object.assign(document.createElement('a'), { href: 'https://example.org/' });
    document.body.append(home, out);
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    home.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(window.location.pathname).toBe('/');
    const ev2 = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    out.addEventListener('click', (e) => e.preventDefault());
    out.dispatchEvent(ev2);
    expect(window.location.pathname).toBe('/');
    home.remove();
    out.remove();
  });

  it('game keyboard shortcuts cannot fire while the landing is showing', () => {
    window.history.replaceState(null, '', '/');
    router = startRouter({ onRoute: vi.fn() });
    const shortcut = vi.fn();
    window.addEventListener('keydown', shortcut);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete' }));
    expect(shortcut).not.toHaveBeenCalled();
    router.navigate('/play');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete' }));
    expect(shortcut).toHaveBeenCalledTimes(1);
    window.removeEventListener('keydown', shortcut);
  });
});

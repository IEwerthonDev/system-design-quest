import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getComponentsForTier, listChaosEvents, listProblems } from '@sdq/shared';
import { setLocale } from '../i18n/locale';
import { mountLanding } from './landing';

function memory(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
  };
}

describe('landing (DESIGN §B.0)', () => {
  let host: HTMLElement;
  beforeEach(() => {
    setLocale('pt-BR');
    host = document.createElement('div');
    document.body.append(host);
  });
  afterEach(() => host.remove());

  it('header shows the Systems Grimoire logo, the seal on narrow screens', () => {
    mountLanding(host, { onPlayGuest: vi.fn(), onSignIn: vi.fn(), lazyStage: false, storage: memory() });
    const img = host.querySelector<HTMLImageElement>('.sdq-landing__brand img')!;
    expect(img.alt).toBe('Systems Grimoire');
    expect(img.getAttribute('src')).toBe('/brand/logo-horizontal-compacto.svg');
    const seal = host.querySelector<HTMLSourceElement>('.sdq-landing__brand source')!;
    expect(seal.getAttribute('srcset')).toBe('/brand/selo.svg');
    expect(seal.media).toBe('(max-width: 640px)');
    expect(host.textContent).not.toContain('System Design Quest');
  });

  it('one h1 with the 3-second sentence, labelled stage figure and both actions', () => {
    mountLanding(host, { onPlayGuest: vi.fn(), onSignIn: vi.fn(), lazyStage: false, storage: memory() });
    const h1s = host.querySelectorAll('h1');
    expect(h1s).toHaveLength(1);
    expect(h1s[0]!.textContent).toBe('Desenhe sistemas. Veja onde eles quebram.');
    expect(host.querySelector('[data-testid="landing-play-guest"]')?.textContent).toBe('Jogar agora, sem login');
    expect(host.querySelector('[data-testid="landing-signin"]')?.textContent).toBe('Entrar com Google');
    const figure = host.querySelector('figure[data-testid="landing-stage"]')!;
    expect(figure.getAttribute('aria-labelledby')).toBeTruthy();
    expect(host.querySelector('[data-testid="landing-readout"]')?.getAttribute('aria-live')).toBe('polite');
  });

  it('facts come from the code, not from fixed strings', () => {
    mountLanding(host, { onPlayGuest: vi.fn(), onSignIn: vi.fn(), lazyStage: false, storage: memory() });
    const nums = [...host.querySelectorAll('.sdq-landing__num')].map((n) => n.textContent);
    expect(nums).toContain(String(listProblems().length));
    expect(nums).toContain(String(getComponentsForTier(2).length));
    expect(nums).toContain(String(listChaosEvents().length));
  });

  it('the failure count and the failure names in its sentence come from the same catalogue', () => {
    mountLanding(host, { onPlayGuest: vi.fn(), onSignIn: vi.fn(), lazyStage: false, storage: memory() });
    const row = [...host.querySelectorAll('[data-testid="landing-facts"] li')].find((li) => li.querySelector('.sdq-landing__num')?.textContent === String(listChaosEvents().length))!;
    expect(row).toBeTruthy();
    const text = row.textContent!.toLowerCase();
    for (const id of ['instance_crash', 'network_partition', 'cache_stampede', 'az_failure'] as const) {
      expect(text).toContain(listChaosEvents().find((e) => e.id === id)!.labelPt.toLowerCase());
    }
    expect(text).not.toContain('{examples}');
  });

  it('play and sign-in both remember the intro; sign-in uses the existing OAuth flow', () => {
    const storage = memory();
    const onPlayGuest = vi.fn();
    const onSignIn = vi.fn();
    mountLanding(host, { onPlayGuest, onSignIn, lazyStage: false, storage });
    host.querySelector<HTMLButtonElement>('[data-testid="landing-signin"]')!.click();
    expect(onSignIn).toHaveBeenCalled();
    expect(storage.getItem('sdq-intro-seen')).toBe('1');
    host.querySelector<HTMLButtonElement>('[data-testid="landing-play-guest"]')!.click();
    expect(onPlayGuest).toHaveBeenCalled();
  });

  it('switches to English through the locale buttons', () => {
    const storage = memory();
    mountLanding(host, { onPlayGuest: vi.fn(), onSignIn: vi.fn(), lazyStage: false, storage });
    host.querySelector<HTMLButtonElement>('[data-testid="landing-locale-en"]')!.click();
    expect(host.querySelector('h1')?.textContent).toBe('Design systems. Watch where they break.');
    setLocale('pt-BR');
  });
});

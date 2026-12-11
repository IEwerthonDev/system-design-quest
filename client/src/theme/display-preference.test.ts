import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPreferences } from '../storage/preferences';
import {
  applyPalettePreference,
  effectivePalette,
  PALETTE_CHANGE_EVENT,
  previewPalette,
  setFollowSystem,
  setGlow,
  setGrid,
  setPalette,
  setTextScale,
  surprisePalette,
  watchSystemScheme,
} from './palette-preference';
import { PALETTES } from './palettes';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length(): number {
    return this.data.size;
  }
  clear(): void {
    this.data.clear();
  }
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

/** Sistema falso: claro ou escuro, com quem escuta a troca. */
function fakeScheme(light: boolean): { set(next: boolean): void } {
  let isLight = light;
  const listeners = new Set<() => void>();
  vi.stubGlobal('matchMedia', (q: string) => ({
    get matches() {
      return q === '(prefers-color-scheme: light)' && isLight;
    },
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  }));
  return {
    set(next) {
      isLight = next;
      listeners.forEach((fn) => fn());
    },
  };
}

const html = document.documentElement;

describe('opções de exibição (AD-144)', () => {
  let storage: MemoryStorage;
  let meta: HTMLMetaElement;

  beforeEach(() => {
    storage = new MemoryStorage();
    meta = Object.assign(document.createElement('meta'), { name: 'theme-color', content: 'x' });
    document.head.append(meta);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    meta.remove();
    for (const k of ['palette', 'states', 'glow', 'textScale', 'grid']) delete html.dataset[k];
  });

  it('seguir o sistema usa a escura escolhida no escuro e a clara no claro, e acompanha a troca ao vivo', () => {
    const system = fakeScheme(false);
    const stop = watchSystemScheme(storage);
    setFollowSystem(true, storage, { systemDark: 'grove', systemLight: 'willow' });
    expect(html.dataset.palette).toBe('grove');
    let events = 0;
    const count = (): void => void events++;
    window.addEventListener(PALETTE_CHANGE_EVENT, count);
    system.set(true);
    window.removeEventListener(PALETTE_CHANGE_EVENT, count);
    expect(html.dataset.palette).toBe('willow');
    expect(meta.content).toBe(PALETTES.willow.colors.abyss);
    expect(events).toBe(1);
    stop();
  });

  it('escolher uma paleta fixa sai do modo sistema', () => {
    fakeScheme(true);
    setFollowSystem(true, storage);
    expect(effectivePalette(storage)).toBe('parchment');
    setPalette('ember', storage);
    expect(loadPreferences(storage).paletteMode).toBe('fixed');
    expect(html.dataset.palette).toBe('ember');
  });

  it('a prévia pinta sem gravar e volta ao que está salvo', () => {
    setPalette('frost', storage);
    previewPalette('sepia', storage);
    expect(html.dataset.palette).toBe('sepia');
    expect(meta.content).toBe(PALETTES.sepia.colors.abyss);
    expect(loadPreferences(storage).palette).toBe('frost');
    previewPalette(null, storage);
    expect(html.dataset.palette).toBe('frost');
    expect(meta.content).toBe(PALETTES.frost.colors.abyss);
  });

  it('Surpreenda-me sorteia uma paleta diferente da atual e a grava', () => {
    setPalette('amethyst', storage);
    const picks = new Set<string>();
    for (const r of [0, 0.5, 0.999]) picks.add(surprisePalette(storage, () => r));
    expect(picks.has('amethyst')).toBe(false);
    expect(picks.size).toBeGreaterThan(1);
    setPalette('amethyst', storage);
    expect(surprisePalette(storage, () => 0)).not.toBe('amethyst');
    expect(loadPreferences(storage).palette).not.toBe('amethyst');
  });

  it('brilho suave, tamanho do texto e grade viram atributos no <html> só fora do padrão', () => {
    setGlow('soft', storage);
    setTextScale(125, storage);
    setGrid('hidden', storage);
    expect(html.dataset).toMatchObject({ glow: 'soft', textScale: '125', grid: 'hidden' });
    setGlow('normal', storage);
    setTextScale(100, storage);
    setGrid('visible', storage);
    applyPalettePreference(storage);
    expect(html.dataset.glow ?? html.dataset.textScale ?? html.dataset.grid).toBeUndefined();
  });
});

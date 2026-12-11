import { describe, expect, it } from 'vitest';
import guardSource from '../../public/route-guard.js?raw';
import { PREFERENCES_STORAGE_KEY } from '../storage/keys';
import { PALETTE_IDS, PALETTES } from './palettes';

interface Run {
  attrs: Record<string, string>;
  scheme: string;
  theme: string;
}

/** Roda o route-guard.js de verdade num window falso: ele é síncrono no <head>, antes do primeiro paint. */
function runGuard(pathname: string, stored: unknown, moreContrast = false, light = false): Run {
  const attrs: Record<string, string> = {};
  const metas: Record<string, { content: string; setAttribute: (k: string, v: string) => void }> = {};
  for (const name of ['color-scheme', 'theme-color']) {
    const m = { content: 'dark', setAttribute: (_k: string, v: string) => void (m.content = v) };
    metas[name] = m;
  }
  const store = new Map<string, string>();
  if (stored !== undefined) store.set(PREFERENCES_STORAGE_KEY, typeof stored === 'string' ? stored : JSON.stringify(stored));
  const fakeWindow = {
    location: { pathname, search: '', hash: '' },
    history: { state: null, replaceState: () => undefined },
    localStorage: { getItem: (k: string) => store.get(k) ?? null },
    matchMedia: (q: string) => ({ matches: (moreContrast && q === '(prefers-contrast: more)') || (light && q === '(prefers-color-scheme: light)') }),
    document: {
      documentElement: { setAttribute: (k: string, v: string) => void (attrs[k] = v) },
      querySelector: (sel: string) => metas[/name="([^"]+)"/.exec(sel)?.[1] ?? ''] ?? null,
    },
  };
  new Function('window', guardSource)(fakeWindow);
  return { attrs, scheme: metas['color-scheme']!.content, theme: metas['theme-color']!.content };
}

describe('route-guard.js aplica a paleta antes do primeiro paint (AD-144)', () => {
  it.each(PALETTE_IDS)('%s guardada em sdq-user-preferences vira data-palette e metas de /play', (id) => {
    const run = runGuard('/play', { palette: id });
    expect(run.attrs['data-palette']).toBe(id);
    expect(run.scheme).toBe(PALETTES[id].scheme);
    expect(run.theme).toBe(PALETTES[id].colors.abyss);
  });

  it('estados daltônicos guardados viram data-states="cvd", com qualquer paleta', () => {
    expect(runGuard('/play', { cvdStates: true }).attrs['data-states']).toBe('cvd');
    expect(runGuard('/play', { palette: 'parchment', cvdStates: true }).attrs).toMatchObject({ 'data-palette': 'parchment', 'data-states': 'cvd' });
    expect(runGuard('/play', { cvdStates: false }).attrs['data-states']).toBeUndefined();
  });

  it('sem escolha não marca paleta; com prefers-contrast: more as metas já são da Obsidiana', () => {
    const plain = runGuard('/play', undefined);
    expect(plain.attrs['data-palette']).toBeUndefined();
    expect(plain.theme).toBe(PALETTES.amethyst.colors.abyss);
    const more = runGuard('/play', undefined, true);
    expect(more.attrs['data-palette']).toBeUndefined();
    expect(more.theme).toBe(PALETTES.obsidian.colors.abyss);
  });

  it('valor estranho ou JSON quebrado não marca nada', () => {
    expect(runGuard('/play', { palette: 'toString' }).attrs['data-palette']).toBeUndefined();
    expect(runGuard('/play', '{oops').attrs['data-palette']).toBeUndefined();
  });

  it.each(['/', '/en'])('a landing %s segue a paleta guardada, metas incluídas (AD-148)', (path) => {
    const run = runGuard(path, { palette: 'parchment' });
    expect(run.attrs['data-route']).toBe('landing');
    expect(run.attrs['data-palette']).toBe('parchment');
    expect(run.scheme).toBe('light');
    expect(run.theme).toBe(PALETTES.parchment.colors.abyss);
  });

  it('seguir o sistema: a escura escolhida no escuro, a clara escolhida no claro', () => {
    const stored = { paletteMode: 'system', systemDark: 'frost', systemLight: 'sepia', palette: 'neon' };
    const dark = runGuard('/play', stored, false, false);
    expect(dark.attrs['data-palette']).toBe('frost');
    expect(dark.theme).toBe(PALETTES.frost.colors.abyss);
    const light = runGuard('/play', stored, false, true);
    expect(light.attrs['data-palette']).toBe('sepia');
    expect(light.scheme).toBe('light');
  });

  it('seguir o sistema com par inválido cai na Ametista e no Pergaminho', () => {
    const stored = { paletteMode: 'system', systemDark: 'sepia', systemLight: 'nope' };
    expect(runGuard('/play', stored, false, false).attrs['data-palette']).toBe('amethyst');
    expect(runGuard('/play', stored, false, true).attrs['data-palette']).toBe('parchment');
  });

  it('brilho suave, texto maior e grade marcam o <html>; o padrão não marca nada', () => {
    expect(runGuard('/play', { glow: 'soft', textScale: 125, grid: 'hidden' }).attrs).toMatchObject({ 'data-glow': 'soft', 'data-text-scale': '125', 'data-grid': 'hidden' });
    expect(runGuard('/play', { textScale: 112, grid: 'subtle' }).attrs).toMatchObject({ 'data-text-scale': '112', 'data-grid': 'subtle' });
    const plain = runGuard('/play', { glow: 'normal', textScale: 100, grid: 'visible' }).attrs;
    expect(plain['data-glow'] ?? plain['data-text-scale'] ?? plain['data-grid']).toBeUndefined();
    expect(runGuard('/play', { textScale: 300, grid: 'dots', glow: 'max' }).attrs['data-text-scale']).toBeUndefined();
  });
});

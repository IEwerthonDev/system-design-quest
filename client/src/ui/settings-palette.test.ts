import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PALETTES_UI_EN, PALETTES_UI_PT_BR } from '../i18n/catalog-palettes';
import { setLocale } from '../i18n/locale';
import { loadPreferences, PREFERENCES_STORAGE_KEY } from '../storage/preferences';
import { PALETTE_CHANGE_EVENT, setPalette } from '../theme/palette-preference';
import { PALETTE_IDS, PALETTES, type PaletteId } from '../theme/palettes';
import { mountSettingsPanel } from './settings-panel';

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

const html = document.documentElement;

function meta(name: string): HTMLMetaElement {
  const el = document.createElement('meta');
  el.name = name;
  el.content = 'x';
  document.head.append(el);
  return el;
}

describe('Configurações → Paleta (AD-144)', () => {
  let storage: MemoryStorage;
  let host: HTMLElement;
  let metas: HTMLMetaElement[];

  beforeEach(() => {
    storage = new MemoryStorage();
    host = document.createElement('div');
    document.body.append(host);
    metas = [meta('color-scheme'), meta('theme-color')];
  });

  afterEach(() => {
    host.remove();
    metas.forEach((m) => m.remove());
    delete html.dataset.palette;
    delete html.dataset.states;
    for (const k of ['glow', 'textScale', 'grid']) delete html.dataset[k];
  });

  const radios = (): HTMLInputElement[] => [...host.querySelectorAll<HTMLInputElement>('[data-testid="settings-palette"] input[type="radio"]')];

  it('offers every palette as one keyboard radio group, Ametista checked when nothing was chosen', () => {
    mountSettingsPanel(host, { storage });
    const group = host.querySelector('[data-testid="settings-palette"]')!;
    expect(group.getAttribute('role')).toBe('radiogroup');
    expect(radios().map((r) => r.value)).toEqual([...PALETTE_IDS]);
    expect(new Set(radios().map((r) => r.name)).size).toBe(1);
    expect(radios().find((r) => r.checked)?.value).toBe('amethyst');
    for (const r of radios()) expect(r.closest('label')?.textContent?.trim()).not.toBe('');
  });

  it('picking Pergaminho changes the page live, saves it and says it on <html> and the metas', () => {
    mountSettingsPanel(host, { storage });
    let events = 0;
    const onChange = (): void => void events++;
    window.addEventListener(PALETTE_CHANGE_EVENT, onChange);
    const parchment = radios().find((r) => r.value === 'parchment')!;
    parchment.checked = true;
    parchment.dispatchEvent(new Event('change', { bubbles: true }));
    window.removeEventListener(PALETTE_CHANGE_EVENT, onChange);

    expect(html.dataset.palette).toBe('parchment');
    expect(loadPreferences(storage).palette).toBe('parchment');
    expect(JSON.parse(storage.getItem(PREFERENCES_STORAGE_KEY)!).palette).toBe('parchment');
    expect(events).toBe(1);
    expect(metas[0]!.content).toBe('light');
    expect(metas[1]!.content).toBe(PALETTES.parchment.colors.abyss);
  });

  it('the colour-blind toggle combines with any palette and repaints the samples', () => {
    mountSettingsPanel(host, { storage });
    setPalette('obsidian', storage);
    const toggle = host.querySelector<HTMLInputElement>('[data-testid="settings-cvd-toggle"]')!;
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    expect(html.dataset.palette).toBe('obsidian');
    expect(html.dataset.states).toBe('cvd');
    expect(loadPreferences(storage).cvdStates).toBe(true);
    const sample = host.querySelector<HTMLElement>('[data-palette-option="parchment"] .sdq-palette-sample')!;
    expect(sample.style.getPropertyValue('--g-ok')).toBe(PALETTES.parchment.cvdStates.ok);
    expect(sample.style.getPropertyValue('--g-abyss')).toBe(PALETTES.parchment.colors.abyss);
  });

  it('follows a change made elsewhere (Ctrl+K) without remounting', () => {
    mountSettingsPanel(host, { storage });
    setPalette('vigil', storage);
    expect(radios().find((r) => r.checked)?.value).toBe('vigil');
  });

  it('every palette string exists in PT and EN', () => {
    expect(Object.keys(PALETTES_UI_EN).sort()).toEqual(Object.keys(PALETTES_UI_PT_BR).sort());
    setLocale('en', storage);
    mountSettingsPanel(host, { storage });
    expect(host.querySelector('[data-palette-option="vigil"]')?.textContent).toContain('Vigil');
    expect(host.querySelector('[data-testid="settings-palette"] legend')?.textContent).toBe('Palette');
  });

  it('groups the cards as Escuras, Claras and Acessíveis, each card in the group of its palette', () => {
    mountSettingsPanel(host, { storage });
    const groups = [...host.querySelectorAll<HTMLElement>('[data-palette-group]')];
    expect(groups.map((g) => g.dataset.paletteGroup)).toEqual(['dark', 'light', 'accessible']);
    expect(groups.map((g) => g.querySelector('.sdq-settings-palette__group-title')?.textContent)).toEqual(['Escuras', 'Claras', 'Acessíveis']);
    for (const g of groups) {
      for (const card of g.querySelectorAll<HTMLElement>('[data-palette-option]')) expect(PALETTES[card.dataset.paletteOption as PaletteId].group).toBe(g.dataset.paletteGroup);
    }
    expect(host.querySelector('[data-testid="settings-palette-scroll"]')).not.toBeNull();
  });

  it('search filters by name without accents, hides empty groups and says when nothing matches', () => {
    mountSettingsPanel(host, { storage });
    const search = host.querySelector<HTMLInputElement>('[data-testid="settings-palette-search"]')!;
    search.value = 'neve';
    search.dispatchEvent(new Event('input'));
    const visible = [...host.querySelectorAll<HTMLElement>('[data-palette-option]')].filter((c) => !c.hidden).map((c) => c.dataset.paletteOption);
    expect(visible).toEqual(['snowfall']);
    expect(host.querySelector<HTMLElement>('[data-palette-group="dark"]')!.hidden).toBe(true);
    search.value = 'lua de sangue';
    search.dispatchEvent(new Event('input'));
    expect([...host.querySelectorAll<HTMLElement>('[data-palette-option]')].filter((c) => !c.hidden).map((c) => c.dataset.paletteOption)).toEqual(['bloodmoon']);
    search.value = 'xyz';
    search.dispatchEvent(new Event('input'));
    expect(host.querySelector<HTMLElement>('.sdq-settings-palette__empty')!.hidden).toBe(false);
  });

  it('hovering a card previews it on the page without saving; leaving the list reverts', () => {
    mountSettingsPanel(host, { storage });
    setPalette('frost', storage);
    const card = host.querySelector<HTMLElement>('[data-palette-option="sepia"]')!;
    card.dispatchEvent(Object.assign(new Event('pointerenter'), { pointerType: 'mouse' }));
    expect(html.dataset.palette).toBe('sepia');
    expect(loadPreferences(storage).palette).toBe('frost');
    host.querySelector('[data-testid="settings-palette-scroll"]')!.dispatchEvent(Object.assign(new Event('pointerleave'), { pointerType: 'mouse' }));
    expect(html.dataset.palette).toBe('frost');
  });

  it('follow the system, glow, text size and grid are saved from their controls', () => {
    mountSettingsPanel(host, { storage });
    const pair = host.querySelector<HTMLElement>('[data-testid="settings-system-pair"]')!;
    expect(pair.hidden).toBe(true);
    const toggle = host.querySelector<HTMLInputElement>('[data-testid="settings-system-toggle"]')!;
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    expect(pair.hidden).toBe(false);
    const dark = host.querySelector<HTMLSelectElement>('[data-testid="settings-system-dark"]')!;
    expect([...dark.options].every((o) => PALETTES[o.value as PaletteId].scheme === 'dark')).toBe(true);
    const light = host.querySelector<HTMLSelectElement>('[data-testid="settings-system-light"]')!;
    expect([...light.options].every((o) => PALETTES[o.value as PaletteId].scheme === 'light')).toBe(true);
    dark.value = 'grove';
    dark.dispatchEvent(new Event('change'));
    const pick = (testId: string, value: string): void => {
      const sel = host.querySelector<HTMLSelectElement>(`[data-testid="${testId}"]`)!;
      sel.value = value;
      sel.dispatchEvent(new Event('change'));
    };
    pick('settings-glow-select', 'soft');
    pick('settings-text-scale-select', '112');
    pick('settings-grid-select', 'subtle');
    expect(loadPreferences(storage)).toMatchObject({ paletteMode: 'system', systemDark: 'grove', glow: 'soft', textScale: 112, grid: 'subtle' });
    expect(html.dataset).toMatchObject({ glow: 'soft', textScale: '112', grid: 'subtle' });
  });

  it('Surprise me picks another palette and checks its card', () => {
    mountSettingsPanel(host, { storage });
    host.querySelector<HTMLButtonElement>('[data-testid="settings-palette-surprise"]')!.click();
    const chosen = loadPreferences(storage).palette;
    expect(chosen).not.toBeNull();
    expect(chosen).not.toBe('amethyst');
    expect(radios().find((r) => r.checked)?.value).toBe(chosen);
  });
});

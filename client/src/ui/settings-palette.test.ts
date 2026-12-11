import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PALETTES_UI_EN, PALETTES_UI_PT_BR } from '../i18n/catalog-palettes';
import { setLocale } from '../i18n/locale';
import { loadPreferences, PREFERENCES_STORAGE_KEY } from '../storage/preferences';
import { PALETTE_CHANGE_EVENT, setPalette } from '../theme/palette-preference';
import { PALETTES } from '../theme/palettes';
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
  });

  const radios = (): HTMLInputElement[] => [...host.querySelectorAll<HTMLInputElement>('[data-testid="settings-palette"] input[type="radio"]')];

  it('offers the four palettes as one keyboard radio group, Ametista checked when nothing was chosen', () => {
    mountSettingsPanel(host, { storage });
    const group = host.querySelector('[data-testid="settings-palette"]')!;
    expect(group.getAttribute('role')).toBe('radiogroup');
    expect(radios().map((r) => r.value)).toEqual(['amethyst', 'parchment', 'obsidian', 'vigil']);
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
});

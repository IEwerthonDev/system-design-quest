import { loadPreferences, savePreferences } from '../storage/preferences';
import { DEFAULT_PALETTE, HIGH_CONTRAST_PALETTE, PALETTES, type PaletteId } from './palettes';

export const PALETTE_CHANGE_EVENT = 'sdq:palettechange';

function prefersMoreContrast(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-contrast: more)').matches;
}

/** A escolha do jogador em Configurações, ou null quando ninguém escolheu. */
export function paletteChoice(storage?: Storage): PaletteId | null {
  try {
    return loadPreferences(storage).palette;
  } catch {
    return null;
  }
}

export function cvdStatesChoice(storage?: Storage): boolean {
  try {
    return loadPreferences(storage).cvdStates;
  } catch {
    return false;
  }
}

/** A paleta na tela: a escolha, ou Obsidiana com `prefers-contrast: more`, ou Ametista. */
export function effectivePalette(storage?: Storage): PaletteId {
  return paletteChoice(storage) ?? (prefersMoreContrast() ? HIGH_CONTRAST_PALETTE : DEFAULT_PALETTE);
}

function setMeta(doc: Document, name: string, content: string): void {
  doc.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.setAttribute('content', content);
}

/**
 * Espelha a preferência no `<html>` (`data-palette`, `data-states`) e nas metas `color-scheme` e `theme-color`.
 * Sem escolha, `data-palette` some e o CSS decide entre Ametista e Obsidiana pela mídia.
 * O mesmo que `public/route-guard.js` faz antes do primeiro paint.
 */
export function applyPalettePreference(storage?: Storage, doc: Document | undefined = typeof document === 'undefined' ? undefined : document): void {
  if (!doc) return;
  const html = doc.documentElement;
  const choice = paletteChoice(storage);
  if (choice) html.dataset.palette = choice;
  else delete html.dataset.palette;
  if (cvdStatesChoice(storage)) html.dataset.states = 'cvd';
  else delete html.dataset.states;
  const palette = PALETTES[effectivePalette(storage)];
  setMeta(doc, 'color-scheme', palette.scheme);
  setMeta(doc, 'theme-color', palette.colors.abyss);
}

function announce(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(PALETTE_CHANGE_EVENT));
}

export function setPalette(id: PaletteId, storage?: Storage): void {
  savePreferences({ palette: id }, storage);
  applyPalettePreference(storage);
  announce();
}

export function setCvdStates(on: boolean, storage?: Storage): void {
  savePreferences({ cvdStates: on }, storage);
  applyPalettePreference(storage);
  announce();
}

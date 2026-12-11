import { DEFAULT_PREFERENCES, loadPreferences, savePreferences, type UserPreferences } from '../storage/preferences';
import { DEFAULT_PALETTE, HIGH_CONTRAST_PALETTE, PALETTE_IDS, PALETTES, type PaletteId } from './palettes';

export const PALETTE_CHANGE_EVENT = 'sdq:palettechange';

const LIGHT_QUERY = '(prefers-color-scheme: light)';

function matches(query: string): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
}

function prefs(storage?: Storage): UserPreferences {
  try {
    return loadPreferences(storage);
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

/** A escolha do jogador em Configurações, ou null quando ninguém escolheu (no modo "seguir o sistema", a da vez). */
export function paletteChoice(storage?: Storage): PaletteId | null {
  const p = prefs(storage);
  if (p.paletteMode === 'system') return matches(LIGHT_QUERY) ? p.systemLight : p.systemDark;
  return p.palette;
}

export function cvdStatesChoice(storage?: Storage): boolean {
  return prefs(storage).cvdStates;
}

/** A paleta na tela: a escolha (ou a do sistema), ou Obsidiana com `prefers-contrast: more`, ou Ametista. */
export function effectivePalette(storage?: Storage): PaletteId {
  return paletteChoice(storage) ?? (matches('(prefers-contrast: more)') ? HIGH_CONTRAST_PALETTE : DEFAULT_PALETTE);
}

function setMeta(doc: Document, name: string, content: string): void {
  doc.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.setAttribute('content', content);
}

function setAttr(html: HTMLElement, key: string, value: string | null): void {
  if (value === null) delete html.dataset[key];
  else html.dataset[key] = value;
}

/** Metas `color-scheme` e `theme-color` de uma paleta. */
function applyMetas(doc: Document, id: PaletteId): void {
  const palette = PALETTES[id];
  setMeta(doc, 'color-scheme', palette.scheme);
  setMeta(doc, 'theme-color', palette.colors.abyss);
}

/**
 * Espelha a preferência no `<html>` e nas metas `color-scheme` e `theme-color`:
 * `data-palette`, `data-states`, `data-glow`, `data-text-scale` e `data-grid` (só quando fogem do padrão).
 * Sem escolha, `data-palette` some e o CSS decide entre Ametista e Obsidiana pela mídia.
 * O mesmo que `public/route-guard.js` faz antes do primeiro paint.
 */
export function applyPalettePreference(storage?: Storage, doc: Document | undefined = typeof document === 'undefined' ? undefined : document): void {
  if (!doc) return;
  const html = doc.documentElement;
  const p = prefs(storage);
  setAttr(html, 'palette', paletteChoice(storage));
  setAttr(html, 'states', p.cvdStates ? 'cvd' : null);
  setAttr(html, 'glow', p.glow === 'soft' ? 'soft' : null);
  setAttr(html, 'textScale', p.textScale === 100 ? null : String(p.textScale));
  setAttr(html, 'grid', p.grid === 'visible' ? null : p.grid);
  applyMetas(doc, effectivePalette(storage));
}

function announce(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(PALETTE_CHANGE_EVENT));
}

function save(update: Partial<UserPreferences>, storage?: Storage): void {
  savePreferences(update, storage);
  applyPalettePreference(storage);
  announce();
}

/** Escolhe uma paleta fixa (sai do modo "seguir o sistema"). */
export function setPalette(id: PaletteId, storage?: Storage): void {
  save({ palette: id, paletteMode: 'fixed' }, storage);
}

export function setCvdStates(on: boolean, storage?: Storage): void {
  save({ cvdStates: on }, storage);
}

/** Liga ou desliga "seguir o sistema"; com `dark`/`light`, troca a paleta de cada esquema. */
export function setFollowSystem(on: boolean, storage?: Storage, pair: Partial<Pick<UserPreferences, 'systemDark' | 'systemLight'>> = {}): void {
  save({ paletteMode: on ? 'system' : 'fixed', ...pair }, storage);
}

export function setGlow(glow: UserPreferences['glow'], storage?: Storage): void {
  save({ glow }, storage);
}

export function setTextScale(textScale: UserPreferences['textScale'], storage?: Storage): void {
  save({ textScale }, storage);
}

export function setGrid(grid: UserPreferences['grid'], storage?: Storage): void {
  save({ grid }, storage);
}

/** "Surpreenda-me": sorteia uma paleta diferente da que está na tela e a fixa. */
export function surprisePalette(storage?: Storage, random: () => number = Math.random): PaletteId {
  const current = effectivePalette(storage);
  const pool = PALETTE_IDS.filter((id) => id !== current);
  const pick = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]!;
  setPalette(pick, storage);
  return pick;
}

/**
 * Prévia no seletor: pinta a página com `id` sem gravar nada. `null` volta ao que está salvo.
 * Não avisa ninguém (`PALETTE_CHANGE_EVENT`): é só a tela, a escolha não mudou.
 */
export function previewPalette(id: PaletteId | null, storage?: Storage, doc: Document | undefined = typeof document === 'undefined' ? undefined : document): void {
  if (!doc) return;
  if (id === null) {
    applyPalettePreference(storage, doc);
    return;
  }
  doc.documentElement.dataset.palette = id;
  applyMetas(doc, id);
}

/** No modo "seguir o sistema", acompanha a troca de claro/escuro do sistema sem recarregar. */
export function watchSystemScheme(storage?: Storage): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined;
  const mq = window.matchMedia(LIGHT_QUERY);
  const onChange = (): void => {
    if (prefs(storage).paletteMode !== 'system') return;
    applyPalettePreference(storage);
    announce();
  };
  mq.addEventListener?.('change', onChange);
  return () => mq.removeEventListener?.('change', onChange);
}

import { PALETTES_UI_EN, PALETTES_UI_PT_BR } from '../i18n/catalog-palettes';
import { paletteColors, type PaletteId } from './palettes';

/**
 * Amostra de uma paleta (fundo, painel, texto, destaque e o trio ok/aviso/gargalo), pintada com as cores
 * da própria paleta e não com as da página. Usada nas Configurações e no seletor do topo (AD-148).
 */
export const PALETTE_SAMPLE_CSS = `
    .sdq-palette-sample {
      display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 4px; height: 36px; padding: 5px;
      border-radius: var(--g-r-ctl); background: var(--g-abyss); border: 1px solid var(--g-line-iron); box-sizing: border-box;
    }
    .sdq-palette-sample__tile { display: grid; gap: 3px; padding: 3px; height: 100%; box-sizing: border-box; background: var(--g-stone); border: 1px solid var(--g-line-rune); border-radius: 2px; }
    .sdq-palette-sample__text { height: 3px; width: 70%; background: var(--g-bone); border-radius: 1px; }
    .sdq-palette-sample__accent { height: 3px; width: 40%; background: var(--g-arcane); border-radius: 1px; }
    .sdq-palette-sample__states { display: grid; gap: 2px; }
    .sdq-palette-sample__states i { display: block; width: 14px; height: 6px; border-radius: 1px; }
    .sdq-palette-sample__states i:nth-child(1) { background: var(--g-ok); }
    .sdq-palette-sample__states i:nth-child(2) { background: var(--g-warn); }
    .sdq-palette-sample__states i:nth-child(3) { background: var(--g-hot); }
`;

const span = (className: string): HTMLSpanElement => Object.assign(document.createElement('span'), { className });

export function createPaletteSample(): HTMLSpanElement {
  const sample = span('sdq-palette-sample');
  sample.setAttribute('aria-hidden', 'true');
  const tile = span('sdq-palette-sample__tile');
  tile.append(span('sdq-palette-sample__text'), span('sdq-palette-sample__accent'));
  const states = span('sdq-palette-sample__states');
  states.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
  sample.append(tile, states);
  return sample;
}

export function paintPaletteSample(sample: HTMLElement, id: PaletteId, cvd: boolean): void {
  for (const [token, value] of Object.entries(paletteColors(id, cvd))) sample.style.setProperty(`--g-${token}`, value);
}

/** Texto do catálogo de paletas sem passar pelo `t()` (que traz o catálogo inteiro do jogo para a landing). */
export function paletteText(key: string, locale: string): string {
  const table = locale === 'en' ? PALETTES_UI_EN : PALETTES_UI_PT_BR;
  return table[key] ?? PALETTES_UI_PT_BR[key] ?? key;
}

export const paletteName = (id: PaletteId, locale: string): string => paletteText(`settings.palette.${id}`, locale);

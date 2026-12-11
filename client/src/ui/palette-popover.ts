import { cvdStatesChoice, effectivePalette, PALETTE_CHANGE_EVENT, previewPalette, setPalette } from '../theme/palette-preference';
import { createPaletteSample, paintPaletteSample, PALETTE_SAMPLE_CSS, paletteName, paletteText } from '../theme/palette-sample';
import { PALETTE_GROUPS, PALETTE_IDS, PALETTES, type PaletteId } from '../theme/palettes';
import type { PaletteButtonOptions } from './palette-button';

/**
 * Seletor de paleta do topo (AD-148): lista as 18 paletas com amostra e nome, a atual marcada.
 * Escolher grava no mesmo `sdq-user-preferences` das Configurações (`setPalette`), então as duas formas
 * ficam iguais e o `route-guard.js` aplica no próximo carregamento. Setas e foco mostram a prévia sem gravar;
 * Esc, Tab ou clique fora fecham e voltam ao que está salvo; o foco volta ao botão.
 */

export interface PalettePopover {
  root: HTMLElement;
  close(restoreFocus?: boolean): void;
}

const STYLE_ID = 'sg-palette-pop-styles';

function injectStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .sg-palette-pop {
      position: absolute; z-index: 1000; box-sizing: border-box; display: flex; flex-direction: column;
      width: min(280px, calc(100vw - 24px)); padding: 10px 6px 6px;
      background: var(--g-crypt); color: var(--g-bone); border: 1px solid var(--g-line-rune); border-radius: var(--g-r-panel);
      box-shadow: var(--g-float); font: 400 14px/1.3 var(--g-font-body);
    }
    .sg-palette-pop__title { margin: 0 6px 6px; font: 600 13px var(--g-font-body); letter-spacing: .04em; text-transform: uppercase; color: var(--g-ash); }
    .sg-palette-pop__list { overflow-y: auto; overscroll-behavior: contain; padding: 2px; outline: none; }
    .sg-palette-pop__group-title { margin: 8px 6px 4px; font: 600 12px var(--g-font-body); color: var(--g-dust); }
    .sg-palette-pop__group:first-child .sg-palette-pop__group-title { margin-top: 0; }
    .sg-palette-pop__option {
      display: grid; grid-template-columns: 56px 1fr auto; align-items: center; gap: 10px; min-height: 40px; padding: 2px 8px 2px 4px;
      border: 1px solid transparent; border-radius: var(--g-r-ctl); cursor: pointer; color: var(--g-bone); outline: none;
    }
    .sg-palette-pop__option .sdq-palette-sample { height: 30px; padding: 4px; }
    .sg-palette-pop__option:hover { background: var(--g-stone-hi); }
    .sg-palette-pop__option:focus-visible { box-shadow: var(--g-focus); }
    .sg-palette-pop__option[aria-selected='true'] { background: var(--g-arcane-night); border-color: var(--g-arcane); }
    .sg-palette-pop__check { color: var(--g-arcane); font-weight: 700; visibility: hidden; }
    .sg-palette-pop__option[aria-selected='true'] .sg-palette-pop__check { visibility: visible; }
    @media (pointer: coarse), (max-width: 640px) {
      .sg-palette-pop__option { min-height: 44px; }
    }
    ${PALETTE_SAMPLE_CSS}
  `;
  document.head.append(style);
}

const open = new WeakMap<HTMLButtonElement, PalettePopover>();
let uid = 0;

export function togglePalettePopover(btn: HTMLButtonElement, options: PaletteButtonOptions): PalettePopover | null {
  const current = open.get(btn);
  if (current) {
    current.close(true);
    return null;
  }
  return openPalettePopover(btn, options);
}

export function openPalettePopover(btn: HTMLButtonElement, options: PaletteButtonOptions): PalettePopover {
  const existing = open.get(btn);
  if (existing) {
    existing.root.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    return existing;
  }
  injectStyles();
  const { storage } = options;
  const locale = options.locale();
  const id = `sg-palette-pop-${++uid}`;

  const root = document.createElement('div');
  root.className = 'sg-palette-pop';
  root.setAttribute('data-testid', 'palette-popover');
  /* fora do #landing: index.html esconde os outros filhos do body na landing, menos este */
  root.setAttribute('data-palette-popover', '');
  const title = document.createElement('p');
  title.className = 'sg-palette-pop__title';
  title.id = `${id}-title`;
  title.textContent = paletteText('palettePicker.title', locale);
  const list = document.createElement('div');
  list.className = 'sg-palette-pop__list';
  list.id = `${id}-list`;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-labelledby', title.id);

  const cvd = cvdStatesChoice(storage);
  const items: { id: PaletteId; el: HTMLElement }[] = [];
  for (const group of PALETTE_GROUPS) {
    const section = document.createElement('div');
    section.className = 'sg-palette-pop__group';
    section.setAttribute('role', 'group');
    const heading = document.createElement('p');
    heading.className = 'sg-palette-pop__group-title';
    heading.id = `${id}-${group}`;
    heading.textContent = paletteText(`settings.palette.group.${group}`, locale);
    section.setAttribute('aria-labelledby', heading.id);
    section.append(heading);
    for (const pid of PALETTE_IDS.filter((p) => PALETTES[p].group === group)) {
      const el = document.createElement('div');
      el.className = 'sg-palette-pop__option';
      el.id = `${id}-${pid}`;
      el.setAttribute('role', 'option');
      el.tabIndex = -1;
      el.dataset.paletteChoice = pid;
      el.setAttribute('data-testid', `palette-choice-${pid}`);
      const sample = createPaletteSample();
      paintPaletteSample(sample, pid, cvd);
      const name = document.createElement('span');
      name.textContent = paletteName(pid, locale);
      const check = document.createElement('span');
      check.className = 'sg-palette-pop__check';
      check.setAttribute('aria-hidden', 'true');
      check.textContent = '✓';
      el.append(sample, name, check);
      section.append(el);
      items.push({ id: pid, el });
    }
    list.append(section);
  }
  root.append(title, list);
  document.body.append(root);

  const sync = (): void => {
    const currentId = effectivePalette(storage);
    for (const item of items) {
      const on = item.id === currentId;
      item.el.setAttribute('aria-selected', String(on));
      if (on) item.el.tabIndex = 0;
    }
  };
  sync();

  const place = (): void => {
    const r = btn.getBoundingClientRect();
    const width = root.offsetWidth;
    const vw = document.documentElement.clientWidth;
    const left = Math.min(Math.max(12, r.right - width), Math.max(12, vw - width - 12));
    root.style.left = `${left + window.scrollX}px`;
    root.style.top = `${r.bottom + 8 + window.scrollY}px`;
    const room = window.innerHeight - r.bottom - 8 - 12;
    list.style.maxHeight = `${Math.max(160, Math.min(520, room - 40))}px`;
  };
  place();

  const focusItem = (index: number): void => {
    const n = items.length;
    const item = items[((index % n) + n) % n]!;
    for (const other of items) other.el.tabIndex = -1;
    item.el.tabIndex = 0;
    item.el.focus();
    item.el.scrollIntoView?.({ block: 'nearest' });
    previewPalette(item.id, storage);
  };
  const focusedIndex = (): number => items.findIndex((i) => i.el === document.activeElement);

  let closed = false;
  const close = (restoreFocus = true): void => {
    if (closed) return;
    closed = true;
    previewPalette(null, storage);
    root.remove();
    open.delete(btn);
    btn.setAttribute('aria-expanded', 'false');
    btn.removeAttribute('aria-controls');
    document.removeEventListener('pointerdown', onOutside, true);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('scroll', onScroll, true);
    window.removeEventListener(PALETTE_CHANGE_EVENT, sync);
    if (restoreFocus) btn.focus();
  };

  const choose = (pid: PaletteId): void => {
    setPalette(pid, storage);
    close(true);
  };

  list.addEventListener('click', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('[data-palette-choice]');
    if (el) choose(el.dataset.paletteChoice as PaletteId);
  });
  root.addEventListener('keydown', (e) => {
    const at = focusedIndex();
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        focusItem(at + 1);
        break;
      case 'ArrowUp':
      case 'ArrowLeft':
        focusItem(at < 0 ? items.length - 1 : at - 1);
        break;
      case 'Home':
        focusItem(0);
        break;
      case 'End':
        focusItem(items.length - 1);
        break;
      case 'Enter':
      case ' ':
        if (at >= 0) choose(items[at]!.id);
        break;
      case 'Escape':
        close(true);
        break;
      case 'Tab':
        close(true);
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
  });
  /* mouse por cima mostra a prévia; sair da lista volta ao que está salvo */
  list.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const el = (e.target as Element).closest<HTMLElement>('[data-palette-choice]');
    if (el) previewPalette(el.dataset.paletteChoice as PaletteId, storage);
  });
  list.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') previewPalette(null, storage);
  });

  const onOutside = (e: Event): void => {
    const target = e.target as Node;
    if (root.contains(target) || btn.contains(target)) return;
    close(false);
  };
  const onResize = (): void => place();
  const onScroll = (e: Event): void => {
    if (e.target instanceof Node && root.contains(e.target)) return;
    place();
  };
  document.addEventListener('pointerdown', onOutside, true);
  window.addEventListener('resize', onResize);
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener(PALETTE_CHANGE_EVENT, sync);

  btn.setAttribute('aria-expanded', 'true');
  btn.setAttribute('aria-controls', list.id);
  const popover: PalettePopover = { root, close };
  open.set(btn, popover);

  const selected = items.find((i) => i.el.getAttribute('aria-selected') === 'true') ?? items[0]!;
  selected.el.tabIndex = 0;
  selected.el.focus({ preventScroll: true });
  selected.el.scrollIntoView?.({ block: 'nearest' });
  return popover;
}

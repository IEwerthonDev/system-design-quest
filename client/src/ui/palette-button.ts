/**
 * Botão da paleta no topo (landing, Quadro de missões e Ultimato; AD-148). Fica no bundle da landing, então
 * é só o botão: o seletor (`palette-popover.ts`, com as 18 paletas) vem sob demanda no primeiro uso.
 * O estilo do botão mora em `theme/global.css` (`.sg-palette-btn`), para a landing pré-renderizada já pintar certo.
 */

export interface PaletteButtonOptions {
  /** Idioma da tela na hora de abrir ('pt-BR' | 'en'). */
  locale: () => string;
  storage?: Storage;
}

type PopoverModule = typeof import('./palette-popover');

let popoverModule: Promise<PopoverModule> | null = null;
const loadPopover = (): Promise<PopoverModule> => (popoverModule ??= import('./palette-popover'));

/** Mesmo HTML no pré-render da landing e no DOM do jogo. `attrs` leva o rótulo (aria-label/title). */
export function paletteButtonMarkup(attrs: string, testId = 'palette-open'): string {
  return `<button type="button" class="sg-palette-btn" data-palette-open aria-haspopup="listbox" aria-expanded="false" data-testid="${testId}" ${attrs}><span class="sg-palette-btn__dot" aria-hidden="true"></span></button>`;
}

export function createPaletteButton(label: string, testId?: string): HTMLButtonElement {
  const tpl = document.createElement('template');
  tpl.innerHTML = paletteButtonMarkup('', testId);
  const btn = tpl.content.firstElementChild as HTMLButtonElement;
  setPaletteButtonLabel(btn, label);
  return btn;
}

export function setPaletteButtonLabel(btn: HTMLElement, label: string): void {
  btn.setAttribute('aria-label', label);
  btn.title = label;
}

/** Liga o botão ao seletor. Devolve a função que desliga. */
export function bindPaletteButton(btn: HTMLButtonElement, options: PaletteButtonOptions): () => void {
  const onClick = (): void => {
    void loadPopover().then((m) => m.togglePalettePopover(btn, options));
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    void loadPopover().then((m) => m.openPalettePopover(btn, options));
  };
  /* intenção (mouse em cima ou foco): baixa o seletor antes do clique */
  const prefetch = (): void => {
    void loadPopover();
  };
  btn.addEventListener('click', onClick);
  btn.addEventListener('keydown', onKey);
  btn.addEventListener('pointerenter', prefetch, { once: true });
  btn.addEventListener('focus', prefetch, { once: true });
  return () => {
    btn.removeEventListener('click', onClick);
    btn.removeEventListener('keydown', onKey);
    btn.removeEventListener('pointerenter', prefetch);
    btn.removeEventListener('focus', prefetch);
  };
}

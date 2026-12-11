import {
  CANVAS_NOTE_MAX_CHARS,
  NOTE_CARD,
  cleanNoteText,
  layoutCanvasNotes,
  notePlainText,
  type CanvasNote,
  type CanvasNoteAnchor,
} from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import type { Box, Point } from './layout';
import { NOTE_PROSE_CSS, renderNoteMarkdown } from './note-markdown';
import { NOTE_DOT_PX, minCardGap, noteMarkerMode, type NoteMarkerMode } from './note-marker-mode';

/** Tamanho do marcador numerado na tela (alvo de toque ≥ 44 px com folga de arredondamento), igual em qualquer zoom. */
export const NOTE_MARKER_PX = 46;

/** Inclinação do post-it (AD-136): −3° a +3°, sempre a mesma para o mesmo id (sem sorteio a cada desenho). */
export function postitTilt(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return (h % 7) - 3;
}

/**
 * Papel de post-it do grimório (AD-136): pergaminho amarelo apagado que combina com o fundo escuro, canto
 * dobrado, sombra discreta. Usado no marcador do link, no número do cartão da nota e no leitor do tour.
 */
export const POSTIT_CSS = `
    .sdq-postit {
      --sdq-postit-fold: 9px;
      position: relative; box-sizing: border-box; display: grid; place-items: center;
      background: linear-gradient(160deg, #d8c88e 0%, #c9b679 100%); color: #2a2116;
      clip-path: polygon(0 0, 100% 0, 100% calc(100% - var(--sdq-postit-fold)), calc(100% - var(--sdq-postit-fold)) 100%, 0 100%);
      border-radius: 1px; font: 700 13px/1 var(--g-font-mono, monospace);
      transform: rotate(var(--sdq-postit-tilt, 0deg));
    }
    .sdq-postit::after {
      content: ''; position: absolute; right: 0; bottom: 0; width: var(--sdq-postit-fold); height: var(--sdq-postit-fold);
      background: linear-gradient(to top left, transparent 50%, #9e8b52 50%);
    }
`;

export interface NotesLayerOptions {
  world: HTMLElement;
  /** Caixas das peças no mundo do canvas (já na orientação da tela). */
  nodeBoxes(): Map<string, Box>;
  /** Ponto médio de cada conexão no mundo do canvas. */
  edgeMids(): Map<string, Point>;
  toView(p: Point): Point;
  toModel(p: Point): Point;
  getScale(): number;
  /** Travado (página só-leitura): marcadores numerados em vez de cartões. */
  isLocked(): boolean;
  onChange(notes: CanvasNote[], options: { recordHistory: boolean }): void;
  onSelect(id: string | null): void;
  onMarker(id: string): void;
  /** Leva a câmera até a caixa (mundo do canvas) se ela estiver fora da área visível; antes de focar a edição. */
  reveal?(box: Box): void;
}

export interface NotesLayer {
  setNotes(notes: readonly CanvasNote[]): void;
  getNotes(): CanvasNote[];
  /** Cria uma nota vazia e abre a edição; null quando já há o máximo. */
  add(anchor: CanvasNoteAnchor): string | null;
  remove(id: string): void;
  edit(id: string): void;
  select(id: string | null): void;
  getSelected(): string | null;
  /** Post-it numerado ou ponto (AD-137), pelo vão entre os cartões na tela. */
  getMarkerMode(): NoteMarkerMode;
  /** Marcador em destaque (nota aberta no leitor/tour). */
  setActive(id: string | null): void;
  /** Reposiciona (peça movida, orientação, zoom) e redesenha se o modo mudou. */
  layout(): void;
  /** Caixas das notas no mundo do canvas (o Enquadrar inclui as notas). */
  boxes(): Box[];
  /** Ponto (mundo do canvas) que a câmera centraliza para a nota. */
  focusPoint(id: string): Point | null;
  isEditing(): boolean;
  /** Solta sem x/y: fica na coluna automática (o tour enquadra o desenho todo para ela). */
  isAutoPlaced(id: string): boolean;
  destroy(): void;
}

const STYLE_ID = 'sdq-notes-layer-styles';

function injectStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `${POSTIT_CSS}
    .sdq-note {
      position: absolute; z-index: 3; box-sizing: border-box; width: ${NOTE_CARD.w}px;
      display: flex; flex-direction: column; gap: 6px; padding: 8px 10px 10px;
      background: var(--g-crypt, #120e18); color: var(--g-ash, #b7aec2);
      border: 1px solid var(--g-line-gold, #6e5a33); border-left: 3px solid var(--g-parchment, #ede8f1);
      border-radius: var(--g-r-panel, 4px); box-shadow: 0 6px 18px rgba(0, 0, 0, .45);
      font: 500 14px/1.4 var(--g-font-body, system-ui); cursor: grab; touch-action: none; user-select: none;
    }
    .sdq-note:focus-visible, .sdq-note--selected { outline: 2px solid var(--g-arcane, #c493ea); outline-offset: 2px; }
    .sdq-note--dragging { cursor: grabbing; opacity: .92; }
    .sdq-note__bar { display: flex; align-items: center; gap: 6px; min-height: 28px; }
    .sdq-note__num {
      --sdq-postit-fold: 6px; min-width: 24px; height: 24px; padding: 0 5px 2px 4px; display: inline-grid;
      font-size: 12px;
    }
    .sdq-note__kind { flex: 1; min-width: 0; color: var(--g-dust, #998fa6); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sdq-note__icon {
      min-width: 32px; min-height: 28px; padding: 0 6px; border: 1px solid var(--g-line-iron, #3a3046); border-radius: var(--g-r-ctl, 2px);
      background: transparent; color: var(--g-ash, #b7aec2); font: 600 14px/1 var(--g-font-body, system-ui); cursor: pointer;
    }
    .sdq-note__icon:hover { color: var(--g-bone, #ede8f1); border-color: var(--g-line-rune, #5a4a6e); }
    .sdq-note__body { color: var(--g-bone, #ede8f1); user-select: text; cursor: auto; }
    .sdq-note__body--collapsed { max-height: 96px; overflow: hidden; }
    .sdq-note__more { align-self: flex-start; border: 0; background: none; color: var(--g-arcane, #c493ea); padding: 2px 0; font: 600 13px/1.3 var(--g-font-body, system-ui); cursor: pointer; text-decoration: underline; }
    .sdq-note__editor { width: 100%; min-height: 120px; box-sizing: border-box; resize: vertical; padding: 6px 8px;
      background: var(--g-abyss, #0a0810); color: var(--g-bone, #ede8f1); border: 1px solid var(--g-line-rune, #5a4a6e);
      border-radius: var(--g-r-ctl, 2px); font: 500 14px/1.4 var(--g-font-body, system-ui); user-select: text; cursor: text; }
    .sdq-note__editor:focus { outline: 2px solid var(--g-arcane, #c493ea); outline-offset: 1px; }
    .sdq-note__actions { display: flex; align-items: center; gap: 6px; }
    .sdq-note__actions .sdq-btn { min-height: 32px; padding: 0 10px; }
    .sdq-note__count { margin-left: auto; color: var(--g-dust, #998fa6); font: 500 12px/1 var(--g-font-mono, monospace); }
    .sdq-note-marker {
      position: absolute; z-index: 4; width: ${NOTE_MARKER_PX}px; height: ${NOTE_MARKER_PX}px; margin: 0; padding: 0;
      transform: translate(-50%, -50%) scale(var(--sdq-note-inv, 1)); transform-origin: 50% 50%;
      display: grid; place-items: center; border: 0; background: transparent; cursor: pointer; touch-action: manipulation;
    }
    /* post-it (AD-136): o botão é o alvo de 46 px e leva a sombra (o papel recortado não leva box-shadow) */
    .sdq-note-marker { filter: drop-shadow(0 2px 3px rgba(0, 0, 0, .55)); border-radius: 4px; }
    .sdq-note-marker .sdq-postit {
      width: 34px; height: 34px; place-items: start; padding: 5px 0 0 6px; font-size: 12px;
      transition: transform .15s ease-out, opacity .18s ease-out;
    }
    .sdq-note-marker:hover .sdq-postit { transform: rotate(0deg) translateY(-1px); }
    /* ponto (AD-137): o vão entre os cartões não comporta o post-it. O botão continua com 46 px, mas fica abaixo dos
       cartões: onde ele encosta num cartão o toque é do cartão, no vão em volta é da nota */
    .sdq-note-dot {
      position: absolute; left: 50%; top: 50%; width: ${NOTE_DOT_PX}px; height: ${NOTE_DOT_PX}px; margin: -${NOTE_DOT_PX / 2}px 0 0 -${NOTE_DOT_PX / 2}px;
      border-radius: 50%; background: linear-gradient(160deg, #d8c88e 0%, #c9b679 100%); box-shadow: 0 0 0 1.5px rgba(10, 8, 16, .85);
      opacity: 0; transform: scale(.3); transition: opacity .18s ease-out, transform .18s ease-out; pointer-events: none;
    }
    .sdq-note-marker .sdq-postit { opacity: 1; }
    .sdq-note-marker--dot { z-index: 1; filter: none; }
    .sdq-note-marker--dot:focus-visible { z-index: 5; }
    .sdq-note-marker--dot .sdq-postit { opacity: 0; transform: rotate(var(--sdq-postit-tilt, 0deg)) scale(.3); pointer-events: none; }
    .sdq-note-marker--dot .sdq-note-dot { opacity: 1; transform: scale(1); }
    .sdq-note-marker--dot:hover .sdq-note-dot { transform: scale(1.25); }
    .sdq-note-marker--dot.sdq-note-marker--active .sdq-note-dot { transform: scale(1.35); box-shadow: 0 0 0 2px var(--g-arcane, #c493ea); }
    .sdq-note-marker:focus-visible { outline: 2px solid var(--g-arcane, #c493ea); outline-offset: -1px; }
    .sdq-note-marker--active { filter: drop-shadow(0 0 3px var(--g-arcane, #c493ea)) drop-shadow(0 2px 3px rgba(0, 0, 0, .55)); }
    .sdq-note-marker--active .sdq-postit { background: linear-gradient(160deg, #efe0a4 0%, #dcc985 100%); }
    @media (prefers-reduced-motion: reduce) {
      .sdq-note-marker .sdq-postit { transition: none; }
      .sdq-note-dot { transition: none; }
      .sdq-note-marker:hover .sdq-postit { transform: rotate(var(--sdq-postit-tilt, 0deg)); }
    }
    ${NOTE_PROSE_CSS}
  `;
  document.head.append(style);
}

function cloneNote(note: CanvasNote): CanvasNote {
  return { ...note, anchor: { ...note.anchor } };
}

let noteCounter = 0;
function newNoteId(): string {
  noteCounter += 1;
  return `note-${noteCounter}-${Date.now().toString(36)}`;
}

const round = (n: number): number => Math.round(n * 10) / 10;

/**
 * Camada das notas do canvas (AD-126), dentro do mundo (acompanha pan e zoom). Editável: cartões que se
 * arrastam, editam (duplo clique / Enter) e apagam. Travada: marcadores de post-it numerados (AD-136) que abrem o leitor.
 */
export function createNotesLayer(options: NotesLayerOptions): NotesLayer {
  injectStyles();
  const { world } = options;
  let notes: CanvasNote[] = [];
  const els = new Map<string, HTMLElement>();
  const positions = new Map<string, Point>();
  const expanded = new Set<string>();
  /** Notas recém-criadas que ainda não foram salvas (cancelar as apaga sem passar pelo desfazer). */
  const fresh = new Set<string>();
  let selected: string | null = null;
  let active: string | null = null;
  let editing: string | null = null;
  let renderedLocked: boolean | null = null;
  let markerMode: NoteMarkerMode | null = null;
  let drag: { id: string; pointerId: number; x: number; y: number; origin: Point; moved: boolean; el: HTMLElement } | null = null;

  const emit = (recordHistory: boolean): void => options.onChange(notes.map(cloneNote), { recordHistory });

  const kindLabel = (note: CanvasNote): string =>
    t(note.anchor.kind === 'node' ? 'notes.kind.node' : note.anchor.kind === 'edge' ? 'notes.kind.edge' : 'notes.kind.free');

  /**
   * Marcadores têm tamanho fixo na tela (44 px em qualquer zoom), então as distâncias entre eles também são
   * medidas em pixels da tela e divididas pelo zoom: com o desenho pequeno eles não se sobrepõem.
   */
  const markerPositions = (): Map<string, Point> => {
    const boxes = options.nodeBoxes();
    const mids = options.edgeMids();
    const cards = layoutCanvasNotes(notes, boxes, mids, options.toView);
    const all = [...boxes.values()];
    const minX = all.length ? Math.min(...all.map((b) => b.x)) : 0;
    const minY = all.length ? Math.min(...all.map((b) => b.y)) : 0;
    const scale = options.getScale() || 1;
    const px = (v: number): number => v / scale;
    const step = px(NOTE_MARKER_PX + 6);
    const half = px(NOTE_MARKER_PX / 2);
    const horizontal = options.toView({ x: 1, y: 0 }).x === 1;
    const count = new Map<string, number>();
    const nth = (key: string): number => {
      const k = count.get(key) ?? 0;
      count.set(key, k + 1);
      return k;
    };
    const out = new Map<string, Point>();
    if (markerMode === 'dot') {
      /* ponto: canto de cima à direita do cartão (por fora, sem cobrir o nome), no meio da conexão, ou onde a nota está */
      const corner = px(NOTE_DOT_PX / 2 + 3);
      const dotStep = px(NOTE_DOT_PX + 5);
      for (const note of notes) {
        const a = note.anchor;
        const card = cards.get(note.id)!;
        if (a.kind === 'node' && boxes.has(a.id)) {
          const b = boxes.get(a.id)!;
          out.set(note.id, { x: b.x + b.w + corner + nth(`n:${a.id}`) * dotStep, y: b.y - corner });
        } else if (a.kind === 'edge' && mids.has(a.id)) {
          const m = mids.get(a.id)!;
          const k = nth(`e:${a.id}`) * dotStep;
          out.set(note.id, horizontal ? { x: m.x + k, y: m.y } : { x: m.x, y: m.y + k });
        } else if (card.auto) {
          out.set(note.id, { x: minX - px(NOTE_DOT_PX + 8), y: minY + px(NOTE_DOT_PX / 2) + nth('auto') * dotStep });
        } else {
          out.set(note.id, { x: card.x, y: card.y });
        }
      }
      return out;
    }
    for (const note of notes) {
      const a = note.anchor;
      const card = cards.get(note.id)!;
      /* peça: canto de cima à esquerda, por fora do cartão; conexão: ao lado da linha (embaixo no fluxo
         horizontal, à direita no vertical); soltas sem posição: coluna à esquerda do desenho */
      if (a.kind === 'node' && boxes.has(a.id) && (a.dx === undefined || a.dy === undefined)) {
        const b = boxes.get(a.id)!;
        out.set(note.id, { x: b.x + half + nth(`n:${a.id}`) * step, y: b.y - half - px(4) });
      } else if (a.kind === 'edge' && mids.has(a.id)) {
        const m = mids.get(a.id)!;
        const k = nth(`e:${a.id}`);
        const off = half + px(6);
        out.set(note.id, horizontal ? { x: m.x + k * step, y: m.y + off } : { x: m.x + off, y: m.y + k * step });
      } else if (card.auto) {
        out.set(note.id, { x: minX - half - px(12), y: minY + half + nth('auto') * step });
      } else {
        out.set(note.id, { x: card.x + half, y: card.y + half });
      }
    }
    return out;
  };

  /** Nota solta sem posição própria (coluna automática): o tour mostra o desenho inteiro para ela. */
  const isAuto = (id: string): boolean => {
    const a = notes.find((n) => n.id === id)?.anchor;
    return a?.kind === 'free' && (a.x === undefined || a.y === undefined);
  };

  const layout = (): void => {
    const locked = options.isLocked();
    if (renderedLocked !== locked) {
      rebuild();
      return;
    }
    positions.clear();
    if (locked) {
      const next = noteMarkerMode(minCardGap(options.nodeBoxes().values()) * (options.getScale() || 1), markerMode);
      if (next !== markerMode) {
        markerMode = next;
        for (const el of els.values()) el.classList.toggle('sdq-note-marker--dot', next === 'dot');
      }
      for (const [id, p] of markerPositions()) positions.set(id, p);
    } else {
      for (const [id, p] of layoutCanvasNotes(notes, options.nodeBoxes(), options.edgeMids(), options.toView)) positions.set(id, { x: p.x, y: p.y });
    }
    for (const [id, el] of els) {
      const p = positions.get(id);
      if (!p) continue;
      el.style.left = `${round(p.x)}px`;
      el.style.top = `${round(p.y)}px`;
    }
  };

  const checkOverflow = (id: string, body: HTMLElement, more: HTMLButtonElement): void => {
    const run = (): void => {
      const over = body.scrollHeight > body.clientHeight + 2;
      more.hidden = !over && !expanded.has(id);
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else run();
  };

  /**
   * Pontos vizinhos dividem a área de toque de 44 px: o toque vai para o ponto mais perto dele, não para o botão
   * que por acaso ficou por cima (teclado e leitor de tela continuam com o próprio botão).
   */
  const nearestDot = (x: number, y: number): string | null => {
    let best: { id: string; d: number } | null = null;
    for (const [id, el] of els) {
      const r = (el.querySelector('.sdq-note-dot') ?? el).getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const d = Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y);
      if (!best || d < best.d) best = { id, d };
    }
    return best?.id ?? null;
  };

  const buildMarker = (note: CanvasNote, index: number): HTMLElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sdq-note-marker';
    b.dataset.noteId = note.id;
    b.setAttribute('data-testid', 'note-marker');
    b.setAttribute('aria-label', tReplace('notes.markerLabel', { n: index + 1, text: notePlainText(note.text).slice(0, 80) }));
    if (markerMode === 'dot') b.classList.add('sdq-note-marker--dot');
    if (note.id === active) {
      b.classList.add('sdq-note-marker--active');
      b.setAttribute('aria-current', 'true');
    }
    const paper = document.createElement('span');
    paper.className = 'sdq-postit';
    paper.style.setProperty('--sdq-postit-tilt', `${postitTilt(note.id)}deg`);
    paper.textContent = String(index + 1);
    const dot = document.createElement('span');
    dot.className = 'sdq-note-dot';
    dot.setAttribute('aria-hidden', 'true');
    b.append(paper, dot);
    b.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      options.onMarker(markerMode === 'dot' && ev.detail > 0 ? nearestDot(ev.clientX, ev.clientY) ?? note.id : note.id);
    });
    return b;
  };

  const buildEditor = (note: CanvasNote, el: HTMLElement): void => {
    const area = document.createElement('textarea');
    area.className = 'sdq-note__editor';
    area.setAttribute('data-testid', 'canvas-note-editor');
    area.maxLength = CANVAS_NOTE_MAX_CHARS;
    area.value = note.text;
    area.setAttribute('aria-label', t('notes.editorLabel'));
    area.placeholder = t('notes.placeholder');
    const actions = document.createElement('div');
    actions.className = 'sdq-note__actions';
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'sdq-btn sdq-btn--primary';
    save.setAttribute('data-testid', 'canvas-note-save');
    save.textContent = t('notes.save');
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'sdq-btn sdq-btn--ghost';
    cancel.setAttribute('data-testid', 'canvas-note-cancel');
    cancel.textContent = t('notes.cancel');
    const count = document.createElement('span');
    count.className = 'sdq-note__count';
    const syncCount = (): void => {
      count.textContent = `${area.value.length}/${CANVAS_NOTE_MAX_CHARS}`;
    };
    syncCount();
    actions.append(save, cancel, count);
    let done = false;
    const finish = (keep: boolean): void => {
      if (done) return;
      done = true;
      if (keep) commitText(note.id, area.value);
      else cancelEdit(note.id);
    };
    for (const btn of [save, cancel]) btn.addEventListener('pointerdown', (ev) => ev.preventDefault());
    save.addEventListener('click', () => finish(true));
    cancel.addEventListener('click', () => finish(false));
    area.addEventListener('input', syncCount);
    area.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Escape') {
        ev.preventDefault();
        finish(false);
      } else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
        ev.preventDefault();
        finish(true);
      }
    });
    area.addEventListener('blur', () => {
      if (!done && el.isConnected) finish(true);
    });
    el.append(area, actions);
  };

  const buildCard = (note: CanvasNote, index: number): HTMLElement => {
    const el = document.createElement('div');
    el.className = 'sdq-note';
    el.dataset.noteId = note.id;
    el.dataset.anchor = note.anchor.kind;
    el.setAttribute('data-testid', 'canvas-note');
    el.setAttribute('role', 'note');
    el.tabIndex = 0;
    el.setAttribute('aria-label', tReplace('notes.cardLabel', { n: index + 1 }));
    if (note.id === selected) el.classList.add('sdq-note--selected');
    const bar = document.createElement('div');
    bar.className = 'sdq-note__bar';
    const num = document.createElement('span');
    num.className = 'sdq-note__num sdq-postit';
    num.style.setProperty('--sdq-postit-tilt', `${postitTilt(note.id)}deg`);
    num.textContent = String(index + 1);
    const kind = document.createElement('span');
    kind.className = 'sdq-note__kind';
    kind.textContent = kindLabel(note);
    bar.append(num, kind);
    if (editing !== note.id) {
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'sdq-note__icon';
      editBtn.setAttribute('data-testid', 'canvas-note-edit');
      editBtn.setAttribute('aria-label', t('notes.edit'));
      editBtn.title = t('notes.edit');
      editBtn.textContent = '✎';
      editBtn.addEventListener('click', () => startEdit(note.id));
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'sdq-note__icon';
      del.setAttribute('data-testid', 'canvas-note-delete');
      del.setAttribute('aria-label', t('notes.delete'));
      del.title = t('notes.delete');
      del.textContent = '×';
      del.addEventListener('click', () => remove(note.id));
      bar.append(editBtn, del);
    }
    el.append(bar);
    if (editing === note.id) {
      buildEditor(note, el);
    } else {
      const body = document.createElement('div');
      body.className = 'sdq-note__body sdq-note-prose';
      body.setAttribute('data-testid', 'canvas-note-body');
      body.classList.toggle('sdq-note__body--collapsed', !expanded.has(note.id));
      body.append(renderNoteMarkdown(note.text));
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'sdq-note__more';
      more.setAttribute('data-testid', 'canvas-note-more');
      more.textContent = t(expanded.has(note.id) ? 'notes.less' : 'notes.more');
      more.hidden = true;
      more.addEventListener('click', () => {
        if (expanded.has(note.id)) expanded.delete(note.id);
        else expanded.add(note.id);
        rebuild();
      });
      el.append(body, more);
      checkOverflow(note.id, body, more);
    }
    el.addEventListener('pointerdown', (ev) => {
      const target = ev.target as HTMLElement;
      ev.stopPropagation();
      if (target.closest('button, a, textarea') || ev.button > 0) return;
      select(note.id);
      const origin = positions.get(note.id) ?? { x: 0, y: 0 };
      drag = { id: note.id, pointerId: ev.pointerId, x: ev.clientX, y: ev.clientY, origin, moved: false, el };
    });
    el.addEventListener('dblclick', (ev) => {
      if ((ev.target as HTMLElement).closest('button, a, textarea')) return;
      startEdit(note.id);
    });
    el.addEventListener('keydown', (ev) => {
      if (ev.target !== el) return;
      if (ev.key === 'Enter') {
        ev.preventDefault();
        ev.stopPropagation();
        startEdit(note.id);
      } else if (ev.key === 'Delete' || ev.key === 'Backspace') {
        ev.preventDefault();
        ev.stopPropagation();
        remove(note.id);
      } else if (ev.key === 'Escape') {
        ev.stopPropagation();
        select(null);
        el.blur();
      }
    });
    return el;
  };

  function rebuild(): void {
    for (const el of els.values()) el.remove();
    els.clear();
    renderedLocked = options.isLocked();
    notes.forEach((note, i) => {
      const el = renderedLocked ? buildMarker(note, i) : buildCard(note, i);
      world.append(el);
      els.set(note.id, el);
    });
    layout();
  }

  const anchorFromPosition = (note: CanvasNote, p: Point): CanvasNoteAnchor => {
    if (note.anchor.kind === 'node') {
      const box = options.nodeBoxes().get(note.anchor.id);
      if (box) {
        const d = options.toModel({ x: p.x - box.x, y: p.y - box.y });
        return { kind: 'node', id: note.anchor.id, dx: round(d.x), dy: round(d.y) };
      }
    }
    const m = options.toModel(p);
    return { kind: 'free', x: round(m.x), y: round(m.y) };
  };

  const onMove = (ev: PointerEvent): void => {
    if (!drag || ev.pointerId !== drag.pointerId) return;
    const scale = options.getScale() || 1;
    const dx = (ev.clientX - drag.x) / scale;
    const dy = (ev.clientY - drag.y) / scale;
    if (!drag.moved && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < 4) return;
    drag.moved = true;
    drag.el.classList.add('sdq-note--dragging');
    const id = drag.id;
    const note = notes.find((n) => n.id === id);
    if (!note) return;
    const anchor = anchorFromPosition(note, { x: drag.origin.x + dx, y: drag.origin.y + dy });
    const kindChanged = anchor.kind !== note.anchor.kind;
    notes = notes.map((n) => (n.id === id ? { ...n, anchor } : n));
    if (kindChanged) {
      const kind = drag.el.querySelector('.sdq-note__kind');
      if (kind) kind.textContent = kindLabel({ ...note, anchor });
      drag.el.dataset.anchor = anchor.kind;
    }
    layout();
    emit(false);
  };
  const onUp = (ev: PointerEvent): void => {
    if (!drag || ev.pointerId !== drag.pointerId) return;
    const moved = drag.moved;
    drag.el.classList.remove('sdq-note--dragging');
    drag = null;
    if (moved) emit(true);
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);

  const focusEditor = (id: string): void => {
    const area = els.get(id)?.querySelector<HTMLTextAreaElement>('textarea');
    if (!area) return;
    area.focus({ preventScroll: true });
    area.setSelectionRange(area.value.length, area.value.length);
  };

  /** A edição nunca abre fora da tela: a câmera vai até a nota antes do foco (o foco usa preventScroll). */
  const revealAndFocus = (id: string): void => {
    const p = positions.get(id);
    const el = els.get(id);
    if (p && el) options.reveal?.({ x: p.x, y: p.y, w: el.offsetWidth || NOTE_CARD.w, h: el.offsetHeight || NOTE_CARD.h });
    focusEditor(id);
  };

  function startEdit(id: string): void {
    if (options.isLocked() || !notes.some((n) => n.id === id)) return;
    editing = id;
    selected = id;
    rebuild();
    revealAndFocus(id);
  }

  function commitText(id: string, raw: string): void {
    editing = null;
    const text = cleanNoteText(raw).slice(0, CANVAS_NOTE_MAX_CHARS);
    const wasFresh = fresh.delete(id);
    if (text.trim() === '') {
      notes = notes.filter((n) => n.id !== id);
      if (selected === id) selected = null;
      rebuild();
      emit(!wasFresh);
      return;
    }
    const before = notes.find((n) => n.id === id)?.text;
    notes = notes.map((n) => (n.id === id ? { ...n, text } : n));
    rebuild();
    els.get(id)?.focus({ preventScroll: true });
    emit(wasFresh || before !== text);
  }

  function cancelEdit(id: string): void {
    editing = null;
    if (fresh.delete(id)) {
      notes = notes.filter((n) => n.id !== id);
      if (selected === id) selected = null;
      rebuild();
      emit(false);
      return;
    }
    rebuild();
    els.get(id)?.focus({ preventScroll: true });
  }

  function select(id: string | null): void {
    if (selected === id) return;
    selected = id;
    for (const [nid, el] of els) el.classList.toggle('sdq-note--selected', nid === id);
    options.onSelect(id);
  }

  function remove(id: string): void {
    if (options.isLocked() || !notes.some((n) => n.id === id)) return;
    const wasFresh = fresh.delete(id);
    notes = notes.filter((n) => n.id !== id);
    if (editing === id) editing = null;
    if (selected === id) {
      selected = null;
      options.onSelect(null);
    }
    rebuild();
    emit(!wasFresh);
  }

  return {
    setNotes(next) {
      notes = next.map(cloneNote);
      fresh.clear();
      editing = null;
      if (selected && !notes.some((n) => n.id === selected)) selected = null;
      if (active && !notes.some((n) => n.id === active)) active = null;
      rebuild();
    },
    getNotes: () => notes.map(cloneNote),
    getMarkerMode: () => markerMode ?? 'postit',
    add(anchor) {
      if (options.isLocked() || notes.length >= 40) return null;
      const id = newNoteId();
      notes = [...notes, { id, anchor, text: '' }];
      fresh.add(id);
      editing = id;
      selected = id;
      options.onSelect(id);
      rebuild();
      revealAndFocus(id);
      emit(false);
      return id;
    },
    remove,
    edit: startEdit,
    select,
    getSelected: () => selected,
    setActive(id) {
      active = id;
      for (const [nid, el] of els) {
        el.classList.toggle('sdq-note-marker--active', nid === id);
        if (nid === id) el.setAttribute('aria-current', 'true');
        else el.removeAttribute('aria-current');
      }
    },
    layout,
    boxes() {
      const out: Box[] = [];
      const locked = options.isLocked();
      const scale = options.getScale() || 1;
      for (const [id, el] of els) {
        const p = positions.get(id);
        if (!p) continue;
        if (locked) {
          const size = (markerMode === 'dot' ? NOTE_DOT_PX + 4 : NOTE_MARKER_PX) / scale;
          out.push({ x: p.x - size / 2, y: p.y - size / 2, w: size, h: size });
        } else out.push({ x: p.x, y: p.y, w: el.offsetWidth || NOTE_CARD.w, h: el.offsetHeight || NOTE_CARD.h });
      }
      return out;
    },
    focusPoint(id) {
      const p = positions.get(id);
      const el = els.get(id);
      if (!p || !el) return null;
      if (options.isLocked()) return { x: p.x, y: p.y };
      return { x: p.x + (el.offsetWidth || NOTE_CARD.w) / 2, y: p.y + (el.offsetHeight || NOTE_CARD.h) / 2 };
    },
    isEditing: () => editing !== null,
    isAutoPlaced: isAuto,
    destroy() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      for (const el of els.values()) el.remove();
      els.clear();
    },
  };
}

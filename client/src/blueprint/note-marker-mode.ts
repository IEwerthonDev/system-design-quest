import type { Box } from './layout';

/**
 * Marcador da nota que se adapta ao zoom (AD-137). O post-it numerado (AD-136) tem tamanho fixo na tela; quando o
 * vão entre os cartões na tela não comporta o post-it ele vira um ponto que não cobre o nome de nenhuma peça.
 */
export type NoteMarkerMode = 'postit' | 'dot';

/** Vão na tela (px) a partir do qual o post-it volta. */
export const POSTIT_GAP_ENTER = 50;
/** Abaixo deste vão (px) o post-it vira ponto. A diferença para {@link POSTIT_GAP_ENTER} é a histerese. */
export const POSTIT_GAP_EXIT = 42;
/** Diâmetro do ponto na tela. */
export const NOTE_DOT_PX = 11;

/**
 * Menor vão (no mundo do canvas) entre dois cartões: para cada par, a distância no eixo em que eles se separam
 * (o maior dos dois afastamentos). Sem par, `Infinity`.
 */
export function minCardGap(boxes: Iterable<Box>): number {
  const list = [...boxes];
  let best = Infinity;
  for (let i = 0; i < list.length; i++) {
    const a = list[i]!;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j]!;
      const gx = Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w);
      const gy = Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h);
      best = Math.min(best, Math.max(0, gx, gy));
    }
  }
  return best;
}

/**
 * Post-it ou ponto, pelo vão na tela (`menor vão no mundo × zoom`). Com histerese: quem já é post-it só vira ponto
 * abaixo de {@link POSTIT_GAP_EXIT}; quem é ponto só volta a post-it a partir de {@link POSTIT_GAP_ENTER}. Assim um
 * zoom parado perto do limiar não fica trocando de modo.
 */
export function noteMarkerMode(gapPx: number, previous: NoteMarkerMode | null = null): NoteMarkerMode {
  if (previous === 'postit') return gapPx < POSTIT_GAP_EXIT ? 'dot' : 'postit';
  return gapPx >= POSTIT_GAP_ENTER ? 'postit' : 'dot';
}

/** Zoom em que o post-it volta para um desenho cujo menor vão no mundo é `gapWorld`. */
export function postitZoomThreshold(gapWorld: number): number {
  return gapWorld > 0 && Number.isFinite(gapWorld) ? POSTIT_GAP_ENTER / gapWorld : 0;
}

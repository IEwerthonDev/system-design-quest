/**
 * Layout bands of MOBILE.md §1, in one place. Landscape is decided by height, not width:
 * 844×390 is a phone held sideways, not a narrow portrait screen.
 */
export const BP = {
  phoneMaxWidth: 900,
  landscapeMaxHeight: 500,
  tabletMinWidth: 601,
  narrowMaxWidth: 1279,
} as const;

const H = BP.landscapeMaxHeight;
const W = BP.phoneMaxWidth;

export const MQ = {
  /** Phone or tablet held upright: top bar, canvas, simulation strip, tab bar, bottom sheets. */
  portrait: `(max-width: ${W}px) and (min-height: ${H + 1}px), (max-width: ${W}px) and (orientation: portrait)`,
  /** Upright tablet (601–900): sheets centred, canvas visible on the sides. */
  tabletPortrait: `(min-width: ${BP.tabletMinWidth}px) and (max-width: ${W}px) and (min-height: ${H + 1}px)`,
  /** Phone held sideways (and any low window): hands on the sides. */
  landscape: `(orientation: landscape) and (max-height: ${H}px)`,
  /** Either touch layout (portrait or landscape). */
  touch: `(max-width: ${W}px), (orientation: landscape) and (max-height: ${H}px)`,
  /** Desktop and landscape tablet. */
  desktop: `(min-width: ${W + 1}px) and (min-height: ${H + 1}px)`,
  /** Narrow desktop / landscape tablet (901–1279). */
  narrow: `(min-width: ${W + 1}px) and (max-width: ${BP.narrowMaxWidth}px) and (min-height: ${H + 1}px)`,
  /** Narrow desktop with a finger (landscape tablet): 44px targets, no mouse hints. */
  coarseDesktop: `(pointer: coarse) and (min-width: ${W + 1}px) and (min-height: ${H + 1}px)`,
} as const;

export type LayoutBand = 'portrait' | 'landscape' | 'desktop';

export type MatchMedia = (query: string) => { matches: boolean };

const defaultMatch: MatchMedia = (q) =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(q)
    : { matches: false };

/** Same answer as the CSS: by size first (works where matchMedia is missing, e.g. jsdom). */
export function bandFor(width: number, height: number): LayoutBand {
  if (width > height && height <= H) return 'landscape';
  if (width <= W) return 'portrait';
  return 'desktop';
}

export function layoutBand(match: MatchMedia = defaultMatch): LayoutBand {
  if (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerHeight > 0) {
    return bandFor(window.innerWidth, window.innerHeight);
  }
  if (match(MQ.landscape).matches) return 'landscape';
  if (match(MQ.portrait).matches) return 'portrait';
  return 'desktop';
}

export const isTouchLayout = (): boolean => layoutBand() !== 'desktop';
export const isPortraitLayout = (): boolean => layoutBand() === 'portrait';
export const isLandscapeLayout = (): boolean => layoutBand() === 'landscape';

export const LAYOUT_BAND_EVENT = 'sdq:layout-band';

/**
 * Keeps `html[data-layout]` in step with the band and fires LAYOUT_BAND_EVENT when it changes.
 * Listens to `resize` (not `orientationchange`, which misses resized windows and tablets with keyboards).
 */
export function watchLayoutBand(root: HTMLElement = document.documentElement): () => void {
  let band = layoutBand();
  root.dataset.layout = band;
  const onResize = (): void => {
    const next = layoutBand();
    if (next === band) return;
    const prev = band;
    band = next;
    root.dataset.layout = next;
    window.dispatchEvent(new CustomEvent(LAYOUT_BAND_EVENT, { detail: { band: next, prev } }));
  };
  window.addEventListener('resize', onResize);
  return () => window.removeEventListener('resize', onResize);
}

/**
 * iOS does not shrink the layout viewport when the keyboard opens: the gap between the layout and the
 * visual viewport goes into `--kb`, and sheets with a field sit on top of it.
 */
export function watchKeyboardInset(root: HTMLElement = document.documentElement): () => void {
  const vv = typeof window !== 'undefined' ? window.visualViewport : null;
  if (!vv) return () => undefined;
  const update = (): void => {
    const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    root.style.setProperty('--kb', `${kb}px`);
  };
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
  update();
  return () => {
    vv.removeEventListener('resize', update);
    vv.removeEventListener('scroll', update);
  };
}

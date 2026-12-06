import type { RogueAxis } from '@sdq/shared';
import { t } from '../i18n/t';
import { motionChoice } from '../vfx/motion';
import { el, facts, pickedBadge, rarityTag, wireRadioCards, type Interlude } from './rogue-interlude';
import type { RarityKey } from './rogue-glyphs';

/**
 * One component for the two offers between waves (Encruzilhada = curse, Bênção = boon): cards over the canvas,
 * dealt one by one, picked with arrows/Enter/tap, and "taken" with a short animation before the run moves on.
 * The VFX layer (docs/design/VFX.md §2.2) listens to the DOM events below instead of reaching into this code.
 */
export type OfferKind = 'curse' | 'boon';

export const ROGUE_CARD_EVENT = {
  /** A card started to enter (after its stagger). */
  shown: 'rogue:card-shown',
  /** The player moved the pick to a card. */
  selected: 'rogue:card-selected',
  /** The player confirmed: fired before the take animation, with the card's rect so an orb can leave from it. */
  confirmed: 'rogue:card-confirmed',
  /** "Sacar e encerrar" or "Seguir sem bênção": the offer closes without a card. */
  declined: 'rogue:offer-declined',
} as const;

export type RogueCardEventName = (typeof ROGUE_CARD_EVENT)[keyof typeof ROGUE_CARD_EVENT];

export interface RogueCardEventDetail {
  kind: OfferKind;
  /** Curse or boon id; null on `declined`. */
  id: string | null;
  index: number;
  rarity: string | null;
  card: HTMLElement | null;
  rect: DOMRect | null;
  /** Milliseconds until the card is on screen / the take animation ends. */
  delayMs: number;
  reducedMotion: boolean;
}

declare global {
  interface DocumentEventMap {
    'rogue:card-shown': CustomEvent<RogueCardEventDetail>;
    'rogue:card-selected': CustomEvent<RogueCardEventDetail>;
    'rogue:card-confirmed': CustomEvent<RogueCardEventDetail>;
    'rogue:offer-declined': CustomEvent<RogueCardEventDetail>;
  }
}

/** Subscribes to one of the offer events on the document; returns the undo. */
export function onRogueCard(name: RogueCardEventName, handler: (detail: RogueCardEventDetail) => void, target: Document = document): () => void {
  const listener = (ev: Event): void => handler((ev as CustomEvent<RogueCardEventDetail>).detail);
  target.addEventListener(name, listener);
  return () => target.removeEventListener(name, listener);
}

export interface OfferCardSpec {
  kind: OfferKind;
  index: number;
  testId: string;
  id: string;
  rarity: RarityKey;
  sigil: SVGElement;
  name: string;
  /** Text after the rarity tag in the heading line (family, tier, timing). */
  meta: string;
  /** Danger (curse) or duration (boon) line; gets its own test id in the screen. */
  row: HTMLElement;
  hits: RogueAxis;
  effect: string;
  impact: HTMLElement;
  /** One line about why this happens in real systems. */
  real: string;
  facts: [string, string | Node][];
  foot?: HTMLElement;
  /** Ids (inside the card) that describe it to assistive tech. */
  describedBy: string[];
}

export function axisWord(axis: RogueAxis): string {
  return t(`rogueScreen.axis.${axis}`);
}

/** The card: heading band, what it moves + concrete effect, forecast on the current drawing, the real-world line. */
export function offerCard(spec: OfferCardSpec): HTMLElement {
  const root = el('div', 'sdq-rc');
  root.dataset.rarity = spec.rarity;
  root.dataset[spec.kind] = spec.id;
  root.setAttribute('data-testid', spec.testId);
  root.style.setProperty('--i', String(spec.index));

  const head = el('div', 'sdq-rc__head');
  const sigil = el('span', 'sdq-rc__sigil');
  sigil.append(spec.sigil);
  const name = el('span', 'sdq-rc__name', spec.name);
  name.id = `${spec.testId}-name`;
  const meta = el('span', 'sdq-rc__meta');
  meta.append(rarityTag(spec.rarity), document.createTextNode(` · ${spec.meta}`));
  head.append(sigil, name, meta);

  const body = el('div', 'sdq-rc__body');
  const hits = el('p', 'sdq-rc__hits');
  hits.id = `${spec.testId}-hits`;
  hits.setAttribute('data-testid', `${spec.testId}-hits`);
  hits.append(document.createTextNode(t('rogueScreen.offer.hits')), el('b', undefined, axisWord(spec.hits)));
  body.append(hits, el('p', 'sdq-rc__effect', spec.effect));

  const real = el('p', 'sdq-rc__real');
  real.id = `${spec.testId}-real`;
  real.setAttribute('data-testid', `${spec.testId}-real`);
  real.append(el('b', undefined, t('rogueScreen.offer.real')), document.createTextNode(spec.real));

  root.setAttribute('aria-labelledby', name.id);
  root.setAttribute('aria-describedby', [hits.id, ...spec.describedBy].join(' '));
  root.append(pickedBadge(), head, spec.row, body, spec.impact, real);
  if (spec.facts.length) root.append(facts(spec.facts));
  if (spec.foot) root.append(spec.foot);
  return root;
}

export interface OfferTimer {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface WireOfferOptions {
  kind: OfferKind;
  ids: string[];
  rarities: string[];
  onPick(index: number): void;
  /** Runs after the take animation: hand the choice to the controller here. */
  onConfirm(index: number): void;
  reducedMotion?: () => boolean;
  timer?: OfferTimer;
}

export interface OfferWiring {
  select(index: number, focus?: boolean): void;
  /** Plays the take animation on the picked card, then calls `onConfirm`. No-op without a pick or while leaving. */
  confirm(): void;
  /** Fades the offer out, fires `declined`, then runs `then` (cash out / skip). */
  decline(then: () => void): void;
  setPeek(on: boolean): void;
  destroy(): void;
}

export function prefersReducedMotion(): boolean {
  const choice = motionChoice();
  if (choice !== null) return choice;
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const DEAL_START_MS = 160;
const DEAL_MS = 460;
const TAKE_MS = 560;
const FADE_MS = 150;
const EASE_IN = 'cubic-bezier(.55,0,1,.45)';

const canAnimate = (node: Element): boolean => typeof (node as HTMLElement).animate === 'function';

/**
 * Radiogroup + offer behaviour on an interlude: events, deal stagger, take/decline animations, peek and the
 * carousel dots. Without Web Animations (jsdom) the choice goes through at once.
 */
export function wireOffer(ui: Interlude, cards: HTMLElement[], options: WireOfferOptions): OfferWiring {
  const reduced = options.reducedMotion ?? prefersReducedMotion;
  const timer: OfferTimer = options.timer ?? { setTimeout: (fn, ms) => window.setTimeout(fn, ms), clearTimeout: (h) => window.clearTimeout(h as number) };
  const handles: unknown[] = [];
  const later = (fn: () => void, ms: number): void => void handles.push(timer.setTimeout(fn, ms));
  const stagger = options.kind === 'curse' ? 90 : 70;
  let selected = -1;
  let leaving = false;
  let peeking = false;

  const fire = (name: RogueCardEventName, index: number, delayMs: number): void => {
    const card = cards[index] ?? null;
    const detail: RogueCardEventDetail = {
      kind: options.kind,
      id: index >= 0 ? (options.ids[index] ?? null) : null,
      index,
      rarity: index >= 0 ? (options.rarities[index] ?? null) : null,
      card,
      rect: card && typeof card.getBoundingClientRect === 'function' ? card.getBoundingClientRect() : null,
      delayMs,
      reducedMotion: reduced(),
    };
    ui.root.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  };

  const dots = cards.map((_, i) => {
    const dot = el('button');
    dot.type = 'button';
    dot.tabIndex = -1;
    dot.setAttribute('aria-hidden', 'true');
    dot.addEventListener('click', () => cards[i]?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' }));
    return dot;
  });
  ui.dots.append(...dots);
  const paintDots = (): void => {
    const g = ui.group;
    const first = cards[0];
    const step = first && cards[1] ? cards[1].offsetLeft - first.offsetLeft : (first?.offsetWidth ?? 0);
    const on = step > 0 ? Math.max(0, Math.min(cards.length - 1, Math.round(g.scrollLeft / step))) : 0;
    dots.forEach((d, i) => {
      d.toggleAttribute('data-on', i === on);
      d.toggleAttribute('data-picked', i === selected);
    });
  };
  let raf = 0;
  const onScroll = (): void => {
    if (raf || typeof requestAnimationFrame !== 'function') return paintDots();
    raf = requestAnimationFrame(() => {
      raf = 0;
      paintDots();
    });
  };
  ui.group.addEventListener('scroll', onScroll, { passive: true });

  const radio = wireRadioCards(
    cards,
    (i) => {
      if (leaving) return;
      const changed = i !== selected;
      selected = i;
      ui.group.toggleAttribute('data-picked', i >= 0);
      paintDots();
      options.onPick(i);
      if (changed) fire(ROGUE_CARD_EVENT.selected, i, 0);
    },
    () => confirm(),
  );

  const confirm = (): void => {
    if (leaving || selected < 0) return;
    const index = selected;
    if (peeking) setPeek(false);
    leaving = true;
    ui.root.setAttribute('data-leaving', '');
    const card = cards[index]!;
    const motion = !reduced() && canAnimate(card);
    const fade = !motion && canAnimate(ui.root);
    const total = motion ? TAKE_MS : fade ? FADE_MS : 0;
    fire(ROGUE_CARD_EVENT.confirmed, index, total);
    if (total === 0) {
      options.onConfirm(index);
      return;
    }
    if (motion) {
      card.animate(
        [
          { transform: 'translateY(-10px)', opacity: 1 },
          { transform: 'translateY(-22px) scale(1.04)', opacity: 1, offset: 0.3 },
          { transform: 'translateY(-34vh) scale(0.42)', opacity: 0 },
        ],
        { duration: TAKE_MS, easing: EASE_IN, fill: 'forwards' },
      );
      cards.forEach((other, j) => {
        if (j !== index) other.animate([{ opacity: other.style.opacity || 0.66, transform: 'none' }, { opacity: 0, transform: 'translateY(40px)' }], { duration: 260, easing: EASE_IN, fill: 'forwards' });
      });
      for (const part of [ui.veil, ui.bar, ui.intro, ui.foot, ui.after]) part.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, delay: TAKE_MS - 300, easing: 'ease-in', fill: 'forwards' });
    } else {
      ui.root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: 'linear', fill: 'forwards' });
    }
    later(() => options.onConfirm(index), total);
  };

  const decline = (then: () => void): void => {
    if (leaving) return;
    leaving = true;
    ui.root.setAttribute('data-leaving', '');
    const animate = canAnimate(ui.root);
    const ms = animate ? (reduced() ? FADE_MS : 220) : 0;
    fire(ROGUE_CARD_EVENT.declined, -1, ms);
    if (!ms) return then();
    ui.root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: reduced() ? 'linear' : EASE_IN, fill: 'forwards' });
    later(then, ms);
  };

  const hidden = (): HTMLElement[] => [ui.bar, ui.scroll, ...[...ui.foot.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c !== ui.peek)];
  const setPeek = (on: boolean): void => {
    if (on === peeking || (on && leaving)) return;
    peeking = on;
    ui.root.toggleAttribute('data-peek', on);
    ui.peek.setAttribute('aria-pressed', String(on));
    ui.peekLabel.textContent = on ? t('rogueScreen.offer.peekBack') : t('rogueScreen.offer.peek');
    for (const part of hidden()) {
      part.inert = on;
      if (on) part.setAttribute('aria-hidden', 'true');
      else part.removeAttribute('aria-hidden');
    }
  };

  let holdHandle: unknown = null;
  let held = false;
  ui.peek.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    held = false;
    holdHandle = timer.setTimeout(() => {
      holdHandle = null;
      if (!peeking) {
        held = true;
        setPeek(true);
      }
    }, 220);
  });
  const endHold = (): void => {
    if (holdHandle != null) timer.clearTimeout(holdHandle);
    holdHandle = null;
    if (held) setPeek(false);
  };
  ui.peek.addEventListener('pointerup', endHold);
  ui.peek.addEventListener('pointercancel', endHold);
  ui.peek.addEventListener('pointerleave', endHold);
  ui.peek.addEventListener('click', (ev) => {
    if (held) {
      held = false;
      ev.preventDefault();
      return;
    }
    setPeek(!peeking);
  });
  ui.peek.addEventListener('contextmenu', (ev) => ev.preventDefault());

  ui.root.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      if (peeking) {
        setPeek(false);
        ui.peek.focus();
      }
      return;
    }
    if (peeking || leaving) return;
    const arrows = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'];
    const target = ev.target as HTMLElement | null;
    if (!arrows.includes(ev.key) || !target || target.getAttribute('role') === 'radio' || target.closest('summary, details')) return;
    ev.preventDefault();
    radio.select(selected >= 0 ? selected : 0, true);
  });

  const motionOnMount = !reduced();
  cards.forEach((_, i) => {
    const delay = motionOnMount ? DEAL_START_MS + i * stagger : 0;
    if (delay === 0) fire(ROGUE_CARD_EVENT.shown, i, 0);
    else later(() => fire(ROGUE_CARD_EVENT.shown, i, DEAL_MS), delay);
  });
  later(() => ui.root.removeAttribute('data-enter'), motionOnMount ? DEAL_START_MS + cards.length * stagger + DEAL_MS : FADE_MS);
  paintDots();

  return {
    select: radio.select,
    confirm,
    decline,
    setPeek,
    destroy: () => {
      for (const h of handles) timer.clearTimeout(h);
      if (holdHandle != null) timer.clearTimeout(holdHandle);
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
      ui.group.removeEventListener('scroll', onScroll);
    },
  };
}

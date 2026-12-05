import type { GamePhase } from '../test-hook';

export const PHASE_ORDER: readonly GamePhase[] = [
  'briefing',
  'estimate',
  'requirements',
  'canvas',
  'result',
];

export interface PhaseOptions {
  /** Missions without a napkin estimate (archived problems) go straight from briefing to requirements. */
  hasEstimate?: boolean;
}

function orderFor(options: PhaseOptions): readonly GamePhase[] {
  return options.hasEstimate === false ? PHASE_ORDER.filter((p) => p !== 'estimate') : PHASE_ORDER;
}

export function getPreviousPhase(phase: GamePhase, options: PhaseOptions = {}): GamePhase | null {
  const order = orderFor(options);
  const index = order.indexOf(phase);
  if (index <= 0) {
    return null;
  }
  return order[index - 1] ?? null;
}

export function canGoBackPhase(phase: GamePhase, options: PhaseOptions = {}): boolean {
  return getPreviousPhase(phase, options) !== null;
}

export function retreatPhase(phase: GamePhase, options: PhaseOptions = {}): GamePhase {
  const previous = getPreviousPhase(phase, options);
  if (!previous) {
    throw new Error(`Cannot go back from phase: ${phase}`);
  }
  return previous;
}

export function canAdvancePhase(phase: GamePhase): boolean {
  return phase !== 'result';
}

export function getNextPhase(phase: GamePhase, options: PhaseOptions = {}): GamePhase | null {
  const order = orderFor(options);
  const index = order.indexOf(phase);
  if (index === -1 || index >= order.length - 1) {
    return null;
  }
  return order[index + 1] ?? null;
}

export function advancePhase(phase: GamePhase, options: PhaseOptions = {}): GamePhase {
  const next = getNextPhase(phase, options);
  if (!next) {
    throw new Error(`Cannot advance from phase: ${phase}`);
  }
  return next;
}

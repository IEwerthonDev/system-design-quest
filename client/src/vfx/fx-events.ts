/** Domain events the effects layer reacts to (docs/design/VFX.md §3.1). Data only: no DOM in here. */
export type FxRarity = 'normal' | 'magic' | 'rare' | 'unique';
export type HeatLevel = 'cool' | 'warm' | 'hot' | 'saturated';
export type OfferKind = 'curse' | 'boon';
export interface FxPoint {
  x: number;
  y: number;
}

export interface SimNodeLoad {
  id: string;
  label: string;
  /** 0–n, 1 = at capacity. */
  utilization: number;
  /** Requests per second the node turns away. */
  droppedRps: number;
  /** Share of the offered load refused (0–1). */
  refused: number;
  reason: string | null;
  down: boolean;
  /** A consumer a queue holds at its full pace (AD-147): busy, never "refusing"; it stays warm, not hot. */
  busy?: boolean;
}

export interface WaveBeat {
  /** 0–1 along the wave. */
  at: number;
  nodeId: string | null;
  /** Utilization of the hottest node in whole percent. */
  pct: number;
  /** Curses striking in this stretch. */
  strikes: string[];
  failing: boolean;
}

/** One reason a wave hurt and how much Integrity it took, biggest first. */
export interface WoundCause {
  cause: 'errors' | 'latency' | 'cost';
  damage: number;
}

export type FxEvent =
  | { kind: 'node.summoned'; nodeId: string }
  | { kind: 'edge.created'; edgeId: string; from: string; to: string }
  | { kind: 'sim.started' }
  | { kind: 'sim.stopped' }
  | { kind: 'sim.tick'; nodes: SimNodeLoad[]; edgeRps: Record<string, number> }
  | { kind: 'node.heat'; nodeId: string; label: string; level: HeatLevel; utilization: number; reason: string | null; flag?: boolean }
  | { kind: 'node.queue'; nodeId: string; depth: number }
  /** A node turning requests away in the horde: the number floats off the card (AD-116). */
  | { kind: 'node.damage'; nodeId: string; dropped: number }
  | { kind: 'node.down'; nodeId: string; label: string; cause: string }
  | { kind: 'node.recovered'; nodeId: string; label: string }
  | { kind: 'rogue.offer.opened'; offer: OfferKind }
  | { kind: 'rogue.card.shown'; offer: OfferKind; index: number; rarity: string | null; center: FxPoint | null; delayMs: number }
  | { kind: 'rogue.card.selected'; offer: OfferKind; index: number; rarity: string | null; center: FxPoint | null }
  | { kind: 'rogue.card.confirmed'; offer: OfferKind; id: string | null; index: number; rarity: string | null; center: FxPoint | null; delayMs: number }
  | { kind: 'rogue.offer.declined'; offer: OfferKind }
  | { kind: 'rogue.curse.applied'; curseId: string; name: string; tier: number; target: string | null; targetLabel: string | null }
  | { kind: 'rogue.curse.lifted'; curseId: string; name: string; target: string | null }
  | { kind: 'rogue.boon.applied'; boonId: string; name: string; rarity: string; target: string | null; targetLabel: string | null; lasts: string }
  | { kind: 'rogue.boon.expired'; boonId: string; name: string; target: string | null }
  | { kind: 'rogue.relic.gained'; relicId: string; name: string }
  | { kind: 'rogue.wave.started'; round: number; rps: number; durationMs: number; beats: WaveBeat[]; labels: Record<string, string> }
  | { kind: 'rogue.wave.cleared'; round: number; points: number }
  | { kind: 'rogue.wave.fixed'; nodeId: string; label: string; nextId: string | null; nextLabel: string | null; text: string }
  | { kind: 'rogue.wave.strike'; round: number; name: string; targets: string[] }
  | { kind: 'rogue.wave.peak'; round: number; text: string }
  | { kind: 'rogue.wave.wounded'; round: number; damage: number; causes: WoundCause[]; absorbed: number; culprit: string | null; culpritLabel: string | null; pct: number }
  | { kind: 'rogue.run.broken'; score: number }
  | { kind: 'rogue.run.victory'; score: number }
  | { kind: 'boss.entered'; name: string; epithet: string }
  | { kind: 'boss.phase'; index: number; total: number; name: string; multiplier: number }
  | { kind: 'boss.warning'; index: number; name: string; multiplier: number; inSec: number }
  | { kind: 'boss.strain'; seconds: number; of: number; nodeId: string | null; label: string | null }
  | { kind: 'boss.steady' }
  | { kind: 'boss.slain'; name: string }
  | { kind: 'boss.prevailed'; name: string; phase: string; nodeId: string | null; label: string | null }
  | { kind: 'mission.goal.met'; index: number; total: number; title: string }
  | { kind: 'mission.objective.met' }
  | { kind: 'mission.victory'; missionId: string; boss: boolean }
  | { kind: 'mission.loot'; index: number; item: string; rarity: FxRarity }
  | { kind: 'progress.xp'; gained: number; total: number }
  | { kind: 'progress.levelup'; level: number; title: string }
  | { kind: 'progress.achievement'; id: string; name: string };

export type FxKind = FxEvent['kind'];

/** Identity used for coalescing and for `__GAME_STATE__.fx.last` (e.g. `node.heat:n3`). */
export function fxKey(e: FxEvent): string {
  switch (e.kind) {
    case 'node.summoned':
    case 'node.heat':
    case 'node.queue':
    case 'node.damage':
    case 'node.down':
    case 'node.recovered':
      return `${e.kind}:${e.nodeId}`;
    case 'edge.created':
      return `${e.kind}:${e.edgeId}`;
    case 'rogue.card.shown':
    case 'rogue.card.selected':
    case 'rogue.card.confirmed':
      return `${e.kind}:${e.offer}:${e.index}`;
    case 'rogue.curse.applied':
    case 'rogue.curse.lifted':
      return `${e.kind}:${e.curseId}`;
    case 'rogue.boon.applied':
    case 'rogue.boon.expired':
      return `${e.kind}:${e.boonId}`;
    case 'rogue.wave.fixed':
      return `${e.kind}:${e.nodeId}`;
    case 'rogue.wave.strike':
      return `${e.kind}:${e.round}:${e.name}`;
    case 'rogue.wave.peak':
      return `${e.kind}:${e.round}:${e.text}`;
    case 'rogue.wave.started':
    case 'rogue.wave.cleared':
    case 'rogue.wave.wounded':
      return `${e.kind}:${e.round}`;
    case 'mission.goal.met':
    case 'mission.loot':
      return `${e.kind}:${e.index}`;
    case 'boss.phase':
    case 'boss.warning':
      return `${e.kind}:${e.index}`;
    case 'progress.achievement':
      return `${e.kind}:${e.id}`;
    default:
      return e.kind;
  }
}

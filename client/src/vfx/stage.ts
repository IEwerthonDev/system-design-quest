import type { FxPoint, FxRarity, HeatLevel } from './fx-events';
import type { SpriteBuffer } from './particle-pool';

export interface FxBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface StageNode {
  id: string;
  label: string;
  rarity: FxRarity;
  /** Component school (client, traffic, compute, data…): picks the summoning frame. */
  school: string;
  /** Traffic enters the drawing here. */
  source: boolean;
  /** World units. */
  box: FxBox;
}

export interface StageEdge {
  id: string;
  from: string;
  to: string;
  /** Polyline of the curve in world units: x0, y0, x1, y1… */
  points: Float32Array;
}

/** Persistent marks on a card: they are the information, with or without motion. */
export type NodeMark =
  | { kind: 'curse'; curseId: string; name: string; tier: number }
  | { kind: 'boon'; boonId: string; name: string; lasts: string }
  | { kind: 'heat'; level: HeatLevel; pct: number; reason: string | null; flag: boolean }
  | { kind: 'queue'; depth: number }
  | { kind: 'down'; cause: string }
  | { kind: 'wound'; pct: number };

export type MarkKind = NodeMark['kind'];

export type BoardMark = { kind: 'boon'; boonId: string; name: string; lasts: string } | { kind: 'curse'; curseId: string; name: string; tier: number } | { kind: 'ended'; result: 'broken' | 'victory' };

export type StageAnchor = 'curses' | 'boons' | 'relics' | 'integrity' | 'spoils' | 'end-seal' | 'goal' | 'submit' | 'xp' | 'levelup' | 'achievement' | 'victory' | 'victory-seal' | 'loot';

/** Movement: none of these runs with "Reduzir movimento". All of them animate transform/opacity/dashoffset only. */
export type StageMotion =
  | { name: 'summon'; nodeId: string }
  | { name: 'materialize'; nodeId: string; delayMs: number }
  | { name: 'edge-draw'; edgeId: string; ms: number }
  | { name: 'edge-ignite'; edgeId: string; delayMs: number }
  | { name: 'port-pulse'; nodeId: string }
  | { name: 'nudge'; nodeId: string; dx: number; dy: number }
  | { name: 'ring'; at: FxPoint; world: boolean; radius: number; tone: 'arcane' | 'gold' | 'hot' | 'bone'; ms?: number }
  | { name: 'tremor'; nodeId: string }
  | { name: 'shatter'; nodeId: string; shards: number }
  | { name: 'rise'; nodeId: string }
  | { name: 'card-glint'; at: FxPoint; offer: 'curse' | 'boon'; rarity: string | null }
  | { name: 'seal-form'; at: FxPoint; offer: 'curse' | 'boon'; rarity: string | null; ms: number }
  | { name: 'seal-fly'; from: FxPoint; to: FxPoint; tier: number; ms: number }
  | { name: 'orb-fly'; from: FxPoint; to: FxPoint; rarity: string; ms: number }
  | { name: 'sink'; nodeId: string }
  | { name: 'strike'; nodeId: string }
  | { name: 'chip-pulse'; anchor: StageAnchor; id?: string }
  | { name: 'vignette'; tone: 'dark' | 'hot'; ms: number }
  | { name: 'sweep'; ms: number; anchor?: StageAnchor }
  | { name: 'float-text'; at: FxPoint; text: string; tone: 'hot' | 'gold' | 'arcane'; rise?: boolean }
  | { name: 'stamp'; anchor: StageAnchor }
  | { name: 'seal-break'; anchor: StageAnchor }
  | { name: 'glow'; anchor: StageAnchor };

/** Opacity-only state swaps (≤ 150 ms): allowed with reduced motion. */
export type StageFade = { name: 'summon-still'; nodeId: string } | { name: 'edge-still'; edgeId: string; nodeId: string } | { name: 'ring-still'; nodeId: string; tone: 'arcane' | 'gold' | 'hot' };

export interface FxStage {
  node(id: string): StageNode | null;
  nodes(): StageNode[];
  edges(): StageEdge[];
  toScreen(world: FxPoint): FxPoint;
  /** Visible canvas in screen pixels. */
  viewport(): FxBox;
  anchor(name: StageAnchor, id?: string): FxPoint | null;
  setMark(nodeId: string, kind: MarkKind, mark: NodeMark | null, animate: boolean): void;
  setBoardMark(kind: BoardMark['kind'], id: string, mark: BoardMark | null, animate: boolean): void;
  /** The status line (`role="status"`): the same information the effect shows, in words. */
  announce(text: string, tone: 'info' | 'good' | 'bad', topic?: string): void;
  /** Takes back a line that is no longer true (it leaves the status line and its queue). */
  retract(text: string): void;
  motion(motion: StageMotion): void;
  fade(fade: StageFade): void;
  /** Hides the SVG packets while the particle packets draw the traffic. */
  setPackets(on: boolean): void;
  render(sprites: SpriteBuffer): void;
  setQuality(dpr: number): void;
}

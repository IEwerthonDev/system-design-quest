import { t, tReplace } from '../i18n/t';
import { boonLabel } from '../ui/rogue-format';
import { formatCount } from '../blueprint/node-summary';
import { formatMultiplier } from '../boss/format';
import type { Recipe, RecipeCtx } from './effects-director';
import { along } from './effects-director';
import type { FxEvent, FxKind, FxPoint, FxRarity } from './fx-events';
import type { Rgb } from './particle-pool';
import type { StageNode } from './stage';

export const FX_COLOR = {
  arcane: [0.769, 0.576, 0.918],
  arcaneHi: [0.886, 0.788, 0.969],
  normal: [0.847, 0.831, 0.878],
  magic: [0.561, 0.616, 1],
  rare: [0.941, 0.824, 0.392],
  gold: [0.784, 0.631, 0.353],
  ok: [0.31, 0.839, 0.612],
  warn: [1, 0.624, 0.263],
  hot: [1, 0.353, 0.431],
  dust: [0.6, 0.561, 0.651],
  curse: [0.72, 0.2, 0.42],
} as const satisfies Record<string, Rgb>;

/** The relic flies after the wave result had its moment on the status line. */
const RELIC_DELAY_MS = 700;

/** Wave news (arrival, strikes, peaks, result) goes stale fast: the newest replaces the one still waiting. */
const WAVE_TOPIC = 'wave';

const RARITY_COLOR: Record<FxRarity, Rgb> = { normal: FX_COLOR.normal, magic: FX_COLOR.magic, rare: FX_COLOR.rare, unique: FX_COLOR.gold };

/** Boon rarities (comum, rara, lendária) and curse rarities share the card colours. */
function offerColor(rarity: string | null): Rgb {
  if (rarity === 'legendary' || rarity === 'unique') return FX_COLOR.gold;
  if (rarity === 'rare') return FX_COLOR.rare;
  if (rarity === 'magic' || rarity === 'uncommon') return FX_COLOR.magic;
  return FX_COLOR.normal;
}

const center = (n: StageNode): FxPoint => ({ x: n.box.x + n.box.w / 2, y: n.box.y + n.box.h / 2 });
const roman = (n: number): string => ['I', 'II', 'III', 'IV', 'V'][Math.max(1, Math.min(5, n)) - 1]!;
const pct = (u: number): number => Math.round(u * 100);

type RecipeMap = { [K in FxKind]?: Recipe<Extract<FxEvent, { kind: K }>> };

/** Where the confirmed card was: the seal or the orb leaves from there when the run applies the choice. */
let lastCard: { offer: 'curse' | 'boon'; center: FxPoint } | null = null;

function quadratic(a: FxPoint, b: FxPoint, lift: number, u: number): FxPoint {
  const cx = (a.x + b.x) / 2;
  const cy = Math.min(a.y, b.y) - lift;
  const v = 1 - u;
  return { x: v * v * a.x + 2 * v * u * cx + u * u * b.x, y: v * v * a.y + 2 * v * u * cy + u * u * b.y };
}

/** Px at the start and at the end of the flight: the tail thins toward where it came from. */
const TRAIL_SIZE = [5, 9] as const;

/** Sparks left behind something that flies from `a` to `b` in screen space. */
function trail(ctx: RecipeCtx, a: FxPoint, b: FxPoint, ms: number, color: Rgb, lift: number, startMs = 0): void {
  const steps = ctx.quality === 'low' ? 10 : 22;
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    ctx.at(startMs + ms * u * u, () => {
      const p = quadratic(a, b, lift, u);
      ctx.spawn({ x: p.x, y: p.y, vx: (ctx.random() - 0.5) * 30, vy: (ctx.random() - 0.5) * 30, drag: 2, ttl: 0.5, size: TRAIL_SIZE[0] + (TRAIL_SIZE[1] - TRAIL_SIZE[0]) * u, sizeEnd: 2, color, screen: true });
    });
  }
}

function woundWords(e: Extract<FxEvent, { kind: 'rogue.wave.wounded' }>): string {
  const base = tReplace('vfx.wave.wounded', { n: e.round, damage: e.damage });
  const why = e.causes.map((c) => tReplace(`vfx.wave.cause.${c.cause}`, { n: c.damage }));
  if (e.absorbed > 0) why.push(tReplace('vfx.wave.absorbed', { n: e.absorbed, name: boonLabel('rollback') }));
  if (e.culpritLabel) why.push(tReplace('vfx.wave.gave', { label: e.culpritLabel, pct: e.pct }));
  return [base, ...why].join(' ');
}

function heatWords(e: Extract<FxEvent, { kind: 'node.heat' }>): string {
  const key = e.level === 'saturated' ? 'vfx.heat.saturated' : 'vfx.heat.hot';
  const base = tReplace(key, { label: e.label, pct: pct(e.utilization) });
  return e.reason ? `${base} ${e.reason}` : base;
}

/** The warning each hot node put on the status line, so it can be taken back once the node cools. */
const heatSaid = new Map<string, string>();

function sayHeat(ctx: RecipeCtx, e: Extract<FxEvent, { kind: 'node.heat' }>): void {
  if (e.level === 'hot' || e.level === 'saturated') {
    const text = heatWords(e);
    const before = heatSaid.get(e.nodeId);
    if (before && before !== text) ctx.unsay(before);
    heatSaid.set(e.nodeId, text);
    ctx.say(text, 'bad');
  } else {
    unsayHeat(ctx, e.nodeId);
  }
}

/** The node is fine now: its "Atenção" line must not linger after the fix. */
function unsayHeat(ctx: RecipeCtx, nodeId: string): void {
  const said = heatSaid.get(nodeId);
  if (said === undefined) return;
  heatSaid.delete(nodeId);
  ctx.unsay(said);
}

/** Boss news replaces the boss line still waiting on the status line, like the wave news. */
const BOSS_TOPIC = 'boss';

function bossPhaseWords(e: Extract<FxEvent, { kind: 'boss.phase' }>): string {
  return tReplace('vfx.boss.phase', { n: e.index + 1, total: e.total, name: e.name, mult: formatMultiplier(e.multiplier) });
}

function bossWarningWords(e: Extract<FxEvent, { kind: 'boss.warning' }>): string {
  return tReplace('vfx.boss.warning', { name: e.name, s: e.inSec, mult: formatMultiplier(e.multiplier) });
}

function bossStrainWords(e: Extract<FxEvent, { kind: 'boss.strain' }>): string {
  return tReplace(e.label ? 'vfx.boss.strain' : 'vfx.boss.strainNoLabel', { label: e.label ?? '', s: e.seconds, of: e.of });
}

function bossPrevailedWords(e: Extract<FxEvent, { kind: 'boss.prevailed' }>): string {
  return e.label ? tReplace('vfx.boss.prevailedBy', { name: e.name, phase: e.phase, label: e.label }) : tReplace('vfx.boss.prevailed', { name: e.name, phase: e.phase });
}

export const RECIPES: RecipeMap = {
  'node.summoned': {
    priority: 2,
    cost: 'M',
    play(ctx, e) {
      const node = ctx.stage.node(e.nodeId);
      if (!node) return;
      const c = center(node);
      const color = RARITY_COLOR[node.rarity];
      const r = node.box.w * 0.56;
      ctx.stage.motion({ name: 'summon', nodeId: e.nodeId });
      ctx.at(300, () => ctx.spawn({ x: c.x, y: c.y, ttl: 0.24, size: r * 2.4, sizeEnd: r * 3, color, alpha: 0.5 }));
      ctx.at(340, () => {
        const n = ctx.quality === 'low' ? 12 : 22;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          ctx.spawn({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r * 0.85, vx: Math.cos(a) * (10 + ctx.random() * 30), vy: -(40 + ctx.random() * 70), gy: 30, drag: 1.4, ttl: 0.5 + ctx.random() * 0.4, size: 7 + ctx.random() * 4, sizeEnd: 2, color });
        }
      });
      ctx.until(900);
      ctx.say(tReplace('vfx.summoned', { label: node.label }));
    },
    reduced(ctx, e) {
      const node = ctx.stage.node(e.nodeId);
      if (!node) return;
      ctx.stage.fade({ name: 'summon-still', nodeId: e.nodeId });
      ctx.say(tReplace('vfx.summoned', { label: node.label }));
    },
  },

  'edge.created': {
    priority: 2,
    cost: 'B',
    play(ctx, e) {
      const edge = ctx.stage.edges().find((x) => x.id === e.edgeId);
      const from = ctx.stage.node(e.from);
      const to = ctx.stage.node(e.to);
      if (edge) {
        ctx.stage.motion({ name: 'edge-draw', edgeId: e.edgeId, ms: 380 });
        const n = ctx.quality === 'low' ? 8 : 14;
        for (let i = 0; i < n; i++) {
          const u = (i + 1) / n;
          ctx.at(380 * (1 - (1 - u) ** 0.5), () => {
            const [x, y] = along(edge.points, u);
            ctx.spawn({ x, y, vx: (ctx.random() - 0.5) * 50, vy: (ctx.random() - 0.5) * 50, drag: 2.5, ttl: 0.45, size: 8, sizeEnd: 2, color: FX_COLOR.arcaneHi });
          });
        }
        ctx.at(380, () => {
          const [x0, y0] = along(edge.points, 0.9);
          const [x1, y1] = along(edge.points, 1);
          const d = Math.hypot(x1 - x0, y1 - y0) || 1;
          ctx.stage.motion({ name: 'port-pulse', nodeId: e.to });
          ctx.stage.motion({ name: 'nudge', nodeId: e.to, dx: ((x1 - x0) / d) * 2, dy: ((y1 - y0) / d) * 2 });
        });
        ctx.until(620);
      }
      if (from && to) ctx.say(tReplace('vfx.connected', { from: from.label, to: to.label }));
    },
    reduced(ctx, e) {
      const from = ctx.stage.node(e.from);
      const to = ctx.stage.node(e.to);
      ctx.stage.fade({ name: 'edge-still', edgeId: e.edgeId, nodeId: e.to });
      if (from && to) ctx.say(tReplace('vfx.connected', { from: from.label, to: to.label }));
    },
  },

  'sim.started': {
    priority: 1,
    cost: 'M',
    play(ctx) {
      const nodes = ctx.stage.nodes();
      const edges = ctx.stage.edges();
      const depth = new Map<string, number>();
      const queue = nodes.filter((n) => n.source).map((n) => n.id);
      for (const id of queue) depth.set(id, 0);
      for (const n of nodes.filter((x) => x.source)) ctx.stage.motion({ name: 'ring', at: center(n), world: true, radius: n.box.w * 0.9, tone: 'bone', ms: 700 });
      while (queue.length > 0) {
        const id = queue.shift()!;
        for (const edge of edges) {
          if (edge.from !== id) continue;
          ctx.stage.motion({ name: 'edge-ignite', edgeId: edge.id, delayMs: depth.get(id)! * 60 });
          if (!depth.has(edge.to)) {
            depth.set(edge.to, depth.get(id)! + 1);
            queue.push(edge.to);
          }
        }
      }
      ctx.until(700);
    },
    reduced() {
      /* AD-047: the running edge is already a still dashed stroke with its traffic label */
    },
  },

  'node.heat': {
    priority: 1,
    cost: 'M',
    play(ctx, e) {
      ctx.ambient.setHeat(e.nodeId, e.level, e.utilization);
      ctx.stage.setMark(e.nodeId, 'heat', e.level === 'cool' ? null : { kind: 'heat', level: e.level, pct: pct(e.utilization), reason: e.reason, flag: e.flag === true }, true);
      sayHeat(ctx, e);
    },
    reduced(ctx, e) {
      ctx.stage.setMark(e.nodeId, 'heat', e.level === 'cool' ? null : { kind: 'heat', level: e.level, pct: pct(e.utilization), reason: e.reason, flag: e.flag === true }, false);
      sayHeat(ctx, e);
    },
  },

  'node.queue': {
    priority: 1,
    cost: 'B',
    play(ctx, e) {
      ctx.stage.setMark(e.nodeId, 'queue', e.depth > 0 ? { kind: 'queue', depth: e.depth } : null, true);
    },
    reduced(ctx, e) {
      ctx.stage.setMark(e.nodeId, 'queue', e.depth > 0 ? { kind: 'queue', depth: e.depth } : null, false);
    },
  },

  'node.damage': {
    priority: 1,
    cost: 'B',
    play(ctx, e) {
      const node = ctx.stage.node(e.nodeId);
      if (!node) return;
      const x = node.box.x + node.box.w * (0.3 + ctx.random() * 0.4);
      const at = ctx.stage.toScreen({ x, y: node.box.y });
      ctx.stage.motion({ name: 'float-text', at, text: tReplace('vfx.damage', { n: formatCount(e.dropped) }), tone: 'hot', rise: true });
      ctx.burst(ctx.quality === 'low' ? 3 : 6, { x, y: node.box.y + 4, gy: 120, drag: 1.6, color: FX_COLOR.hot, sizeEnd: 2 }, { speed: [40, 110], ttl: [0.3, 0.55], size: [5, 8], angle: -Math.PI / 2, spread: 0.9 });
      ctx.until(1100);
    },
    reduced() {
      /* the queue mark and the health bar on the card already carry the loss */
    },
  },

  'node.down': {
    priority: 5,
    cost: 'A',
    play(ctx, e) {
      const node = ctx.stage.node(e.nodeId);
      ctx.stage.motion({ name: 'shatter', nodeId: e.nodeId, shards: ctx.budget.shards });
      if (node) {
        const c = center(node);
        ctx.at(120, () => ctx.burst(ctx.quality === 'low' ? 14 : 30, { x: c.x, y: c.y, gy: 160, drag: 1.2, color: FX_COLOR.dust, matter: true, alpha: 0.6, sizeEnd: 4 }, { speed: [40, 160], ttl: [0.5, 0.9], size: [8, 16], jitter: node.box.w * 0.3 }));
      }
      ctx.final(() => ctx.stage.setMark(e.nodeId, 'down', { kind: 'down', cause: e.cause }, true));
      ctx.until(900);
      ctx.say(tReplace('vfx.down', { label: e.label, cause: e.cause }), 'bad');
    },
    reduced(ctx, e) {
      ctx.stage.setMark(e.nodeId, 'down', { kind: 'down', cause: e.cause }, false);
      ctx.say(tReplace('vfx.down', { label: e.label, cause: e.cause }), 'bad');
    },
  },

  'node.recovered': {
    priority: 3,
    cost: 'B',
    play(ctx, e) {
      ctx.stage.setMark(e.nodeId, 'down', null, true);
      ctx.stage.motion({ name: 'rise', nodeId: e.nodeId });
      ctx.say(tReplace('vfx.recovered', { label: e.label }), 'good');
    },
    reduced(ctx, e) {
      ctx.stage.setMark(e.nodeId, 'down', null, false);
      ctx.say(tReplace('vfx.recovered', { label: e.label }), 'good');
    },
  },

  'rogue.card.shown': {
    priority: 3,
    cost: 'B',
    play(ctx, e) {
      if (!e.center) return;
      const at = e.center;
      const color = e.offer === 'curse' ? FX_COLOR.curse : offerColor(e.rarity);
      ctx.at(Math.max(0, e.delayMs - 120), () => {
        ctx.stage.motion({ name: 'card-glint', at, offer: e.offer, rarity: e.rarity });
        ctx.burst(ctx.quality === 'low' ? 5 : 10, { x: at.x, y: at.y + 150, gy: e.offer === 'curse' ? -30 : -60, drag: 1, color, screen: true, sizeEnd: 2, wobble: 18 }, { speed: [20, 90], ttl: [0.6, 1.1], size: [6, 11], angle: -Math.PI / 2, spread: 0.9, jitter: 90 });
      });
      ctx.until(e.delayMs + 500);
    },
    reduced() {
      /* the card itself (name, rarity word, effect) is the information */
    },
  },

  'rogue.card.selected': {
    priority: 3,
    cost: 'B',
    play(ctx, e) {
      if (!e.center) return;
      const color = e.offer === 'curse' ? FX_COLOR.hot : offerColor(e.rarity);
      ctx.stage.motion({ name: 'ring', at: e.center, world: false, radius: 150, tone: e.offer === 'curse' ? 'hot' : 'gold', ms: 420 });
      ctx.burst(ctx.quality === 'low' ? 6 : 12, { x: e.center.x, y: e.center.y, drag: 2.2, color, screen: true, sizeEnd: 2 }, { speed: [120, 260], ttl: [0.35, 0.6], size: [6, 10], jitter: 30 });
      ctx.until(420);
    },
    reduced() {
      /* the card shows "Escolhida" and the border of the pick */
    },
  },

  'rogue.card.confirmed': {
    priority: 4,
    cost: 'M',
    play(ctx, e) {
      if (!e.center) return;
      lastCard = { offer: e.offer, center: e.center };
      const at = e.center;
      const color = e.offer === 'curse' ? FX_COLOR.hot : offerColor(e.rarity);
      ctx.stage.motion({ name: 'seal-form', at, offer: e.offer, rarity: e.rarity, ms: Math.max(300, e.delayMs) });
      ctx.spawn({ x: at.x, y: at.y, ttl: 0.26, size: 260, sizeEnd: 340, color, alpha: 0.4, screen: true });
      const n = ctx.quality === 'low' ? 14 : 30;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const r = 170 + ctx.random() * 60;
        ctx.spawn({ x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r, ttl: 0.7, size: 9, sizeEnd: 3, color, screen: true, to: { x: at.x, y: at.y, pull: 900 }, drag: 1.5 });
      }
      ctx.until(Math.max(300, e.delayMs));
    },
    reduced(_ctx, e) {
      if (e.center) lastCard = { offer: e.offer, center: e.center };
    },
  },

  'rogue.offer.declined': {
    priority: 2,
    cost: 'B',
    play() {
      lastCard = null;
    },
    reduced() {
      lastCard = null;
    },
  },

  'rogue.curse.applied': {
    priority: 4,
    cost: 'M',
    play(ctx, e) {
      const node = e.target ? ctx.stage.node(e.target) : null;
      const words = node ? tReplace('vfx.curse.node', { name: e.name, tier: roman(e.tier), label: e.targetLabel ?? node.label }) : tReplace('vfx.curse.global', { name: e.name, tier: roman(e.tier) });
      const mark = (animate: boolean): void => {
        if (node) ctx.stage.setMark(node.id, 'curse', { kind: 'curse', curseId: e.curseId, name: e.name, tier: e.tier }, animate);
        else ctx.stage.setBoardMark('curse', e.curseId, { kind: 'curse', curseId: e.curseId, name: e.name, tier: e.tier }, animate);
      };
      const view = ctx.stage.viewport();
      const from = lastCard?.offer === 'curse' ? lastCard.center : (ctx.stage.anchor('curses', e.curseId) ?? { x: view.x + view.w / 2, y: view.y });
      lastCard = null;
      ctx.say(words, 'bad');
      if (!node) {
        const to = ctx.stage.anchor('curses', e.curseId) ?? { x: view.x + view.w / 2, y: view.y + 20 };
        ctx.stage.motion({ name: 'seal-fly', from, to, tier: e.tier, ms: 600 });
        trail(ctx, from, to, 600, FX_COLOR.hot, 40);
        ctx.at(600, () => {
          ctx.stage.motion({ name: 'vignette', tone: 'dark', ms: 600 });
          ctx.stage.motion({ name: 'chip-pulse', anchor: 'curses', id: e.curseId });
        });
        ctx.final(() => mark(true));
        ctx.until(1200);
        return;
      }
      const c = center(node);
      const to = ctx.stage.toScreen({ x: node.box.x, y: node.box.y });
      ctx.stage.motion({ name: 'seal-fly', from, to, tier: e.tier, ms: 650 });
      trail(ctx, from, to, 650, FX_COLOR.hot, 90);
      ctx.at(650, () => {
        ctx.stage.motion({ name: 'sink', nodeId: node.id });
        ctx.stage.motion({ name: 'ring', at: c, world: true, radius: node.box.w * 0.8, tone: 'hot', ms: 520 });
        const n = ctx.quality === 'low' ? 16 : 34;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const rx = node.box.w * 0.55;
          const ry = node.box.h * 0.7;
          ctx.spawn({ x: c.x + Math.cos(a) * rx, y: c.y + Math.sin(a) * ry, vx: Math.cos(a) * 50, vy: Math.sin(a) * 30 - 20, gy: -40, drag: 1.6, ttl: 0.6 + ctx.random() * 0.5, size: 8, sizeEnd: 2, color: i % 3 ? FX_COLOR.hot : FX_COLOR.curse, alpha: 0.75 });
        }
      });
      ctx.at(880, () => mark(true));
      ctx.final(() => mark(false));
      ctx.until(1400);
    },
    reduced(ctx, e) {
      const node = e.target ? ctx.stage.node(e.target) : null;
      lastCard = null;
      if (node) ctx.stage.setMark(node.id, 'curse', { kind: 'curse', curseId: e.curseId, name: e.name, tier: e.tier }, false);
      else ctx.stage.setBoardMark('curse', e.curseId, { kind: 'curse', curseId: e.curseId, name: e.name, tier: e.tier }, false);
      ctx.say(node ? tReplace('vfx.curse.node', { name: e.name, tier: roman(e.tier), label: e.targetLabel ?? node.label }) : tReplace('vfx.curse.global', { name: e.name, tier: roman(e.tier) }), 'bad');
    },
  },

  'rogue.curse.lifted': {
    priority: 3,
    cost: 'B',
    play(ctx, e) {
      if (e.target) {
        const node = ctx.stage.node(e.target);
        ctx.stage.setMark(e.target, 'curse', null, true);
        if (node) ctx.burst(12, { x: center(node).x, y: center(node).y, gy: -60, drag: 1.5, color: FX_COLOR.arcaneHi, sizeEnd: 2 }, { speed: [30, 110], ttl: [0.5, 0.9], size: [6, 10], jitter: node.box.w * 0.4 });
      } else ctx.stage.setBoardMark('curse', e.curseId, null, true);
      ctx.say(tReplace('vfx.curse.lifted', { name: e.name }), 'good');
    },
    reduced(ctx, e) {
      if (e.target) ctx.stage.setMark(e.target, 'curse', null, false);
      else ctx.stage.setBoardMark('curse', e.curseId, null, false);
      ctx.say(tReplace('vfx.curse.lifted', { name: e.name }), 'good');
    },
  },

  'rogue.boon.applied': {
    priority: 4,
    cost: 'M',
    play(ctx, e) {
      const node = e.target ? ctx.stage.node(e.target) : null;
      const color = offerColor(e.rarity);
      const mark = (animate: boolean): void => {
        if (node) ctx.stage.setMark(node.id, 'boon', { kind: 'boon', boonId: e.boonId, name: e.name, lasts: e.lasts }, animate);
        else ctx.stage.setBoardMark('boon', e.boonId, { kind: 'boon', boonId: e.boonId, name: e.name, lasts: e.lasts }, animate);
      };
      const view = ctx.stage.viewport();
      const from = lastCard?.offer === 'boon' ? lastCard.center : { x: view.x + view.w / 2, y: view.y + view.h / 2 };
      lastCard = null;
      const to = node ? ctx.stage.toScreen(center(node)) : (ctx.stage.anchor('boons', e.boonId) ?? { x: view.x + view.w / 2, y: view.y + 16 });
      ctx.say(node ? tReplace('vfx.boon.node', { name: e.name, label: e.targetLabel ?? node.label, lasts: e.lasts }) : tReplace('vfx.boon.global', { name: e.name, lasts: e.lasts }), 'good');
      ctx.stage.motion({ name: 'orb-fly', from, to, rarity: e.rarity, ms: 600 });
      trail(ctx, from, to, 600, color, 80);
      ctx.at(600, () => {
        if (node) {
          const c = center(node);
          ctx.stage.motion({ name: 'ring', at: c, world: true, radius: node.box.w * 0.85, tone: 'gold', ms: 600 });
          ctx.burst(ctx.quality === 'low' ? 12 : 26, { x: c.x, y: c.y, gy: -70, drag: 1.4, color: FX_COLOR.rare, sizeEnd: 2, wobble: 12 }, { speed: [20, 120], ttl: [0.7, 1.3], size: [6, 11], jitter: node.box.w * 0.45 });
        } else {
          ctx.stage.motion({ name: 'ring', at: to, world: false, radius: 60, tone: 'gold', ms: 500 });
          ctx.stage.motion({ name: 'chip-pulse', anchor: 'boons', id: e.boonId });
          ctx.burst(ctx.quality === 'low' ? 8 : 16, { x: to.x, y: to.y, drag: 2, color: FX_COLOR.rare, sizeEnd: 2, screen: true }, { speed: [60, 180], ttl: [0.4, 0.8], size: [6, 10] });
        }
        mark(true);
      });
      ctx.final(() => mark(false));
      ctx.until(1100);
    },
    reduced(ctx, e) {
      const node = e.target ? ctx.stage.node(e.target) : null;
      lastCard = null;
      if (node) ctx.stage.setMark(node.id, 'boon', { kind: 'boon', boonId: e.boonId, name: e.name, lasts: e.lasts }, false);
      else ctx.stage.setBoardMark('boon', e.boonId, { kind: 'boon', boonId: e.boonId, name: e.name, lasts: e.lasts }, false);
      ctx.say(node ? tReplace('vfx.boon.node', { name: e.name, label: e.targetLabel ?? node.label, lasts: e.lasts }) : tReplace('vfx.boon.global', { name: e.name, lasts: e.lasts }), 'good');
    },
  },

  'rogue.boon.expired': {
    priority: 2,
    cost: 'B',
    play(ctx, e) {
      if (e.target && ctx.stage.node(e.target)) ctx.stage.setMark(e.target, 'boon', null, true);
      ctx.stage.setBoardMark('boon', e.boonId, null, true);
      ctx.say(tReplace('vfx.boon.expired', { name: e.name }));
    },
    reduced(ctx, e) {
      if (e.target && ctx.stage.node(e.target)) ctx.stage.setMark(e.target, 'boon', null, false);
      ctx.stage.setBoardMark('boon', e.boonId, null, false);
      ctx.say(tReplace('vfx.boon.expired', { name: e.name }));
    },
  },

  'rogue.relic.gained': {
    priority: 3,
    cost: 'B',
    play(ctx, e) {
      const view = ctx.stage.viewport();
      const to = ctx.stage.anchor('relics');
      let said = false;
      const say = (): void => {
        if (said) return;
        said = true;
        ctx.say(tReplace('vfx.relic', { name: e.name }), 'good');
      };
      if (to) {
        const from = { x: view.x + view.w / 2, y: view.y + view.h / 2 };
        ctx.at(RELIC_DELAY_MS, () => ctx.stage.motion({ name: 'orb-fly', from, to, rarity: 'legendary', ms: 500 }));
        trail(ctx, from, to, 500, FX_COLOR.gold, 60, RELIC_DELAY_MS);
        ctx.at(RELIC_DELAY_MS + 500, () => {
          ctx.stage.motion({ name: 'ring', at: to, world: false, radius: 40, tone: 'gold', ms: 500 });
          ctx.stage.motion({ name: 'chip-pulse', anchor: 'relics', id: e.relicId });
          say();
        });
      } else say();
      ctx.final(say);
    },
    reduced(ctx, e) {
      ctx.say(tReplace('vfx.relic', { name: e.name }), 'good');
    },
  },

  'rogue.wave.started': {
    priority: 3,
    cost: 'A',
    play(ctx, e) {
      const view = ctx.stage.viewport();
      const sources = ctx.stage.nodes().filter((n) => n.source);
      for (const node of ctx.stage.nodes()) ctx.stage.setMark(node.id, 'wound', null, false);
      ctx.stage.motion({ name: 'vignette', tone: 'dark', ms: 800 });
      ctx.ambient.setFlow('wave', { edgeRps: e.rps });
      ctx.ambient.setSurge(3);
      for (let i = 1; i <= 8; i++) ctx.at(i * 150, () => ctx.ambient.setSurge(3 - (2 * i) / 8));
      const horde = ctx.quality === 'high' ? 160 : ctx.quality === 'medium' ? 110 : 60;
      for (let i = 0; i < horde; i++) {
        ctx.at(ctx.random() * 700, () => {
          const target = sources.length > 0 ? ctx.stage.toScreen(center(sources[Math.floor(ctx.random() * sources.length)]!)) : { x: view.x + view.w / 2, y: view.y + view.h / 2 };
          const y = view.y + ctx.random() * view.h;
          ctx.spawn({ x: view.x - 10, y, vx: 260 + ctx.random() * 240, vy: (target.y - y) * 0.4, drag: 0.6, ttl: 1.3, size: 7 + ctx.random() * 5, sizeEnd: 3, color: ctx.random() < 0.5 ? FX_COLOR.curse : FX_COLOR.arcane, alpha: 0.85, screen: true, to: { x: target.x, y: target.y, pull: 1500 } });
        });
      }
      const heated = new Set<string>();
      for (const beat of e.beats) {
        ctx.at(Math.max(350, beat.at * e.durationMs), () => {
          for (const id of heated) if (id !== beat.nodeId) ctx.emit({ kind: 'node.heat', nodeId: id, label: e.labels[id] ?? id, level: 'cool', utilization: 0, reason: null });
          heated.clear();
          if (beat.nodeId && beat.pct >= 70) {
            heated.add(beat.nodeId);
            const u = beat.pct / 100;
            ctx.emit({ kind: 'node.heat', nodeId: beat.nodeId, label: e.labels[beat.nodeId] ?? beat.nodeId, level: u >= 1 ? 'saturated' : u >= 0.9 ? 'hot' : 'warm', utilization: u, reason: beat.pct >= 100 ? t('vfx.heat.why') : null, flag: true });
          }
          for (const id of beat.strikes) {
            ctx.stage.motion({ name: 'strike', nodeId: id });
            const node = ctx.stage.node(id);
            if (node) ctx.burst(ctx.quality === 'low' ? 8 : 16, { x: center(node).x, y: center(node).y, gy: -30, drag: 1.5, color: FX_COLOR.hot, sizeEnd: 2 }, { speed: [40, 140], ttl: [0.4, 0.8], size: [6, 10], jitter: node.box.w * 0.4 });
          }
        });
      }
      ctx.final(() => {
        ctx.ambient.setSurge(1);
        ctx.ambient.setFlow('wave', null);
      });
      ctx.until(e.durationMs);
      ctx.say(tReplace('vfx.wave.started', { n: e.round, rps: e.rps }), 'info', WAVE_TOPIC);
    },
    reduced(ctx, e) {
      for (const node of ctx.stage.nodes()) ctx.stage.setMark(node.id, 'wound', null, false);
      ctx.say(tReplace('vfx.wave.started', { n: e.round, rps: e.rps }), 'info', WAVE_TOPIC);
    },
  },

  'rogue.wave.fixed': {
    priority: 4,
    cost: 'M',
    play(ctx, e) {
      const node = ctx.stage.node(e.nodeId);
      ctx.stage.setMark(e.nodeId, 'heat', null, true);
      ctx.stage.setMark(e.nodeId, 'wound', null, true);
      ctx.ambient.setHeat(e.nodeId, 'cool', 0);
      if (node) {
        const c = center(node);
        ctx.stage.motion({ name: 'ring', at: c, world: true, radius: node.box.w * 0.85, tone: 'gold', ms: 600 });
        ctx.burst(ctx.quality === 'low' ? 10 : 22, { x: c.x, y: node.box.y + node.box.h * 0.4, gy: -40, drag: 1, wobble: 16, color: FX_COLOR.rare, sizeEnd: 2 }, { speed: [20, 80], ttl: [0.6, 1.1], size: [5, 9], angle: -Math.PI / 2, spread: 1.2, jitter: node.box.w * 0.35 });
      }
      ctx.until(900);
      unsayHeat(ctx, e.nodeId);
      ctx.say(e.text, 'good');
    },
    reduced(ctx, e) {
      ctx.stage.setMark(e.nodeId, 'heat', null, false);
      ctx.stage.setMark(e.nodeId, 'wound', null, false);
      unsayHeat(ctx, e.nodeId);
      ctx.say(e.text, 'good');
    },
  },

  'rogue.wave.strike': {
    priority: 3,
    cost: 'B',
    play(ctx, e) {
      for (const id of e.targets) {
        ctx.stage.motion({ name: 'strike', nodeId: id });
        const node = ctx.stage.node(id);
        if (node) ctx.burst(ctx.quality === 'low' ? 8 : 16, { x: center(node).x, y: center(node).y, gy: -30, drag: 1.5, color: FX_COLOR.hot, sizeEnd: 2 }, { speed: [40, 140], ttl: [0.4, 0.8], size: [6, 10], jitter: node.box.w * 0.4 });
      }
      ctx.until(700);
      ctx.say(tReplace('vfx.wave.strike', { name: e.name }), 'bad', WAVE_TOPIC);
    },
    reduced(ctx, e) {
      ctx.say(tReplace('vfx.wave.strike', { name: e.name }), 'bad', WAVE_TOPIC);
    },
  },

  'rogue.wave.peak': {
    priority: 2,
    cost: 'B',
    play(ctx, e) {
      ctx.ambient.setSurge(2);
      ctx.at(600, () => ctx.ambient.setSurge(1));
      ctx.final(() => ctx.ambient.setSurge(1));
      ctx.until(700);
      ctx.say(tReplace('vfx.wave.peak', { text: e.text }), 'info', WAVE_TOPIC);
    },
    reduced(ctx, e) {
      ctx.say(tReplace('vfx.wave.peak', { text: e.text }), 'info', WAVE_TOPIC);
    },
  },

  'rogue.wave.cleared': {
    priority: 3,
    cost: 'M',
    play(ctx, e) {
      ctx.cut('rogue.wave.started');
      const nodes = ctx.stage.nodes();
      ctx.stage.motion({ name: 'sweep', ms: 900 });
      const view = ctx.stage.viewport();
      const per = Math.max(2, Math.min(8, Math.floor((ctx.quality === 'low' ? 30 : 60) / Math.max(1, nodes.length))));
      for (const node of nodes) {
        const s = ctx.stage.toScreen(center(node));
        const delay = 300 + Math.max(0, Math.min(1, (s.x - view.x) / Math.max(1, view.w))) * 600;
        ctx.at(delay, () => {
          ctx.stage.setMark(node.id, 'heat', null, true);
          ctx.stage.setMark(node.id, 'wound', null, true);
          ctx.ambient.setHeat(node.id, 'cool', 0);
          ctx.burst(per, { x: center(node).x, y: node.box.y + node.box.h * 0.4, gy: -50, drag: 0.9, wobble: 20, color: FX_COLOR.rare, sizeEnd: 2 }, { speed: [10, 60], ttl: [0.9, 1.5], size: [6, 10], angle: -Math.PI / 2, spread: 0.8, jitter: node.box.w * 0.4 });
        });
      }
      const spoils = ctx.stage.anchor('spoils');
      if (spoils) ctx.at(400, () => ctx.stage.motion({ name: 'float-text', at: spoils, text: `+${e.points}`, tone: 'gold' }));
      ctx.final(() => {
        for (const node of nodes) {
          ctx.stage.setMark(node.id, 'heat', null, false);
          ctx.stage.setMark(node.id, 'wound', null, false);
          ctx.ambient.setHeat(node.id, 'cool', 0);
        }
      });
      ctx.until(1800);
      ctx.say(tReplace('vfx.wave.cleared', { n: e.round, points: e.points }), 'good', WAVE_TOPIC);
    },
    reduced(ctx, e) {
      ctx.cut('rogue.wave.started');
      for (const node of ctx.stage.nodes()) {
        ctx.stage.setMark(node.id, 'heat', null, false);
        ctx.stage.setMark(node.id, 'wound', null, false);
      }
      ctx.say(tReplace('vfx.wave.cleared', { n: e.round, points: e.points }), 'good', WAVE_TOPIC);
    },
  },

  'rogue.wave.wounded': {
    priority: 3,
    cost: 'B',
    play(ctx, e) {
      ctx.cut('rogue.wave.started');
      ctx.stage.motion({ name: 'vignette', tone: 'hot', ms: 600 });
      const integrity = ctx.stage.anchor('integrity');
      if (integrity) ctx.at(100, () => ctx.stage.motion({ name: 'float-text', at: integrity, text: `−${e.damage}`, tone: 'hot' }));
      const settle = (animate: boolean): void => {
        for (const node of ctx.stage.nodes()) {
          ctx.stage.setMark(node.id, 'heat', null, animate);
          ctx.ambient.setHeat(node.id, 'cool', 0);
        }
        if (e.culprit) ctx.stage.setMark(e.culprit, 'wound', { kind: 'wound', pct: e.pct }, animate);
      };
      let settled = false;
      ctx.at(300, () => {
        settled = true;
        settle(true);
        if (e.culprit) ctx.stage.motion({ name: 'strike', nodeId: e.culprit });
      });
      ctx.final(() => {
        if (!settled) settle(false);
      });
      ctx.until(900);
      ctx.say(woundWords(e), 'bad', WAVE_TOPIC);
    },
    reduced(ctx, e) {
      ctx.cut('rogue.wave.started');
      for (const node of ctx.stage.nodes()) ctx.stage.setMark(node.id, 'heat', null, false);
      if (e.culprit) ctx.stage.setMark(e.culprit, 'wound', { kind: 'wound', pct: e.pct }, false);
      ctx.say(woundWords(e), 'bad', WAVE_TOPIC);
    },
  },

  'rogue.run.broken': {
    priority: 6,
    cost: 'A',
    play(ctx, e) {
      ctx.stage.setBoardMark('ended', 'run', { kind: 'ended', result: 'broken' }, true);
      ctx.at(600, () => ctx.stage.motion({ name: 'seal-break', anchor: 'end-seal' }));
      const ash = ctx.quality === 'low' ? 30 : 70;
      for (let i = 0; i < ash; i++) ctx.at(800 + ctx.random() * 1800, () => ctx.spawn({ x: ctx.random() * window.innerWidth, y: -10, vy: 40 + ctx.random() * 50, wobble: 26, ttl: 2.6, size: 6 + ctx.random() * 6, color: FX_COLOR.dust, alpha: 0.5, matter: true, screen: true }));
      ctx.until(3000);
      ctx.say(tReplace('vfx.run.broken', { score: e.score }), 'bad');
    },
    reduced(ctx, e) {
      ctx.stage.setBoardMark('ended', 'run', { kind: 'ended', result: 'broken' }, false);
      ctx.say(tReplace('vfx.run.broken', { score: e.score }), 'bad');
    },
  },

  'rogue.run.victory': {
    priority: 6,
    cost: 'A',
    play(ctx, e) {
      ctx.stage.setBoardMark('ended', 'run', { kind: 'ended', result: 'victory' }, true);
      ctx.stage.motion({ name: 'stamp', anchor: 'end-seal' });
      const seal = ctx.stage.anchor('end-seal') ?? { x: window.innerWidth / 2, y: window.innerHeight / 3 };
      ctx.at(300, () => ctx.spawn({ x: seal.x, y: seal.y, ttl: 0.3, size: 420, sizeEnd: 520, color: FX_COLOR.gold, alpha: 0.45, screen: true }));
      ctx.at(400, () => ctx.burst(ctx.quality === 'low' ? 36 : 80, { x: seal.x, y: seal.y, gy: 120, drag: 1.1, color: FX_COLOR.rare, sizeEnd: 2, screen: true }, { speed: [120, 460], ttl: [0.9, 1.7], size: [6, 12] }));
      const rain = ctx.quality === 'low' ? 18 : 40;
      for (let i = 0; i < rain; i++) ctx.at(500 + ctx.random() * 2600, () => ctx.spawn({ x: ctx.random() * window.innerWidth, y: -10, vy: 70 + ctx.random() * 80, wobble: 30, ttl: 2.4, size: 6 + ctx.random() * 5, sizeEnd: 3, color: ctx.random() < 0.6 ? FX_COLOR.rare : FX_COLOR.gold, alpha: 0.9, screen: true }));
      ctx.until(3400);
      ctx.say(tReplace('vfx.run.victory', { score: e.score }), 'good');
    },
    reduced(ctx, e) {
      ctx.stage.setBoardMark('ended', 'run', { kind: 'ended', result: 'victory' }, false);
      ctx.say(tReplace('vfx.run.victory', { score: e.score }), 'good');
    },
  },

  'boss.entered': {
    priority: 5,
    cost: 'A',
    play(ctx, e) {
      const view = ctx.stage.viewport();
      ctx.stage.motion({ name: 'vignette', tone: 'dark', ms: 1200 });
      ctx.ambient.setSurge(3);
      for (let i = 1; i <= 10; i++) ctx.at(i * 180, () => ctx.ambient.setSurge(3 - (2 * i) / 10));
      ctx.final(() => ctx.ambient.setSurge(1));
      const mid = { x: view.x + view.w / 2, y: view.y + view.h / 2 };
      ctx.at(200, () => ctx.stage.motion({ name: 'ring', at: mid, world: false, radius: Math.min(view.w, view.h) * 0.45, tone: 'hot', ms: 900 }));
      const embers = ctx.quality === 'low' ? 30 : ctx.quality === 'medium' ? 60 : 90;
      for (let i = 0; i < embers; i++) {
        ctx.at(ctx.random() * 900, () => {
          const y = view.y + view.h + 10;
          ctx.spawn({ x: view.x + ctx.random() * view.w, y, vy: -(90 + ctx.random() * 140), wobble: 24, drag: 0.4, ttl: 1.6, size: 6 + ctx.random() * 6, sizeEnd: 2, color: ctx.random() < 0.5 ? FX_COLOR.curse : FX_COLOR.hot, alpha: 0.8, screen: true });
        });
      }
      ctx.until(1800);
      ctx.say(tReplace('vfx.boss.entered', { name: e.name, epithet: e.epithet }), 'bad', BOSS_TOPIC);
    },
    reduced(ctx, e) {
      ctx.say(tReplace('vfx.boss.entered', { name: e.name, epithet: e.epithet }), 'bad', BOSS_TOPIC);
    },
  },

  'boss.phase': {
    priority: 3,
    cost: 'B',
    play(ctx, e) {
      if (e.index > 0) {
        ctx.stage.motion({ name: 'vignette', tone: 'hot', ms: 600 });
        ctx.ambient.setSurge(1 + e.multiplier);
        ctx.at(700, () => ctx.ambient.setSurge(1));
        ctx.final(() => ctx.ambient.setSurge(1));
        ctx.until(700);
      }
      ctx.say(bossPhaseWords(e), 'info', BOSS_TOPIC);
    },
    reduced(ctx, e) {
      ctx.say(bossPhaseWords(e), 'info', BOSS_TOPIC);
    },
  },

  'boss.warning': {
    priority: 3,
    cost: 'B',
    play(ctx, e) {
      ctx.stage.motion({ name: 'vignette', tone: 'hot', ms: 400 });
      ctx.until(400);
      ctx.say(bossWarningWords(e), 'bad', BOSS_TOPIC);
    },
    reduced(ctx, e) {
      ctx.say(bossWarningWords(e), 'bad', BOSS_TOPIC);
    },
  },

  'boss.strain': {
    priority: 3,
    cost: 'B',
    play(ctx, e) {
      if (e.nodeId) ctx.stage.motion({ name: 'tremor', nodeId: e.nodeId });
      ctx.until(400);
      ctx.say(bossStrainWords(e), 'bad', BOSS_TOPIC);
    },
    reduced(ctx, e) {
      ctx.say(bossStrainWords(e), 'bad', BOSS_TOPIC);
    },
  },

  'boss.steady': {
    priority: 2,
    cost: 'B',
    play(ctx) {
      ctx.say(t('vfx.boss.steady'), 'good', BOSS_TOPIC);
    },
    reduced(ctx) {
      ctx.say(t('vfx.boss.steady'), 'good', BOSS_TOPIC);
    },
  },

  'boss.slain': {
    priority: 6,
    cost: 'A',
    play(ctx, e) {
      const view = ctx.stage.viewport();
      const top = { x: view.x + view.w / 2, y: view.y + 40 };
      ctx.stage.motion({ name: 'sweep', ms: 900 });
      ctx.at(150, () => ctx.spawn({ x: top.x, y: top.y, ttl: 0.3, size: 380, sizeEnd: 480, color: FX_COLOR.gold, alpha: 0.4, screen: true }));
      ctx.at(250, () => ctx.burst(ctx.quality === 'low' ? 30 : 70, { x: top.x, y: top.y, gy: 140, drag: 1.1, color: FX_COLOR.rare, sizeEnd: 2, screen: true }, { speed: [120, 420], ttl: [0.9, 1.6], size: [6, 12] }));
      for (const node of ctx.stage.nodes()) {
        ctx.at(400, () => ctx.burst(ctx.quality === 'low' ? 3 : 6, { x: center(node).x, y: node.box.y + node.box.h * 0.4, gy: -50, drag: 0.9, wobble: 20, color: FX_COLOR.rare, sizeEnd: 2 }, { speed: [10, 60], ttl: [0.9, 1.4], size: [6, 10], angle: -Math.PI / 2, spread: 0.8, jitter: node.box.w * 0.4 }));
      }
      ctx.until(2000);
      ctx.say(tReplace('vfx.boss.slain', { name: e.name }), 'good', BOSS_TOPIC);
    },
    reduced(ctx, e) {
      ctx.say(tReplace('vfx.boss.slain', { name: e.name }), 'good', BOSS_TOPIC);
    },
  },

  'boss.prevailed': {
    priority: 6,
    cost: 'A',
    play(ctx, e) {
      ctx.stage.motion({ name: 'vignette', tone: 'hot', ms: 1000 });
      if (e.nodeId) ctx.at(200, () => ctx.stage.motion({ name: 'strike', nodeId: e.nodeId! }));
      const ash = ctx.quality === 'low' ? 24 : 50;
      for (let i = 0; i < ash; i++) ctx.at(300 + ctx.random() * 1400, () => ctx.spawn({ x: ctx.random() * window.innerWidth, y: -10, vy: 40 + ctx.random() * 50, wobble: 26, ttl: 2.2, size: 6 + ctx.random() * 6, color: FX_COLOR.dust, alpha: 0.5, matter: true, screen: true }));
      ctx.until(2000);
      ctx.say(bossPrevailedWords(e), 'bad', BOSS_TOPIC);
    },
    reduced(ctx, e) {
      ctx.say(bossPrevailedWords(e), 'bad', BOSS_TOPIC);
    },
  },

  'mission.goal.met': {
    priority: 2,
    cost: 'B',
    play(ctx) {
      const at = ctx.stage.anchor('goal');
      if (!at) return;
      ctx.stage.motion({ name: 'ring', at, world: false, radius: 46, tone: 'arcane', ms: 600 });
      ctx.burst(ctx.quality === 'low' ? 4 : 8, { x: at.x, y: at.y, drag: 2, color: FX_COLOR.ok, sizeEnd: 2, screen: true }, { speed: [60, 180], ttl: [0.4, 0.7], size: [6, 9] });
      ctx.until(700);
    },
    reduced() {
      /* the goal notice and the counter already say it (mission-celebration) */
    },
  },

  'mission.objective.met': {
    priority: 2,
    cost: 'B',
    play(ctx) {
      const at = ctx.stage.anchor('submit');
      if (!at) return;
      ctx.stage.motion({ name: 'ring', at, world: false, radius: 70, tone: 'gold', ms: 600 });
      ctx.burst(ctx.quality === 'low' ? 8 : 16, { x: at.x, y: at.y, gy: -40, drag: 1.6, color: FX_COLOR.rare, sizeEnd: 2, screen: true }, { speed: [50, 200], ttl: [0.5, 0.9], size: [6, 10] });
      ctx.until(700);
    },
    reduced() {
      /* "Pronto para Submeter" is in the notice */
    },
  },

  'mission.victory': {
    priority: 6,
    cost: 'A',
    play(ctx) {
      ctx.stage.motion({ name: 'stamp', anchor: 'victory-seal' });
      ctx.at(250, () => ctx.stage.motion({ name: 'sweep', ms: 900, anchor: 'victory' }));
      const seal = ctx.stage.anchor('victory-seal') ?? { x: window.innerWidth / 2, y: window.innerHeight / 4 };
      ctx.at(300, () => ctx.spawn({ x: seal.x, y: seal.y, ttl: 0.3, size: 360, sizeEnd: 460, color: FX_COLOR.gold, alpha: 0.4, screen: true }));
      ctx.at(400, () => ctx.burst(ctx.quality === 'low' ? 30 : 70, { x: seal.x, y: seal.y, gy: 120, drag: 1.1, color: FX_COLOR.rare, sizeEnd: 2, screen: true }, { speed: [120, 420], ttl: [0.9, 1.6], size: [6, 12] }));
      const rain = ctx.quality === 'low' ? 14 : 32;
      for (let i = 0; i < rain; i++) ctx.at(500 + ctx.random() * 2200, () => ctx.spawn({ x: ctx.random() * window.innerWidth, y: -10, vy: 70 + ctx.random() * 80, wobble: 30, ttl: 2.4, size: 6 + ctx.random() * 5, sizeEnd: 3, color: ctx.random() < 0.6 ? FX_COLOR.rare : FX_COLOR.arcaneHi, alpha: 0.9, screen: true }));
      ctx.until(3000);
    },
    reduced() {
      /* the victory screen shows everything at once */
    },
  },

  'mission.loot': {
    priority: 2,
    cost: 'B',
    play(ctx, e) {
      const at = ctx.stage.anchor('loot', e.item);
      if (!at) return;
      const gold = e.rarity === 'unique' || e.rarity === 'rare';
      ctx.stage.motion({ name: 'ring', at, world: false, radius: 30, tone: gold ? 'gold' : 'arcane', ms: 500 });
      ctx.burst(ctx.quality === 'low' ? 5 : 10, { x: at.x, y: at.y, drag: 2, color: RARITY_COLOR[e.rarity], sizeEnd: 2, screen: true }, { speed: [50, 170], ttl: [0.4, 0.7], size: [5, 9] });
      ctx.until(600);
    },
    reduced() {
      /* the item is already on the list */
    },
  },

  'progress.xp': {
    priority: 2,
    cost: 'B',
    play(ctx, e) {
      if (e.gained <= 0) return;
      ctx.stage.motion({ name: 'glow', anchor: 'xp' });
      const at = ctx.stage.anchor('xp');
      if (!at) return;
      for (let i = 0; i < (ctx.quality === 'low' ? 6 : 12); i++) ctx.at(i * 60, () => ctx.spawn({ x: at.x + (ctx.random() - 0.5) * 30, y: at.y, vx: (ctx.random() - 0.5) * 40, vy: -30 - ctx.random() * 50, drag: 1.4, ttl: 0.7, size: 8, sizeEnd: 2, color: FX_COLOR.arcaneHi, screen: true }));
      ctx.until(800);
    },
    reduced() {
      /* the number and the bar are already at their final value */
    },
  },

  'progress.levelup': {
    priority: 3,
    cost: 'B',
    play(ctx) {
      const at = ctx.stage.anchor('levelup');
      if (!at) return;
      ctx.stage.motion({ name: 'ring', at, world: false, radius: 80, tone: 'gold', ms: 600 });
      ctx.burst(ctx.quality === 'low' ? 10 : 22, { x: at.x, y: at.y, gy: 60, drag: 1.5, color: FX_COLOR.rare, sizeEnd: 2, screen: true }, { speed: [80, 260], ttl: [0.6, 1], size: [6, 11] });
      ctx.until(700);
    },
    reduced() {
      /* DESIGN §A.6: no glow; the notice "Subiu de nível" stays */
    },
  },

  'progress.achievement': {
    priority: 2,
    cost: 'B',
    play(ctx) {
      const at = ctx.stage.anchor('achievement');
      if (!at) return;
      ctx.at(200, () => ctx.burst(6, { x: at.x, y: at.y, drag: 2, color: FX_COLOR.gold, sizeEnd: 2, screen: true }, { speed: [60, 160], ttl: [0.5, 0.8], size: [6, 9] }));
      ctx.until(800);
    },
    reduced() {
      /* name and description are on the result page */
    },
  },
};

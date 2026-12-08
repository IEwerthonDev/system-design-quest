import { createHeatTracker } from './adapters/simulation-fx';
import { fxKey, type FxEvent, type HeatLevel } from './fx-events';
import { createParticlePool, SPRITE_STRIDE, type ParticlePool, type ParticleSpec, type Rgb, type SpriteBuffer } from './particle-pool';
import { createFrameGovernor, lowerQuality, QUALITY_BUDGET, type FxQuality, type QualityBudget } from './quality';
import { RECIPES } from './recipes';
import type { FxStage } from './stage';

export interface FxTestState {
  quality: FxQuality;
  reduced: boolean;
  /** Keys of the recipes still playing. */
  active: string[];
  /** Key of the last event handled. */
  last: string | null;
  particles: number;
  /** Last status-line text. */
  announced: string | null;
  running: boolean;
  /** Events handled since mount. */
  count: number;
}

export interface FrameScheduler {
  request(cb: (now: number) => void): number;
  cancel(handle: number): void;
}

export interface DirectorOptions {
  stage: FxStage;
  quality: FxQuality;
  reduced: () => boolean;
  /** Injected clock (ms): tests move time by hand. */
  now?: () => number;
  /** Without a scheduler the owner calls `tick()` (tests). */
  frame?: FrameScheduler | null;
  random?: () => number;
  sound?: (event: FxEvent) => void;
  onState?: (state: FxTestState) => void;
  capacity?: number;
  /** Steps the quality down when frames stay slow (off when the player fixed a level). */
  adaptive?: () => boolean;
}

export interface Ambient {
  /** Traffic packets on the edges: the simulation, or a wave of the Ultimato. */
  setFlow(source: 'sim' | 'wave', flow: { edgeRps: Record<string, number> | number; refused?: Record<string, number> } | null): void;
  /** Multiplies packet density for a moment (the horde arriving). */
  setSurge(factor: number): void;
  setHeat(nodeId: string, level: HeatLevel, utilization: number): void;
}

export interface RecipeCtx {
  readonly stage: FxStage;
  readonly quality: FxQuality;
  readonly budget: QualityBudget;
  readonly ambient: Ambient;
  random(): number;
  /** Runs `fn` this many ms after the recipe started. */
  at(ms: number, fn: () => void): void;
  /** Runs once when the recipe ends, is replaced or is skipped: persistent state goes here. */
  final(fn: () => void): void;
  /** Keeps the recipe alive until `ms` (default: its last task). */
  until(ms: number): void;
  spawn(spec: ParticleSpec): void;
  burst(n: number, base: Omit<ParticleSpec, 'vx' | 'vy' | 'ttl' | 'size'>, o: BurstOptions): void;
  /** `topic`: a newer line of the same topic replaces this one while it still waits on the status line. */
  say(text: string, tone?: 'info' | 'good' | 'bad', topic?: string): void;
  /** Takes back a line said earlier that is no longer true. */
  unsay(text: string): void;
  /** Follow-up event (a wave beat heating a node). */
  emit(event: FxEvent): void;
  /** Ends, at their final state, the recipes whose key starts with `prefix` (the wave was skipped). */
  cut(prefix: string): void;
}

export interface BurstOptions {
  speed: [number, number];
  ttl: [number, number];
  size: [number, number];
  /** Radians; with `spread` the burst is a cone, without it a full circle. */
  angle?: number;
  spread?: number;
  jitter?: number;
}

export interface Recipe<E extends FxEvent = FxEvent> {
  /** Higher wins when the big-effect limit is hit: end of run > fall > curse > wave > summon > heat. */
  priority: number;
  /** A = big (more than 80 particles or a filter); at most 4 alive. */
  cost: 'B' | 'M' | 'A';
  play(ctx: RecipeCtx, event: E): void;
  /** Movimento reduzido: no particle, no displacement; the final state and the words. */
  reduced(ctx: RecipeCtx, event: E): void;
}

interface Run {
  key: string;
  priority: number;
  big: boolean;
  start: number;
  end: number;
  tasks: { at: number; fn: () => void }[];
  finals: (() => void)[];
  tag: number;
}

export interface EffectsDirector {
  emit(event: FxEvent): void;
  /** One frame: due tasks, particles, ambient, render. Called by the frame loop (or by tests). */
  tick(): void;
  /** Hidden tab or covered canvas: the loop stops and timed recipes jump to their final state. */
  setPaused(paused: boolean): void;
  setQuality(quality: FxQuality): void;
  /** "Reduzir movimento" flipped: running recipes jump to the end, particles go. */
  refreshMotion(): void;
  state(): FxTestState;
  pool(): ParticlePool;
  destroy(): void;
}

export const MAX_BIG_RECIPES = 4;
/** A node losing requests shows the loss again this often while the horde runs. */
export const DAMAGE_EVERY_MS = 1400;
/** At most this many nodes float damage at once (the ones losing the most). */
const DAMAGE_NODES = 3;
const BATCH_MIN = 3;
const BATCH_STAGGER_MS = 40;
const BATCH_MAX_MS = 400;
const PACKET: Rgb = [0.886, 0.788, 0.969];
const PACKET_ERR: Rgb = [1, 0.353, 0.431];
const EMBER: Rgb = [1, 0.624, 0.263];
const SMOKE: Rgb = [0.6, 0.561, 0.651];

export function createEffectsDirector(options: DirectorOptions): EffectsDirector {
  const { stage } = options;
  const now = options.now ?? (() => performance.now());
  const random = options.random ?? Math.random;
  const frame = options.frame === undefined ? defaultFrame() : options.frame;
  const pool = createParticlePool(options.capacity ?? QUALITY_BUDGET.high.particles, random);
  const governor = createFrameGovernor();
  const tracker = createHeatTracker();
  const sprites: SpriteBuffer = { data: new Float32Array((pool.capacity + QUALITY_BUDGET.high.packets * 3) * SPRITE_STRIDE), count: 0 };

  let quality = options.quality;
  let runs: Run[] = [];
  let summons: Extract<FxEvent, { kind: 'node.summoned' }>[] = [];
  let last: string | null = null;
  let announced: string | null = null;
  let count = 0;
  let handle: number | null = null;
  let paused = false;
  let lastTick = now();
  let tagSeq = 1;
  let destroyed = false;
  let simRunning = false;
  let ticking = false;

  const flows: Record<'sim' | 'wave', { edgeRps: Record<string, number> | number; refused: Record<string, number> } | null> = { sim: null, wave: null };
  let surge = 1;
  const heat = new Map<string, { level: HeatLevel; utilization: number; ember: number; smoke: number; tremor: number }>();
  const wounds = new Map<string, { dropped: number; clock: number }>();
  let flowClock = 0;

  const budget = (): QualityBudget => QUALITY_BUDGET[quality];
  const reduced = (): boolean => quality === 'off' || options.reduced();
  pool.setLimit(budget().particles);
  stage.setQuality(budget().dpr);

  const state = (): FxTestState => ({ quality, reduced: reduced(), active: runs.map((r) => r.key), last, particles: pool.alive, announced, running: handle !== null || ticking, count });
  const publish = (): void => options.onState?.(state());

  const flowing = (): boolean => !reduced() && (flows.sim !== null || flows.wave !== null);
  const busy = (): boolean =>
    runs.length > 0 || pool.alive > 0 || summons.length > 0 || flowing() || (!reduced() && (wounds.size > 0 || [...heat.values()].some((h) => h.level !== 'cool')));

  const wake = (): void => {
    if (destroyed || paused || handle !== null || !frame || !busy()) return;
    lastTick = now();
    handle = frame.request(loop);
  };
  const loop = (): void => {
    handle = null;
    ticking = true;
    try {
      tick();
    } finally {
      ticking = false;
    }
    wake();
    if (handle === null) publish();
  };

  const ambient: Ambient = {
    setFlow(source, flow) {
      flows[source] = flow ? { edgeRps: flow.edgeRps, refused: flow.refused ?? {} } : null;
      stage.setPackets(flowing());
      wake();
    },
    setSurge(factor) {
      surge = factor;
    },
    setHeat(nodeId, level, utilization) {
      if (level === 'cool') heat.delete(nodeId);
      else heat.set(nodeId, { ember: 0, smoke: 0, tremor: 600, ...heat.get(nodeId), level, utilization });
      wake();
    },
  };

  const finish = (run: Run): void => {
    run.tasks = [];
    for (const fn of run.finals.splice(0)) fn();
  };

  const makeCtx = (run: Run, still: boolean): RecipeCtx => {
    const quiet: FxStage = still ? { ...stageMethods(stage), motion: () => undefined } : stage;
    const spawn = (spec: ParticleSpec): void => {
      if (!still) pool.spawn(spec, run.tag);
    };
    return {
      stage: quiet,
      quality,
      budget: budget(),
      ambient,
      random,
      at: (ms, fn) => {
        run.tasks.push({ at: run.start + ms, fn });
        run.end = Math.max(run.end, run.start + ms);
      },
      final: (fn) => void run.finals.push(fn),
      until: (ms) => {
        run.end = Math.max(run.end, run.start + ms);
      },
      spawn,
      burst: (n, base, o) => {
        for (let i = 0; i < n; i++) {
          const a = o.angle != null ? o.angle + (random() * 2 - 1) * (o.spread ?? 0) : random() * Math.PI * 2;
          const v = o.speed[0] + random() * (o.speed[1] - o.speed[0]);
          const j = o.jitter ?? 0;
          spawn({ ...base, x: base.x + (random() * 2 - 1) * j, y: base.y + (random() * 2 - 1) * j, vx: Math.cos(a) * v, vy: Math.sin(a) * v, ttl: o.ttl[0] + random() * (o.ttl[1] - o.ttl[0]), size: o.size[0] + random() * (o.size[1] - o.size[0]) });
        }
      },
      say: (text, tone = 'info', topic) => {
        announced = text;
        stage.announce(text, tone, topic);
      },
      unsay: (text) => stage.retract(text),
      emit: (event) => emit(event),
      cut: (prefix) => {
        const hit = runs.filter((r) => r !== run && r.key.startsWith(prefix));
        if (hit.length === 0) return;
        runs = runs.filter((r) => !hit.includes(r));
        for (const r of hit) finish(r);
      },
    };
  };

  const start = (event: FxEvent, forceStill = false, batchDelay: number | null = null): void => {
    const recipe = RECIPES[event.kind] as Recipe | undefined;
    if (!recipe) return;
    const key = fxKey(event);
    const same = runs.find((r) => r.key === key);
    if (same) {
      finish(same);
      runs = runs.filter((r) => r !== same);
    }
    let still = forceStill || reduced() || paused;
    if (!still && recipe.cost === 'A') {
      const big = runs.filter((r) => r.big);
      if (big.length >= MAX_BIG_RECIPES) {
        const weakest = big.reduce((a, b) => (b.priority < a.priority ? b : a));
        if (weakest.priority < recipe.priority) {
          finish(weakest);
          runs = runs.filter((r) => r !== weakest);
        } else still = true;
      }
    }
    const t = now();
    const run: Run = { key, priority: recipe.priority, big: recipe.cost === 'A' && !still, start: t, end: t, tasks: [], finals: [], tag: tagSeq++ };
    const ctx = makeCtx(run, still);
    if (batchDelay !== null && !still && event.kind === 'node.summoned') {
      ctx.stage.motion({ name: 'materialize', nodeId: event.nodeId, delayMs: batchDelay });
      ctx.until(batchDelay + 300);
    } else if (still) recipe.reduced(ctx, event);
    else recipe.play(ctx, event);
    if (run.tasks.length === 0 && run.end <= t) finish(run);
    else runs.push(run);
  };

  const flushSummons = (): void => {
    if (summons.length === 0) return;
    const batch = summons;
    summons = [];
    if (batch.length < BATCH_MIN) {
      for (const e of batch) start(e);
      return;
    }
    const step = Math.min(BATCH_STAGGER_MS, BATCH_MAX_MS / batch.length);
    batch.forEach((e, i) => start(e, false, Math.round(i * step)));
  };

  function emit(event: FxEvent): void {
    if (destroyed) return;
    if (event.kind === 'sim.tick') {
      const refused: Record<string, number> = {};
      for (const n of event.nodes) refused[n.id] = n.refused;
      if (!simRunning) {
        simRunning = true;
        emit({ kind: 'sim.started' });
      }
      ambient.setFlow('sim', { edgeRps: event.edgeRps, refused });
      for (const e of tracker.diff(event.nodes)) emit(e);
      return;
    }
    if (event.kind === 'sim.stopped') {
      if (!simRunning && flows.sim === null) return;
      simRunning = false;
      ambient.setFlow('sim', null);
      for (const e of tracker.reset()) emit(e);
    }
    last = fxKey(event);
    count += 1;
    options.sound?.(event);
    if (event.kind === 'node.queue') trackWound(event.nodeId, event.depth);
    if (event.kind === 'node.summoned') {
      summons.push(event);
      if (paused) flushSummons();
    } else start(event);
    publish();
    wake();
  }

  const packets = (dt: number): void => {
    const b = budget();
    const all = stage.edges();
    if (all.length === 0 || b.packets === 0) return;
    const prev = flowClock;
    flowClock += dt;
    const perEdgeMax = quality === 'low' ? 2 : 6;
    const wants = all.map((edge) => {
      let rps = 0;
      let refused = 0;
      for (const f of [flows.sim, flows.wave]) {
        if (!f) continue;
        rps = Math.max(rps, typeof f.edgeRps === 'number' ? f.edgeRps : (f.edgeRps[edge.id] ?? 0));
        refused = Math.max(refused, f.refused[edge.to] ?? 0);
      }
      const want = rps > 0 ? Math.max(1, Math.min(perEdgeMax, Math.round(Math.log10(rps)))) * surge : 0;
      return { edge, want, refused };
    });
    const total = wants.reduce((sum, w) => sum + w.want, 0);
    if (total === 0) return;
    /* over the quota a packet weighs more (bigger) instead of there being more of them */
    const squeeze = Math.min(1, b.packets / (total * 3));
    const weight = squeeze < 1 ? Math.min(1.8, 1 / Math.sqrt(squeeze)) : 1;
    for (const { edge, want, refused } of wants) {
      const n = Math.max(want > 0 ? 1 : 0, Math.round(want * squeeze));
      const bad = refused > 0.02 ? Math.max(1, Math.round(n * Math.min(1, refused))) : 0;
      for (let k = 0; k < n; k++) {
        const speed = 0.42;
        const u = (flowClock * speed + k / n) % 1;
        const err = k < bad;
        const c = err ? PACKET_ERR : PACKET;
        const [x, y] = along(edge.points, u);
        push(x, y, 13 * weight, c, 0.95);
        const [tx, ty] = along(edge.points, Math.max(0, u - 0.035));
        push(tx, ty, 9 * weight, c, 0.45);
        const [ux, uy] = along(edge.points, Math.max(0, u - 0.07));
        push(ux, uy, 6 * weight, c, 0.22);
        if (err && (prev * speed + k / n) % 1 > u) {
          const [ex, ey] = along(edge.points, 1);
          for (let i = 0; i < 3; i++) pool.spawn({ x: ex, y: ey, vx: (random() - 0.5) * 60, vy: (random() - 0.5) * 60, drag: 2.5, ttl: 0.35, size: 6, sizeEnd: 2, color: PACKET_ERR, alpha: 0.9 });
        }
      }
    }
  };

  const push = (x: number, y: number, size: number, c: Rgb, a: number): void => {
    const max = Math.floor(sprites.data.length / SPRITE_STRIDE);
    if (sprites.count >= max) return;
    const o = sprites.count++ * SPRITE_STRIDE;
    sprites.data[o] = x;
    sprites.data[o + 1] = y;
    sprites.data[o + 2] = size;
    sprites.data[o + 3] = c[0];
    sprites.data[o + 4] = c[1];
    sprites.data[o + 5] = c[2];
    sprites.data[o + 6] = a;
    sprites.data[o + 7] = 1;
    sprites.data[o + 8] = 0;
  };

  function trackWound(nodeId: string, dropped: number): void {
    if (dropped <= 0) {
      wounds.delete(nodeId);
      return;
    }
    const known = wounds.get(nodeId);
    wounds.set(nodeId, { dropped, clock: known?.clock ?? 0 });
    if (!known && !reduced()) emit({ kind: 'node.damage', nodeId, dropped });
  }

  const woundAmbient = (dtMs: number): void => {
    if (wounds.size === 0 || !simRunning) return;
    const worst = [...wounds.entries()].sort((a, z) => z[1].dropped - a[1].dropped).slice(0, DAMAGE_NODES);
    for (const [id, w] of worst) {
      w.clock += dtMs;
      if (w.clock < DAMAGE_EVERY_MS) continue;
      w.clock = 0;
      emit({ kind: 'node.damage', nodeId: id, dropped: w.dropped });
    }
  };

  const heatAmbient = (dtMs: number): void => {
    if (heat.size === 0) return;
    const b = budget();
    const ranked = [...heat.entries()].sort((a, z) => z[1].utilization - a[1].utilization);
    ranked.forEach(([id, h], rank) => {
      const node = stage.node(id);
      if (!node) return;
      const { x, y, w, h: height } = node.box;
      if (h.level === 'warm') {
        h.ember += dtMs;
        if (h.ember >= 600) {
          h.ember = 0;
          pool.spawn({ x: x + random() * w, y: y + height, vy: -40 - random() * 30, gy: -20, drag: 0.6, wobble: 14, ttl: 1.1, size: 5, sizeEnd: 1, color: EMBER, alpha: 0.9 });
        }
        return;
      }
      if (rank < b.smokeNodes) {
        h.smoke += dtMs;
        const every = h.level === 'saturated' ? 70 : 130;
        while (h.smoke >= every) {
          h.smoke -= every;
          pool.spawn({ x: x + random() * w, y: y + random() * 6, vy: -22 - random() * 12, drag: 0.4, wobble: 10, ttl: 1.6, size: 12, sizeEnd: 30, color: SMOKE, alpha: 0.22, matter: true });
          if (random() < 0.3) pool.spawn({ x: x + random() * w, y: y + height, vy: -50 - random() * 40, gy: -20, drag: 0.6, wobble: 16, ttl: 1, size: 5, sizeEnd: 1, color: h.level === 'saturated' ? PACKET_ERR : EMBER, alpha: 0.95 });
        }
      }
      if (rank === 0 && h.level === 'saturated' && b.tremor) {
        h.tremor += dtMs;
        if (h.tremor >= 2400) {
          h.tremor = 0;
          stage.motion({ name: 'tremor', nodeId: id });
        }
      }
    });
  };

  function tick(): void {
    if (destroyed || paused) return;
    const t = now();
    const dtMs = Math.max(0, Math.min(100, t - lastTick));
    lastTick = t;
    flushSummons();
    for (const run of runs) {
      if (run.tasks.length === 0) continue;
      const due = run.tasks.filter((task) => task.at <= t).sort((a, b) => a.at - b.at);
      run.tasks = run.tasks.filter((task) => task.at > t);
      for (const task of due) task.fn();
    }
    const done = runs.filter((r) => r.tasks.length === 0 && r.end <= t);
    if (done.length > 0) {
      runs = runs.filter((r) => !done.includes(r));
      for (const r of done) finish(r);
    }
    const still = reduced();
    sprites.count = 0;
    if (!still) {
      if (flowing()) packets(dtMs / 1000);
      heatAmbient(dtMs);
      woundAmbient(dtMs);
    }
    pool.update(dtMs / 1000);
    pool.write(sprites);
    stage.render(sprites);
    if (frame && dtMs > 0 && governor.sample(dtMs) && quality !== 'off' && quality !== 'low' && (options.adaptive?.() ?? true)) setQuality(lowerQuality(quality));
    publish();
  }

  function setQuality(next: FxQuality): void {
    quality = next;
    pool.setLimit(budget().particles);
    stage.setQuality(budget().dpr);
    governor.reset();
    refreshMotion();
  }

  function refreshMotion(): void {
    if (reduced()) {
      for (const run of runs) finish(run);
      runs = [];
      pool.clear();
      sprites.count = 0;
      stage.render(sprites);
    }
    stage.setPackets(flowing());
    publish();
    wake();
  }

  publish();

  return {
    emit,
    tick,
    setPaused(next) {
      if (next === paused) return;
      paused = next;
      if (paused) {
        if (handle !== null && frame) frame.cancel(handle);
        handle = null;
        for (const run of runs) finish(run);
        runs = [];
        pool.clear();
      } else {
        lastTick = now();
        wake();
      }
      publish();
    },
    setQuality,
    refreshMotion,
    state,
    pool: () => pool,
    destroy() {
      destroyed = true;
      if (handle !== null && frame) frame.cancel(handle);
      handle = null;
      for (const run of runs) finish(run);
      runs = [];
      pool.clear();
    },
  };
}

function defaultFrame(): FrameScheduler | null {
  if (typeof requestAnimationFrame !== 'function') return null;
  return { request: (cb) => requestAnimationFrame(cb), cancel: (h) => cancelAnimationFrame(h) };
}

/** Object spread drops prototype methods; stages are plain objects, but bind anyway so a class works too. */
function stageMethods(stage: FxStage): FxStage {
  const out = {} as Record<string, unknown>;
  for (const key of Object.keys(stage) as (keyof FxStage)[]) {
    const v = stage[key];
    out[key] = typeof v === 'function' ? (v as (...args: unknown[]) => unknown).bind(stage) : v;
  }
  return out as unknown as FxStage;
}

/** Point at `u` (0–1) of a polyline stored as x0, y0, x1, y1… */
export function along(points: Float32Array, u: number): [number, number] {
  const segs = points.length / 2 - 1;
  if (segs < 1) return [points[0] ?? 0, points[1] ?? 0];
  const f = Math.max(0, Math.min(1, u)) * segs;
  const i = Math.min(segs - 1, Math.floor(f));
  const k = f - i;
  const o = i * 2;
  return [points[o]! + (points[o + 2]! - points[o]!) * k, points[o + 1]! + (points[o + 3]! - points[o + 1]!) * k];
}

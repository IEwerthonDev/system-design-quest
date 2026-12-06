export type Rgb = readonly [number, number, number];

export interface ParticleSpec {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  /** Gravity on y (px/s²); negative rises. */
  gy?: number;
  drag?: number;
  /** Seconds to live. */
  ttl: number;
  size: number;
  /** Size at the end of life (defaults to `size`). */
  sizeEnd?: number;
  color: Rgb;
  alpha?: number;
  /** Matter (smoke, ash, dust: normal blend) instead of light (additive). */
  matter?: boolean;
  /** Screen pixels instead of world units (cards and HUD live outside the canvas world). */
  screen?: boolean;
  /** Sideways wobble in px/s. */
  wobble?: number;
  /** Homing target: the particle is pulled there and dies on arrival. */
  to?: { x: number; y: number; pull: number };
}

/** Draw list handed to the layer: 9 floats per sprite (x, y, size, r, g, b, alpha, light, screen). */
export const SPRITE_STRIDE = 9;

export interface SpriteBuffer {
  data: Float32Array;
  count: number;
}

export interface ParticlePool {
  readonly capacity: number;
  readonly alive: number;
  /** Ceiling in force (quality level); spawns above it recycle, never allocate. */
  setLimit(limit: number): void;
  limit(): number;
  spawn(spec: ParticleSpec, tag?: number): void;
  update(dtSeconds: number): void;
  clear(): void;
  /** Appends the live particles to `out`; returns how many were written. */
  write(out: SpriteBuffer): number;
  /** Typed-array identity, for the zero-allocation test. */
  buffers(): Float32Array[];
}

const FIELDS = ['x', 'y', 'vx', 'vy', 'gy', 'drag', 'life', 'ttl', 's0', 's1', 'r', 'g', 'b', 'a', 'light', 'screen', 'tx', 'ty', 'pull', 'wob', 'ph', 'tag'] as const;
type Field = (typeof FIELDS)[number];

/**
 * Fixed-size typed arrays with the live particles packed at the front (VFX.md §3.4). At the ceiling a spawn
 * replaces the oldest particle of the same recipe (tag), else the oldest of all.
 */
export function createParticlePool(capacity: number, random: () => number = Math.random): ParticlePool {
  const f = Object.fromEntries(FIELDS.map((name) => [name, new Float32Array(capacity)])) as Record<Field, Float32Array>;
  let n = 0;
  let cap = capacity;

  const kill = (i: number): void => {
    const j = --n;
    if (i !== j) for (const name of FIELDS) f[name][i] = f[name][j]!;
  };

  const victim = (tag: number): number => {
    let best = -1;
    let bestAge = -1;
    let any = 0;
    let anyAge = -1;
    for (let i = 0; i < n; i++) {
      const age = f.life[i]! / f.ttl[i]!;
      if (age > anyAge) {
        anyAge = age;
        any = i;
      }
      if (f.tag[i] === tag && age > bestAge) {
        bestAge = age;
        best = i;
      }
    }
    return best >= 0 ? best : any;
  };

  return {
    capacity,
    get alive() {
      return n;
    },
    setLimit(limit) {
      cap = Math.max(0, Math.min(capacity, Math.floor(limit)));
      if (n > cap) n = cap;
    },
    limit: () => cap,
    spawn(spec, tag = 0) {
      if (cap === 0) return;
      const i = n < cap ? n++ : victim(tag);
      f.x[i] = spec.x;
      f.y[i] = spec.y;
      f.vx[i] = spec.vx ?? 0;
      f.vy[i] = spec.vy ?? 0;
      f.gy[i] = spec.gy ?? 0;
      f.drag[i] = spec.drag ?? 0;
      f.life[i] = 0;
      f.ttl[i] = Math.max(0.01, spec.ttl);
      f.s0[i] = spec.size;
      f.s1[i] = spec.sizeEnd ?? spec.size;
      f.r[i] = spec.color[0];
      f.g[i] = spec.color[1];
      f.b[i] = spec.color[2];
      f.a[i] = spec.alpha ?? 1;
      f.light[i] = spec.matter ? 0 : 1;
      f.screen[i] = spec.screen ? 1 : 0;
      f.tx[i] = spec.to?.x ?? 0;
      f.ty[i] = spec.to?.y ?? 0;
      f.pull[i] = spec.to?.pull ?? 0;
      f.wob[i] = spec.wobble ?? 0;
      f.ph[i] = random() * 6.283;
      f.tag[i] = tag;
    },
    update(dt) {
      for (let i = 0; i < n; i++) {
        f.life[i]! += dt;
        if (f.life[i]! >= f.ttl[i]!) {
          kill(i--);
          continue;
        }
        if (f.pull[i]! > 0) {
          const dx = f.tx[i]! - f.x[i]!;
          const dy = f.ty[i]! - f.y[i]!;
          const d = Math.hypot(dx, dy);
          if (d < 10) {
            kill(i--);
            continue;
          }
          f.vx[i]! += (dx / d) * f.pull[i]! * dt;
          f.vy[i]! += (dy / d) * f.pull[i]! * dt;
        }
        f.vy[i]! += f.gy[i]! * dt;
        const k = Math.exp(-f.drag[i]! * dt);
        f.vx[i]! *= k;
        f.vy[i]! *= k;
        f.x[i]! += f.vx[i]! * dt + (f.wob[i]! ? Math.sin(f.life[i]! * 3 + f.ph[i]!) * f.wob[i]! * dt : 0);
        f.y[i]! += f.vy[i]! * dt;
      }
    },
    clear() {
      n = 0;
    },
    write(out) {
      let written = 0;
      const max = Math.floor(out.data.length / SPRITE_STRIDE);
      for (let i = 0; i < n && out.count < max; i++) {
        const p = f.life[i]! / f.ttl[i]!;
        const fade = p < 0.12 ? p / 0.12 : 1 - Math.max(0, (p - 0.55) / 0.45);
        const o = out.count * SPRITE_STRIDE;
        out.data[o] = f.x[i]!;
        out.data[o + 1] = f.y[i]!;
        out.data[o + 2] = f.s0[i]! + (f.s1[i]! - f.s0[i]!) * p;
        out.data[o + 3] = f.r[i]!;
        out.data[o + 4] = f.g[i]!;
        out.data[o + 5] = f.b[i]!;
        out.data[o + 6] = f.a[i]! * fade;
        out.data[o + 7] = f.light[i]!;
        out.data[o + 8] = f.screen[i]!;
        out.count++;
        written++;
      }
      return written;
    },
    buffers: () => FIELDS.map((name) => f[name]),
  };
}

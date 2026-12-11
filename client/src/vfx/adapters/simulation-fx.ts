import type { FxEvent, HeatLevel, SimNodeLoad } from '../fx-events';

/** Enter at 70 / 90 / 100 %, leave warm at 65 % and hot at 85 %, so a node on the edge does not flicker. */
export function heatLevel(utilization: number, previous: HeatLevel): HeatLevel {
  const wasHot = previous === 'hot' || previous === 'saturated';
  if (utilization >= 1) return 'saturated';
  if (utilization >= 0.9 || (wasHot && utilization >= 0.85)) return 'hot';
  if (utilization >= 0.7 || (previous !== 'cool' && utilization >= 0.65)) return 'warm';
  return 'cool';
}

export interface HeatTracker {
  /** Compares the simulation snapshot with the last one and returns what changed, as effect events. */
  diff(nodes: readonly SimNodeLoad[]): FxEvent[];
  /** Simulation stopped: every node cools. */
  reset(): FxEvent[];
}

interface Seen {
  level: HeatLevel;
  pct: number;
  dropped: number;
  down: boolean;
  label: string;
}

export function createHeatTracker(): HeatTracker {
  const seen = new Map<string, Seen>();
  return {
    diff(nodes) {
      const out: FxEvent[] = [];
      const alive = new Set<string>();
      for (const n of nodes) {
        alive.add(n.id);
        const prev = seen.get(n.id) ?? { level: 'cool' as HeatLevel, pct: 0, dropped: 0, down: false, label: n.label };
        const level = n.down ? 'cool' : n.busy ? 'warm' : heatLevel(n.utilization, prev.level);
        const pct = Math.round(n.utilization * 100);
        if (n.down !== prev.down) out.push(n.down ? { kind: 'node.down', nodeId: n.id, label: n.label, cause: n.reason ?? '' } : { kind: 'node.recovered', nodeId: n.id, label: n.label });
        if (level !== prev.level || (level !== 'cool' && pct !== prev.pct)) out.push({ kind: 'node.heat', nodeId: n.id, label: n.label, level, utilization: n.utilization, reason: n.reason });
        const dropped = n.down ? 0 : Math.round(n.droppedRps);
        if (dropped !== prev.dropped) out.push({ kind: 'node.queue', nodeId: n.id, depth: dropped });
        seen.set(n.id, { level, pct, dropped, down: n.down, label: n.label });
      }
      for (const id of [...seen.keys()]) if (!alive.has(id)) seen.delete(id);
      return out;
    },
    reset() {
      const out: FxEvent[] = [];
      for (const [id, s] of seen) {
        if (s.level !== 'cool') out.push({ kind: 'node.heat', nodeId: id, label: s.label, level: 'cool', utilization: 0, reason: null });
        if (s.dropped > 0) out.push({ kind: 'node.queue', nodeId: id, depth: 0 });
        if (s.down) out.push({ kind: 'node.recovered', nodeId: id, label: s.label });
      }
      seen.clear();
      return out;
    },
  };
}

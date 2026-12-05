import type { MissionClock } from './mission-tracker';

export interface ManualClock extends MissionClock {
  advance(ms: number): void;
  pending(): number;
}

/** A clock that only moves when told to: deterministic tests for debounces and idle timers. */
export function manualClock(): ManualClock {
  const timers = new Map<number, { fn: () => void; at: number }>();
  let now = 0;
  let next = 0;
  return {
    setTimeout(fn, ms) {
      next += 1;
      timers.set(next, { fn, at: now + ms });
      return next;
    },
    clearTimeout(handle) {
      timers.delete(handle as number);
    },
    advance(ms) {
      const target = now + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, t]) => t.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].fn();
      }
      now = target;
    },
    pending: () => timers.size,
  };
}

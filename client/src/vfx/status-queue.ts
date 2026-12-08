export type StatusTone = 'info' | 'good' | 'bad';

export interface StatusLine {
  show(text: string, tone: StatusTone): void;
  hide(): void;
}

export interface StatusQueueOptions {
  now: () => number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  /** How long a line stays when nothing comes after it. */
  readMs: () => number;
  /** A line is not replaced before this: what comes sooner waits its turn. */
  minMs: number;
  /** Lines waiting at most; the oldest waiting one goes first when full. */
  max?: number;
}

/** The status line reads one thing at a time: a wave result and the relic it gave never cover each other. */
export function createStatusQueue(
  line: StatusLine,
  options: StatusQueueOptions,
): { announce(text: string, tone: StatusTone): void; retract(text: string): void; destroy(): void } {
  const max = options.max ?? 3;
  const waiting: [string, StatusTone][] = [];
  let shownAt = -Infinity;
  let showing = false;
  let currentText: string | null = null;
  let timer: unknown = null;

  const arm = (ms: number, fn: () => void): void => {
    if (timer !== null) options.clearTimeout(timer);
    timer = options.setTimeout(() => {
      timer = null;
      fn();
    }, ms);
  };
  const next = (): void => {
    const item = waiting.shift();
    if (!item) {
      showing = false;
      currentText = null;
      line.hide();
      return;
    }
    show(item[0], item[1]);
  };
  const show = (text: string, tone: StatusTone): void => {
    line.show(text, tone);
    showing = true;
    currentText = text;
    shownAt = options.now();
    arm(waiting.length > 0 ? options.minMs : options.readMs(), next);
  };

  return {
    announce(text, tone) {
      const since = options.now() - shownAt;
      if (!showing || since >= options.minMs) {
        waiting.length = 0;
        show(text, tone);
        return;
      }
      waiting.push([text, tone]);
      if (waiting.length > max) waiting.shift();
      arm(options.minMs - since, next);
    },
    /** The warning is no longer true (the node cooled, the bottleneck was fixed): it leaves the line and the queue. */
    retract(text) {
      for (let i = waiting.length - 1; i >= 0; i--) if (waiting[i]![0] === text) waiting.splice(i, 1);
      if (showing && currentText === text) next();
    },
    destroy() {
      if (timer !== null) options.clearTimeout(timer);
      timer = null;
      waiting.length = 0;
    },
  };
}

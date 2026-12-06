import { INTERVIEW_TIME_LIMIT_MS } from '@sdq/shared';
import type { GameMode } from '../test-hook';
import { getSession, getElapsedMs } from '../session/session-store';
import { tReplace } from '../i18n/t';
import { uiIcon } from '../theme/runes';

export interface TimerPanel {
  root: HTMLElement;
  sync(): void;
  destroy(): void;
}

/** `running` → `low` (last 5 minutes) → `over` (past 45:00, still allowed to submit); `done` once submitted. */
export type InterviewTimerState = 'running' | 'low' | 'over' | 'done';

const LOW_MS = 5 * 60_000;

function formatElapsedMs(ms: number): string {
  const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** What the interview clock shows after `elapsedMs`: time left, or time past the limit with a leading +. */
export function interviewClock(elapsedMs: number, submitted: boolean): { text: string; state: InterviewTimerState } {
  const left = INTERVIEW_TIME_LIMIT_MS - elapsedMs;
  if (submitted) return { text: formatElapsedMs(elapsedMs), state: 'done' };
  if (left < 0) return { text: `+${formatElapsedMs(-left)}`, state: 'over' };
  return { text: formatElapsedMs(Math.ceil(left / 1000) * 1000), state: left <= LOW_MS ? 'low' : 'running' };
}

function injectTimerStyles(root: HTMLElement): void {
  if (document.getElementById('sdq-timer-styles')) {
    return;
  }

  const style = document.createElement('style');
  style.id = 'sdq-timer-styles';
  style.textContent = `
    .sdq-timer {
      position: fixed;
      top: max(12px, env(safe-area-inset-top));
      right: 12px;
      z-index: 25;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border: 1px solid var(--g-line-rune);
      background: var(--g-crypt);
      color: var(--g-bone);
      border-radius: var(--g-r-ctl);
      padding: 8px 12px;
      font: 700 14px/1 var(--g-font-mono);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .sdq-timer .sdq-icon { width: 16px; height: 16px; flex: none; color: var(--g-arcane); }
    .sdq-timer[data-state="low"] { border-color: var(--g-warn); color: var(--g-warn); }
    .sdq-timer[data-state="low"] .sdq-icon { color: var(--g-warn); }
    .sdq-timer[data-state="over"] { border-color: var(--g-hot); color: var(--g-hot); background: var(--g-hot-night); }
    .sdq-timer[data-state="over"] .sdq-icon { color: var(--g-hot); }
    .sdq-timer[data-state="done"] { color: var(--g-ash); }
    .sdq-timer--docked { position: static; padding: 6px 10px; }
  `;
  root.append(style);
}

export interface MountTimerPanelOptions {
  getMode?: () => GameMode;
  now?: () => number;
  tickMs?: number;
  /** Fires once, the first time the clock passes 45:00 before a submission. */
  onExpire?: () => void;
}

/** Interview mode clock (AD-066): counts down 45 minutes from the briefing; hidden in every other mode. */
export function mountTimerPanel(
  container: HTMLElement,
  options: MountTimerPanelOptions = {},
): TimerPanel {
  injectTimerStyles(document.head);

  const getMode = options.getMode ?? (() => getSession()?.mode ?? 'study');
  const now = options.now ?? Date.now;

  const root = document.createElement('div');
  root.className = 'sdq-timer';
  root.setAttribute('data-testid', 'interview-timer');
  root.setAttribute('role', 'timer');
  root.hidden = true;
  const clock = document.createElement('span');
  clock.setAttribute('data-testid', 'interview-timer-clock');
  clock.setAttribute('aria-hidden', 'true');
  root.append(uiIcon('hourglass'), clock);
  container.append(root);

  let interval: ReturnType<typeof setInterval> | null = null;
  let expiredNotified = false;

  const stopTicking = (): void => {
    if (interval !== null) {
      clearInterval(interval);
      interval = null;
    }
  };

  const render = (): void => {
    const session = getSession();
    if (!session || getMode() !== 'interview') {
      root.hidden = true;
      return;
    }
    root.hidden = false;
    const elapsed = getElapsedMs(session, now);
    const view = interviewClock(elapsed, session.submittedAt !== null);
    if (clock.textContent !== view.text) clock.textContent = view.text;
    root.dataset.state = view.state;
    const label = view.state === 'done' ? 'interview.timer.done' : view.state === 'over' ? 'interview.timer.over' : 'interview.timer.left';
    const time = view.text.replace(/^\+/, '');
    const aria = tReplace(label, { time });
    if (root.getAttribute('aria-label') !== aria) {
      root.setAttribute('aria-label', aria);
      root.title = aria;
    }
    if (view.state === 'over' && !expiredNotified) {
      expiredNotified = true;
      options.onExpire?.();
    }
  };

  const tick = (): void => {
    if (!root.isConnected) {
      stopTicking();
      return;
    }
    render();
    const session = getSession();
    if (!session || session.submittedAt !== null || getMode() !== 'interview') {
      stopTicking();
    }
  };

  const sync = (): void => {
    render();
    const session = getSession();
    const shouldTick = !root.hidden && session !== null && session.submittedAt === null;
    if (shouldTick && interval === null) {
      interval = setInterval(tick, options.tickMs ?? 1000);
    } else if (!shouldTick) {
      stopTicking();
    }
  };

  sync();

  return {
    root,
    sync,
    destroy: () => {
      stopTicking();
      root.remove();
    },
  };
}

export { formatElapsedMs };

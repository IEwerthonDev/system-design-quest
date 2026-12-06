import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INTERVIEW_TIME_LIMIT_MS } from '@sdq/shared';
import { createSession, markSubmitted, resetSessionStore } from '../session/session-store';
import { formatElapsedMs, interviewClock, mountTimerPanel } from './timer-panel';

const clockText = (root: HTMLElement): string => root.querySelector('[data-testid="interview-timer-clock"]')!.textContent ?? '';

describe('formatElapsedMs', () => {
  it('formats minutes and seconds', () => {
    expect(formatElapsedMs(61000)).toBe('01:01');
    expect(formatElapsedMs(5000)).toBe('00:05');
  });
});

describe('interviewClock (AD-066)', () => {
  it('counts 45 minutes down, warns in the last 5 and counts past the limit with a +', () => {
    expect(interviewClock(0, false)).toEqual({ text: '45:00', state: 'running' });
    expect(interviewClock(64_000, false)).toEqual({ text: '43:56', state: 'running' });
    expect(interviewClock(INTERVIEW_TIME_LIMIT_MS - 4 * 60_000, false)).toEqual({ text: '04:00', state: 'low' });
    expect(interviewClock(INTERVIEW_TIME_LIMIT_MS, false)).toEqual({ text: '00:00', state: 'low' });
    expect(interviewClock(INTERVIEW_TIME_LIMIT_MS + 133_000, false)).toEqual({ text: '+02:13', state: 'over' });
  });

  it('after a submission shows the time it took', () => {
    expect(interviewClock(32 * 60_000 + 10_000, true)).toEqual({ text: '32:10', state: 'done' });
  });
});

describe('mountTimerPanel', () => {
  beforeEach(() => {
    resetSessionStore();
    document.body.replaceChildren();
  });

  it('hides the clock in practice mode', () => {
    createSession('url-shortener', 'study');
    const panel = mountTimerPanel(document.body);
    expect(panel.root.hidden).toBe(true);
  });

  it('shows the time left in interview mode, readable by a screen reader', () => {
    let now = 1000;
    createSession('url-shortener', 'interview', {}, () => now);
    now = 65000;

    const panel = mountTimerPanel(document.body, { now: () => now });
    expect(panel.root.hidden).toBe(false);
    expect(panel.root.getAttribute('role')).toBe('timer');
    expect(clockText(panel.root)).toBe('43:56');
    expect(panel.root.getAttribute('aria-label')).toContain('43:56');
  });

  describe('live ticking', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('updates every second without an external sync', () => {
      vi.useFakeTimers();
      let now = 0;
      createSession('url-shortener', 'interview', {}, () => now);
      const panel = mountTimerPanel(document.body, { now: () => now });
      expect(clockText(panel.root)).toBe('45:00');

      now = 4000;
      vi.advanceTimersByTime(1000);
      expect(clockText(panel.root)).toBe('44:56');
      panel.destroy();
    });

    it('time up warns once and keeps counting; submitting is still allowed', () => {
      vi.useFakeTimers();
      let now = 0;
      const onExpire = vi.fn();
      createSession('url-shortener', 'interview', {}, () => now);
      const panel = mountTimerPanel(document.body, { now: () => now, onExpire });

      now = INTERVIEW_TIME_LIMIT_MS + 1000;
      vi.advanceTimersByTime(1000);
      now += 5000;
      vi.advanceTimersByTime(5000);
      expect(onExpire).toHaveBeenCalledTimes(1);
      expect(panel.root.dataset.state).toBe('over');
      expect(clockText(panel.root)).toBe('+00:06');

      markSubmitted(() => now);
      panel.sync();
      expect(panel.root.dataset.state).toBe('done');
      panel.destroy();
    });

    it('freezes on the submitted time and stops after destroy', () => {
      vi.useFakeTimers();
      let now = 0;
      createSession('url-shortener', 'interview', {}, () => now);
      const panel = mountTimerPanel(document.body, { now: () => now });

      now = 10_000;
      markSubmitted(() => now);
      panel.sync();
      now = 50_000;
      vi.advanceTimersByTime(3000);
      expect(clockText(panel.root)).toBe('00:10');

      panel.destroy();
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

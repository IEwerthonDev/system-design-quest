import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSession, markSubmitted, resetSessionStore } from '../session/session-store';
import { formatElapsedMs, mountTimerPanel } from './timer-panel';

describe('formatElapsedMs', () => {
  it('formats minutes and seconds', () => {
    expect(formatElapsedMs(61000)).toBe('01:01');
    expect(formatElapsedMs(5000)).toBe('00:05');
  });
});

describe('mountTimerPanel', () => {
  beforeEach(() => {
    resetSessionStore();
    document.body.replaceChildren();
  });

  it('hides timer in study mode', () => {
    createSession('url-shortener', 'study');
    const panel = mountTimerPanel(document.body);
    expect(panel.root.hidden).toBe(true);
  });

  it('shows timer in speedrun mode', () => {
    let now = 1000;
    createSession('url-shortener', 'speedrun', {}, () => now);
    now = 65000;

    const panel = mountTimerPanel(document.body, { now: () => now });
    expect(panel.root.hidden).toBe(false);
    expect(panel.root.textContent).toBe('01:04');
  });

  describe('live ticking', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('updates the display every second without an external sync', () => {
      vi.useFakeTimers();
      let now = 0;
      createSession('url-shortener', 'speedrun', {}, () => now);
      const panel = mountTimerPanel(document.body, { now: () => now });
      expect(panel.root.textContent).toBe('00:00');

      now = 4000;
      vi.advanceTimersByTime(1000);
      expect(panel.root.textContent).toBe('00:04');

      now = 83000;
      vi.advanceTimersByTime(1000);
      expect(panel.root.textContent).toBe('01:23');
      panel.destroy();
    });

    it('freezes on the submitted time and stops after destroy', () => {
      vi.useFakeTimers();
      let now = 0;
      createSession('url-shortener', 'speedrun', {}, () => now);
      const panel = mountTimerPanel(document.body, { now: () => now });

      now = 10_000;
      markSubmitted(() => now);
      panel.sync();
      now = 50_000;
      vi.advanceTimersByTime(3000);
      expect(panel.root.textContent).toBe('00:10');

      panel.destroy();
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

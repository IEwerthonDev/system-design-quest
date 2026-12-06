import { afterEach, describe, expect, it, vi } from 'vitest';
import { bindAbandonTracking, setCustomEventsEnabled, setTrackImplementation, track } from './track';

describe('analytics track (ANALYTICS-01)', () => {
  afterEach(() => {
    setTrackImplementation(null);
    setCustomEventsEnabled(false);
    delete (window as Window & { va?: unknown }).va;
  });

  it('no-ops when analytics is unavailable', () => {
    expect(() => track('phase_canvas', { problemId: 'url-shortener' })).not.toThrow();
  });

  it('forwards events to the injected implementation', () => {
    const spy = vi.fn();
    setTrackImplementation(spy);
    track('phase_requirements', { problemId: 'youtube' });
    expect(spy).toHaveBeenCalledWith('phase_requirements', { problemId: 'youtube' });
  });

  it('no Hobby (eventos customizados desligados) não manda nada para window.va', () => {
    const va = vi.fn();
    (window as Window & { va?: typeof va }).va = va;
    track('phase_result', { problemId: 'url-shortener' });
    expect(va).not.toHaveBeenCalled();
  });

  it('com eventos customizados ligados, usa a fila da Vercel (va("event", { name, data }))', () => {
    const va = vi.fn();
    (window as Window & { va?: typeof va }).va = va;
    setCustomEventsEnabled(true);
    track('phase_result', { problemId: 'url-shortener' });
    expect(va).toHaveBeenCalledWith('event', { name: 'phase_result', data: { problemId: 'url-shortener' } });
  });

  it('emits abandon once on pagehide before result', () => {
    const spy = vi.fn();
    let phase: string | null = 'canvas';
    const unbind = bindAbandonTracking({
      getProblemId: () => 'url-shortener',
      getPhase: () => phase,
      hasReachedResult: () => false,
      trackFn: spy,
      target: window,
    });

    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new Event('pagehide'));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith('abandon', {
      problemId: 'url-shortener',
      phase: 'canvas',
    });

    phase = 'result';
    unbind();
  });

  it('skips abandon when result was reached', () => {
    const spy = vi.fn();
    bindAbandonTracking({
      getProblemId: () => 'url-shortener',
      getPhase: () => 'canvas',
      hasReachedResult: () => true,
      trackFn: spy,
      target: window,
    });
    window.dispatchEvent(new Event('pagehide'));
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('custom events carry no personal data', () => {
  it('drops fields that could identify the player and keeps the game ones', async () => {
    const { scrubProps } = await import('./track');
    expect(scrubProps({ problemId: 'url-shortener', phase: 'canvas', nickname: 'alice', userId: 'g-1', email: 'a@b.c', ip: '1.2.3.4', seedKind: 'daily', round: 3 })).toEqual({
      problemId: 'url-shortener',
      phase: 'canvas',
      seedKind: 'daily',
      round: 3,
    });
  });

  it('every event the game emits today uses only game fields', async () => {
    const sources = import.meta.glob(['../**/*.ts', '!../**/*.test.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const keys = new Set<string>();
    for (const code of Object.values(sources)) {
      for (const m of code.matchAll(/\b(?:emit|emitTrack|track)\('[a-z_]+', \{([^}]*)\}/g)) {
        for (const k of m[1]!.matchAll(/(\w+)\s*:/g)) keys.add(k[1]!);
      }
    }
    expect(keys.size).toBeGreaterThan(5);
    for (const key of keys) expect(key, key).not.toMatch(/nick|name|email|user|token|graph|note|question/i);
  });
});

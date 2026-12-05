import { describe, expect, it } from 'vitest';
import { listProblems, URL_SHORTENER_ID } from '@sdq/shared';
import { nextQuest, trackOrder } from './next-quest';

describe('nextQuest', () => {
  const problems = listProblems();

  it('first visit → the URL shortener (first easy quest in track order)', () => {
    expect(nextQuest(problems, new Set())?.id).toBe(URL_SHORTENER_ID);
  });

  it('after passing the current quest, suggests the next not-completed one, never the same', () => {
    const next = nextQuest(problems, new Set([URL_SHORTENER_ID]), URL_SHORTENER_ID);
    expect(next).not.toBeNull();
    expect(next!.id).not.toBe(URL_SHORTENER_ID);
    expect(next!.difficulty).toBe('easy');
  });

  it('track order lists every easy quest before any medium or hard one', () => {
    const order = trackOrder(problems).map((p) => p.difficulty);
    expect(order.indexOf('medium')).toBeGreaterThan(order.lastIndexOf('easy'));
    expect(order.indexOf('hard')).toBeGreaterThan(order.lastIndexOf('medium'));
  });
});

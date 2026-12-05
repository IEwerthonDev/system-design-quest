import { describe, expect, it } from 'vitest';
import { MQ, bandFor } from './breakpoints';

describe('layout bands (MOBILE.md §1)', () => {
  it.each([
    [390, 844, 'portrait'],
    [360, 780, 'portrait'],
    [820, 1180, 'portrait'],
    [844, 390, 'landscape'],
    [780, 360, 'landscape'],
    [932, 430, 'landscape'],
    [1440, 480, 'landscape'],
    [1180, 820, 'desktop'],
    [1440, 900, 'desktop'],
  ] as const)('%ix%i is %s', (w, h, band) => {
    expect(bandFor(w, h)).toBe(band);
  });

  it('landscape is decided by height; the portrait and desktop blocks exclude it', () => {
    expect(MQ.landscape).toBe('(orientation: landscape) and (max-height: 500px)');
    expect(MQ.desktop).toContain('(min-height: 501px)');
    expect(MQ.portrait).toContain('(min-height: 501px)');
    expect(MQ.coarseDesktop).toMatch(/^\(pointer: coarse\)/);
  });
});

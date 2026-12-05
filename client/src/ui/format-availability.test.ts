import { describe, expect, it } from 'vitest';
import { availabilityDigits, availabilityGap, formatAvailability } from './format-availability';

describe('availability near the SLO (CANVAS-V2 §5)', () => {
  it('uses two decimals within 0.1 pp of the SLO, for the value and the SLO, and says the gap', () => {
    expect(availabilityDigits(99.88, 99.9)).toBe(2);
    expect(formatAvailability(99.88, 99.9)).toEqual({ value: '99,88%', slo: '99,90%' });
    expect(availabilityGap(99.88, 99.9)).toBe('0,02 pp abaixo');
  });

  it('keeps one decimal when far from the SLO and says nothing when it meets it', () => {
    expect(formatAvailability(97.4, 99.9)).toEqual({ value: '97,4%', slo: '99,9%' });
    expect(availabilityGap(99.95, 99.9)).toBe('');
  });
});

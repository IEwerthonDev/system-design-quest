import { describe, expect, it } from 'vitest';
import { applyProgressEvent, diagnosisStreak, emptyProgress, mergeProgress, PROGRESS_LIMITS, sanitizeProgress, totalXp } from './progress';
import { DIAGNOSIS_XP } from './xp';

const at = '2026-12-06T12:00:00.000Z';
const fix = (state: ReturnType<typeof emptyProgress>, date: string) => applyProgressEvent(state, { kind: 'diagnosis', date, at });

describe('Diagnóstico do dia: XP e sequência', () => {
  it('a fixed day gives DIAGNOSIS_XP once; the same day again gives nothing', () => {
    const first = fix(emptyProgress(), '2026-12-06');
    expect(first.xpGained).toBe(DIAGNOSIS_XP);
    expect(first.breakdown).toEqual([{ key: 'diagnosis', amount: DIAGNOSIS_XP, detail: '2026-12-06' }]);
    expect(totalXp(first.state)).toBe(DIAGNOSIS_XP);
    const again = fix(first.state, '2026-12-06');
    expect(again.xpGained).toBe(0);
    expect(again.state).toBe(first.state);
  });

  it('ignores a malformed day', () => {
    expect(fix(emptyProgress(), '6/12/2026').xpGained).toBe(0);
  });

  it('the streak counts consecutive days ending today, or yesterday while today is open', () => {
    let s = emptyProgress();
    for (const d of ['2026-12-01', '2026-12-03', '2026-12-04', '2026-12-05']) s = fix(s, d).state;
    expect(diagnosisStreak(s, '2026-12-05')).toBe(3);
    expect(diagnosisStreak(s, '2026-12-06')).toBe(3);
    expect(diagnosisStreak(s, '2026-12-07')).toBe(0);
    expect(diagnosisStreak(fix(s, '2026-12-06').state, '2026-12-06')).toBe(4);
  });

  it('merges by union and round-trips through sanitizeProgress; bad days are refused', () => {
    const a = fix(emptyProgress(), '2026-12-05').state;
    const b = fix(emptyProgress(), '2026-12-06').state;
    const m = mergeProgress(a, b);
    expect(m.diagnosis).toEqual(['2026-12-05', '2026-12-06']);
    expect(mergeProgress(m, m)).toEqual(m);
    expect(sanitizeProgress(m)).toEqual(m);
    expect(sanitizeProgress({ ...m, diagnosis: ['ontem'] })).toBeNull();
    expect(sanitizeProgress({ ...m, diagnosis: Array.from({ length: PROGRESS_LIMITS.diagnosis + 1 }, () => '2026-12-06') })).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { combineJudgeScore } from './combine-score';

describe('combineJudgeScore (C5)', () => {
  it('structural path: 75 % design + 25 % contract when it helps', () => {
    expect(combineJudgeScore({ structural: 100, contract: 100, llm: null })).toBe(100);
    expect(combineJudgeScore({ structural: 60, contract: 100, llm: null })).toBe(70);
  });
  it('the contract is a bonus: skipping or breaking it never lowers the design score (AD-114)', () => {
    expect(combineJudgeScore({ structural: 100, contract: 0, llm: null })).toBe(100);
    expect(combineJudgeScore({ structural: 80, contract: 40, llm: null })).toBe(80);
  });
  it('AI path (AD-132): the AI nudges the structural score by at most −15..+5', () => {
    expect(combineJudgeScore({ structural: 100, contract: null, llm: 80 })).toBe(85);
    expect(combineJudgeScore({ structural: 100, contract: null, llm: 0 })).toBe(85);
    expect(combineJudgeScore({ structural: 60, contract: null, llm: 100 })).toBe(65);
    expect(combineJudgeScore({ structural: 72, contract: null, llm: 70 })).toBe(70);
    expect(combineJudgeScore({ structural: 72, contract: null, llm: 72 })).toBe(72);
  });
  it('AI noise of ±10 around a PASS never flips it to FAIL (only down to PARTIAL at worst)', () => {
    for (const llm of [0, 39, 59, 60, 100]) {
      expect(combineJudgeScore({ structural: 100, contract: null, llm })).toBeGreaterThanOrEqual(85);
    }
  });
  it('the AI nudge never lifts a drawing past the goals ceiling (AD-129/132)', () => {
    expect(combineJudgeScore({ structural: 79, contract: null, llm: 100, ceiling: 79 })).toBe(79);
    expect(combineJudgeScore({ structural: 70, contract: null, llm: 100, ceiling: 79 })).toBe(75);
    expect(combineJudgeScore({ structural: 79, contract: null, llm: 0, ceiling: 79 })).toBe(64);
  });
  it('in an interview the contract keeps its full weight (AD-114)', () => {
    expect(combineJudgeScore({ structural: 100, contract: 0, llm: null, contractWeighting: 'weighted' })).toBe(75);
  });
  it('no contract in the free lab', () => {
    expect(combineJudgeScore({ structural: 64, contract: null, llm: null })).toBe(64);
  });
  it('the cost penalty comes last', () => {
    expect(combineJudgeScore({ structural: 100, contract: 100, llm: null, budgetPenalty: 12 })).toBe(88);
  });
});

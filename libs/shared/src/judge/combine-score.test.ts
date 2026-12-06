import { describe, expect, it } from 'vitest';
import { combineJudgeScore } from './combine-score';

describe('combineJudgeScore (C5)', () => {
  it('structural path: 75 % design + 25 % contract', () => {
    expect(combineJudgeScore({ structural: 100, contract: 100, llm: null })).toBe(100);
    expect(combineJudgeScore({ structural: 100, contract: 0, llm: null })).toBe(75);
  });
  it('AI path: the design half is the mean of structural and AI', () => {
    expect(combineJudgeScore({ structural: 100, contract: 100, llm: 80 })).toBe(93);
  });
  it('no contract in the free lab', () => {
    expect(combineJudgeScore({ structural: 64, contract: null, llm: null })).toBe(64);
  });
  it('the cost penalty comes last', () => {
    expect(combineJudgeScore({ structural: 100, contract: 100, llm: null, budgetPenalty: 12 })).toBe(88);
  });
});

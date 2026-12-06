import { describe, expect, it } from 'vitest';
import { getMission, getProblem, localizeProblem, MISSION_FIXTURES } from '@sdq/shared';
import { buildRigorousPrompt } from './prompts';
import { parseMentorRequestBody } from '../mentor/mentor-service';

describe('judge prompt carries the engine context (C5)', () => {
  it('sends findings, mission goals and the requirements contract, decoys marked out of scope', () => {
    const problem = getProblem('rate-limiter')!;
    const decoy = getMission('rate-limiter')!.contract.decoys[0]!;
    const reqs = localizeProblem(problem, 'en').suggestedRequirements;
    const prompt = buildRigorousPrompt(problem, {
      problemId: 'rate-limiter',
      requirements: { ...reqs, functional: [...reqs.functional, decoy.text.en] },
      graph: MISSION_FIXTURES['rate-limiter/bad']!,
      mode: 'study',
      locale: 'en',
    });
    expect(prompt).toContain('Topology findings');
    expect(prompt).toContain('Mission goals');
    expect(prompt).toContain('[ ] Count before spending');
    expect(prompt).toContain('Requirements contract');
    expect(prompt).toContain(`OUT_OF_SCOPE [functional] FR${reqs.functional.length + 1}`);
    expect(prompt).toContain(`FR${reqs.functional.length + 1}. ${JSON.stringify(decoy.text.en)}`);
  });
});

describe('mentor request (C6)', () => {
  it('keeps the requirements and goals, bounded and validated', () => {
    const parsed = parseMentorRequestBody({
      action: 'hint',
      graph: { nodes: [], edges: [] },
      requirements: [{ text: 'Limit per key', status: 'missing' }, { text: 'x', status: 'bogus' }],
      goals: [{ title: 'Front door', done: true }],
      problemBrief: 'Citadel gate',
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.input.requirements).toEqual([{ text: 'Limit per key', status: 'missing' }]);
    expect(parsed.input.goals).toEqual([{ title: 'Front door', done: true }]);
    expect(parsed.input.problemBrief).toBe('Citadel gate');
  });
});

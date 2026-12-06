import { describe, expect, it } from 'vitest';
import { getProblem, localizeProblem, MISSION_FIXTURES, MISSIONS } from '../index';
import { DECOY_PENALTY, evaluateRequirementContract, requirementChips, requirementKey } from './requirement-contract';

const fixture = (id: string, level: 'bad' | 'ok' | 'great') => MISSION_FIXTURES[`${id}/${level}`]!;

describe('requirements contract (F1)', () => {
  it('every mission has one proof per suggested requirement and 1–2 decoys outside the suggestions', () => {
    for (const m of MISSIONS) {
      const p = getProblem(m.id)!;
      expect(m.contract.functional).toHaveLength(p.suggestedRequirements!.functional.length);
      expect(m.contract.nonFunctional).toHaveLength(p.suggestedRequirements!.nonFunctional.length);
      expect(m.contract.decoys.length).toBeGreaterThanOrEqual(1);
      expect(m.contract.decoys.length).toBeLessThanOrEqual(2);
      for (const locale of ['pt-BR', 'en'] as const) {
        const keys = new Set([...localizeProblem(p, locale).suggestedRequirements.functional, ...localizeProblem(p, locale).suggestedRequirements.nonFunctional].map(requirementKey));
        for (const d of m.contract.decoys) expect(keys.has(requirementKey(d.text[locale]))).toBe(false);
      }
    }
  });

  it.each(MISSIONS.map((m) => m.id))('%s: the great reference with every suggested requirement fulfils the whole contract, in both languages', (id) => {
    const m = MISSIONS.find((x) => x.id === id)!;
    const p = getProblem(id)!;
    for (const locale of ['pt-BR', 'en'] as const) {
      const r = evaluateRequirementContract({ problem: p, mission: m, requirements: localizeProblem(p, locale).suggestedRequirements, graph: fixture(id, 'great'), locale });
      expect(r.clauses.every((c) => c.status === 'covered')).toBe(true);
      expect(r.score).toBe(100);
      expect(r.skipped).toEqual([]);
    }
  });

  it('the bad reference breaks promises the great one keeps', () => {
    for (const m of MISSIONS) {
      const p = getProblem(m.id)!;
      const r = evaluateRequirementContract({ problem: p, mission: m, requirements: localizeProblem(p, 'pt-BR').suggestedRequirements, graph: fixture(m.id, 'bad'), locale: 'pt-BR' });
      expect(r.clauses.some((c) => c.status === 'missing')).toBe(true);
      expect(r.score).toBeLessThan(100);
    }
  });

  it('skipping the requirements costs the promise half and lists what was skipped', () => {
    const m = MISSIONS[1]!;
    const p = getProblem(m.id)!;
    const r = evaluateRequirementContract({ problem: p, mission: m, requirements: { functional: [], nonFunctional: [] }, graph: fixture(m.id, 'great'), locale: 'pt-BR' });
    expect(r.score).toBe(0);
    expect(r.skipped).toHaveLength(r.suggestedTotal);
  });

  it('a decoy is out of scope, explains why and costs points', () => {
    const m = MISSIONS[0]!;
    const p = getProblem(m.id)!;
    const reqs = localizeProblem(p, 'pt-BR').suggestedRequirements;
    const decoy = m.contract.decoys[0]!;
    const r = evaluateRequirementContract({
      problem: p,
      mission: m,
      requirements: { ...reqs, [decoy.type]: [...reqs[decoy.type], decoy.text['pt-BR']] },
      graph: fixture(m.id, 'great'),
      locale: 'pt-BR',
    });
    const clause = r.clauses.find((c) => c.source === 'decoy')!;
    expect(clause.status).toBe('out_of_scope');
    expect(clause.explanation).toBe(decoy.why['pt-BR']);
    expect(r.score).toBe(100 - DECOY_PENALTY);
  });

  it('a chip picked in Portuguese still matches after switching to English', () => {
    const m = MISSIONS[0]!;
    const p = getProblem(m.id)!;
    const r = evaluateRequirementContract({ problem: p, mission: m, requirements: localizeProblem(p, 'pt-BR').suggestedRequirements, graph: fixture(m.id, 'great'), locale: 'en' });
    expect(r.suggestedPicked).toBe(r.suggestedTotal);
  });

  it('custom text falls back to the text engine', () => {
    const m = MISSIONS[0]!;
    const r = evaluateRequirementContract({ problem: getProblem(m.id)!, mission: m, requirements: { functional: ['Busca por texto livre'], nonFunctional: [] }, graph: fixture(m.id, 'great'), locale: 'pt-BR' });
    expect(r.clauses[0]!.source).toBe('custom');
    expect(['covered', 'partial', 'missing']).toContain(r.clauses[0]!.status);
  });

  it('chips mix the decoys in with the suggestions', () => {
    const m = MISSIONS[0]!;
    const p = getProblem(m.id)!;
    const chips = requirementChips(p, m, 'en');
    for (const d of m.contract.decoys) expect(chips[d.type]).toContain(d.text.en);
    expect(chips.functional.length + chips.nonFunctional.length).toBe(
      p.suggestedRequirements!.functional.length + p.suggestedRequirements!.nonFunctional.length + m.contract.decoys.length,
    );
  });
});

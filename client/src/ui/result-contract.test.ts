import { beforeEach, describe, expect, it } from 'vitest';
import { evaluateRequirementContract, getMission, getProblem, localizeProblem, MISSION_FIXTURES, missionLoadFacts } from '@sdq/shared';
import { setLocale } from '../i18n/locale';
import { createResultContract } from './result-contract';
import { renderMissionLoadCard } from './mission-load-card';

describe('result: promised × delivered (F1)', () => {
  beforeEach(() => setLocale('pt-BR'));

  it('lists kept and broken promises, the decoy with its reason and what was skipped', () => {
    const m = getMission('url-shortener')!;
    const p = getProblem('url-shortener')!;
    const reqs = localizeProblem(p, 'pt-BR').suggestedRequirements;
    const decoy = m.contract.decoys[0]!;
    const report = evaluateRequirementContract({
      problem: p,
      mission: m,
      requirements: { functional: [reqs.functional[0]!, decoy.text['pt-BR']], nonFunctional: [reqs.nonFunctional[2]!] },
      graph: MISSION_FIXTURES['url-shortener/bad']!,
      locale: 'pt-BR',
    });
    const el = createResultContract(report);
    expect(el.querySelector('[data-testid="result-contract-score"]')!.textContent).toContain(`${report.score}/100`);
    expect(el.querySelectorAll('[data-testid="result-contract-promised"] li')).toHaveLength(2);
    expect(el.querySelector('[data-testid="result-contract-decoys"]')!.textContent).toContain(decoy.why['pt-BR']);
    expect(el.querySelectorAll('[data-testid="result-contract-skipped"] li').length).toBe(report.skipped.length);
  });
});

describe('mission load card (C4/F2)', () => {
  beforeEach(() => setLocale('pt-BR'));

  it('shows the mission load and "você estimou 10 réplicas; o desenho tem 4"', () => {
    const m = getMission('rate-limiter')!;
    const host = document.createElement('div');
    renderMissionLoadCard(host, m, missionLoadFacts(m, { replicas: 10 }, MISSION_FIXTURES['rate-limiter/great']!), 'pt-BR');
    expect(host.querySelector('[data-testid="mission-load-rps"]')!.textContent).toContain('5.000 RPS');
    expect(host.querySelector('[data-testid="mission-load-drawing-replicas"]')!.textContent).toBe('Você estimou 10 réplicas; o desenho tem 4.');
    expect(host.querySelector('[data-testid="mission-load-estimate-peak"]')!.textContent).toContain('você pulou esta conta');
  });
});

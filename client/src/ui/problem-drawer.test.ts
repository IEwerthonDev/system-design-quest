import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getProblem } from '@sdq/shared';
import { setLocale } from '../i18n/locale';
import { mountProblemDrawer, requirementRows } from './problem-drawer';

describe('mission sheet (CANVAS-V2 §5)', () => {
  beforeEach(() => setLocale('pt-BR'));
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('counts covered requirements only after a submission, never guessing before it', () => {
    const reqs = { functional: ['429 com Retry-After', 'Limite por API key'], nonFunctional: ['p99 < 5 ms', 'Sem contar duas vezes'] };
    expect(requirementRows(reqs, null).covered).toBeNull();
    const judged = requirementRows(reqs, [
      { requirement: '429 com Retry-After', type: 'functional', status: 'covered', explanation: '' },
      { requirement: 'limite por api key', type: 'functional', status: 'covered', explanation: '' },
      { requirement: 'p99 < 5 ms', type: 'nonFunctional', status: 'partial', explanation: '' },
    ]);
    expect(judged.covered).toBe(2);
    expect(judged.rows.map((r) => r.covered)).toEqual([true, true, false, false]);
  });

  it('shows the problem, a close button and "2 de 4 cobertos" with the last coverage', () => {
    const problem = getProblem('rate-limiter')!;
    const host = document.createElement('div');
    document.body.append(host);
    const drawer = mountProblemDrawer(host, problem, {
      getRequirements: () => ({ functional: ['A', 'B'], nonFunctional: ['C', 'D'] }),
      getCoverage: () => [
        { requirement: 'A', type: 'functional', status: 'covered', explanation: '' },
        { requirement: 'C', type: 'nonFunctional', status: 'covered', explanation: '' },
      ],
    });
    drawer.open();
    expect(host.querySelector('[data-testid="mission-coverage"]')?.textContent).toBe('2 de 4 cobertos na última submissão');
    expect(host.querySelectorAll('[data-testid="mission-requirements"] li')).toHaveLength(4);
    expect(host.querySelector('.sdq-problem-drawer__tabs')?.hasAttribute('hidden')).toBe(true);
    host.querySelector<HTMLButtonElement>('[data-testid="problem-drawer-close"]')!.click();
    expect(drawer.isOpen()).toBe(false);
  });
});

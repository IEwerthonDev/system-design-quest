import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BUDGET_REFERENCE_GRAPHS, evaluateCostBudget, formatUsd, getProblem, type CostBudgetReport, type Problem } from '@sdq/shared';
import { mountBudgetPurse, purseScale, purseState } from './budget-purse';

describe('budget purse (F1 AC7)', () => {
  let host: HTMLElement;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
  });
  afterEach(() => host.remove());

  it('stays hidden when the quest has no cap', () => {
    const purse = mountBudgetPurse(host);
    purse.update(evaluateCostBudget({ ...getProblem('url-shortener')!, costBudget: undefined }, BUDGET_REFERENCE_GRAPHS['pastebin']!, 'pt-BR'), 'pt-BR');
    expect(purse.root.hidden).toBe(true);
  });

  it.each(['pt-BR', 'en'] as const)('shows cost / cap in %s and matches aria-valuenow', (locale) => {
    const report = evaluateCostBudget(getProblem('pastebin')!, BUDGET_REFERENCE_GRAPHS['pastebin']!, locale)!;
    const purse = mountBudgetPurse(host);
    purse.update(report, locale);
    expect(purse.root.hidden).toBe(false);
    expect(purse.root.getAttribute('role')).toBe('meter');
    expect(host.querySelector('[data-testid="budget-purse-value"]')!.textContent).toBe(
      `${formatUsd(report.costUsd, locale)} / ${formatUsd(report.capUsd, locale)}`,
    );
    expect(purse.root.getAttribute('aria-valuenow')).toBe(String(report.costUsd));
    expect(purse.root.getAttribute('aria-valuemax')).toBe(String(report.capUsd));
  });

  it('colour state follows the ratio: ok < 85% ≤ warn ≤ 100% < hot', () => {
    expect(purseState({ ratio: 0.5 })).toBe('ok');
    expect(purseState({ ratio: 0.85 })).toBe('warn');
    expect(purseState({ ratio: 1 })).toBe('warn');
    expect(purseState({ ratio: 1.01 })).toBe('hot');
    // capacity is not a cost: it lives in the canvas status line, never in the purse colour
    const overCapacity: Pick<CostBudgetReport, 'ratio' | 'capacityOk'> = { ratio: 0.5, capacityOk: false };
    expect(purseState(overCapacity)).toBe('ok');
  });

  it('marks an over-cap design as hot and keeps the cap tick on the bar', () => {
    const base = getProblem('pastebin')!;
    const tight: Problem = { ...base, costBudget: { ...base.costBudget!, monthlyUsd: 500 } };
    const report = evaluateCostBudget(tight, BUDGET_REFERENCE_GRAPHS['pastebin']!, 'pt-BR')!;
    const purse = mountBudgetPurse(host);
    purse.update(report, 'pt-BR');
    expect(purse.root.dataset.state).toBe('hot');
    const { tickPct, fillPct } = purseScale(report);
    expect(fillPct).toBe(100);
    expect(tickPct).toBeLessThan(100);
  });

  it('shows only cost: a design that does not hold the mission load keeps a cost-only purse', () => {
    const graph = BUDGET_REFERENCE_GRAPHS['ticketmaster']!;
    const starved = { ...graph, nodes: graph.nodes.map((n) => (n.id === 'app' ? { ...n, replicas: 1 } : n)) };
    const purse = mountBudgetPurse(host);
    const report = evaluateCostBudget(getProblem('ticketmaster')!, starved, 'pt-BR')!;
    expect(report.capacityOk).toBe(false);
    purse.update(report, 'pt-BR');
    expect(host.querySelector('[data-testid="budget-purse-capacity"]')).toBeNull();
    expect(purse.root.dataset.state).toBe(purseState(report));
  });
});

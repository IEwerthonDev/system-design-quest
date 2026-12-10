import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { evaluateStructuralRubric } from '../libs/shared/src/judge/evaluate-structural-rubric';
import { combineJudgeScore } from '../libs/shared/src/judge/combine-score';
import { applyVerdictRules } from '../libs/shared/src/judge/apply-verdict';
import { evaluateRequirementContract } from '../libs/shared/src/contract/requirement-contract';
import { getMission } from '../libs/shared/src/missions/fichas';
import { getProblem } from '../libs/shared/src/problems';

/** Prints da revisão: `E2E_PRINTS`, a pasta local de sempre quando existe, senão `test-results/prints` (CI). */
export const PRINTS = process.env.E2E_PRINTS ?? (existsSync('/home/claude/prints') ? '/home/claude/prints/d' : join(__dirname, '..', 'test-results', 'prints'));

/** Stands in for /api/judge on the dev server with the same deterministic structural path (C5). */
export async function routeStructuralJudge(page: Page): Promise<void> {
  await page.route('**/api/judge', async (route) => {
    const body = route.request().postDataJSON() as { problemId: string; requirements: { functional: string[]; nonFunctional: string[] }; graph: never; locale?: 'pt-BR' | 'en' };
    const problem = getProblem(body.problemId)!;
    const locale = body.locale ?? 'pt-BR';
    const report = evaluateStructuralRubric({ problem, graph: body.graph, locale });
    const contract = evaluateRequirementContract({ problem, mission: getMission(problem.id) ?? null, requirements: body.requirements, graph: body.graph, locale });
    const score = combineJudgeScore({ structural: report.scoreBeforeBudget, contract: contract.score, llm: null, budgetPenalty: report.budget?.penalty ?? 0 });
    const criticalIssues = [...report.blockers, ...report.majors];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        verdict: applyVerdictRules(score, criticalIssues),
        score,
        summary: `Seu design fez ${score}/100.`,
        nextStep: '',
        strengths: report.strengths,
        criticalIssues,
        improvements: [],
        requirementCoverage: [],
        judgeDebate: { rigorous: '', pragmatic: '', consensus: '' },
        scaleNarrative: report.scaleChecklistLines.join('\n'),
        contract,
      }),
    });
  });
}

export async function unlockF2(page: Page): Promise<void> {
  await page.addInitScript(() => {
    try {
      if (window.sessionStorage.getItem('sdq-e2e-seeded')) return;
      window.sessionStorage.setItem('sdq-e2e-seeded', '1');
      window.localStorage.clear();
      window.localStorage.setItem('sdq-intro-seen', '1');
      window.localStorage.setItem('sdq-progress', JSON.stringify({ v: 2, quests: { 'url-shortener': { problemId: 'url-shortener', bestScore: 90, bestVerdict: 'PASS', bestXp: 90, updatedAt: '2026-12-01T00:00:00.000Z', modes: ['study'], locales: ['pt-BR'], firstPassAt: '2026-12-01T00:00:00.000Z', sealed: true } }, incidents: {}, achievements: {}, counters: { comparisons: 0, survivedEvents: [] } }));
    } catch {
      /* sandboxed frame */
    }
  });
}

/** AD-114: practice opens on the canvas; the sums and requirements are the plan bonus behind the mission panel. */
export async function openPlanning(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
  const open = page.getByTestId('plan-bonus-open');
  const visible = (ms: number) => open.waitFor({ state: 'visible', timeout: ms }).then(() => true, () => false);
  // On touch layouts the Missão sheet shows for a frame while the canvas settles, then closes, so the
  // button can vanish under the click: retry the whole open-and-click until the phase changes.
  await expect(async () => {
    if (!(await open.isVisible())) {
      const opener = page
        .locator('[data-testid="tabbar-mission"]:visible, [data-testid="canvas-land-mission"]:visible, [data-testid="canvas-left-mission"]:visible')
        .first();
      await opener.click({ timeout: 3000 });
      if (!(await visible(3000))) await page.getByTestId('mission-tab-goals').click({ timeout: 3000 });
    }
    await open.scrollIntoViewIfNeeded({ timeout: 3000 });
    await open.click({ timeout: 3000 });
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase), { timeout: 3000 }).toBe('estimate');
  }).toPass({ timeout: 30_000 });
}

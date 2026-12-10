import { expect, test } from '@playwright/test';
import { MISSION_FIXTURES, getMission } from '../libs/shared/src/missions/fichas';
import { openPlanning, PRINTS, routeStructuralJudge, unlockF2 } from './contract-support';
import { closeVictory } from './victory-support';

const GREAT = MISSION_FIXTURES['rate-limiter/great']!;
const OK = MISSION_FIXTURES['rate-limiter/ok']!;

test.describe('contrato de requisitos (F1·F2·F3·C4) no desktop', () => {
  test('passo único → metas do contrato no canvas → carga da missão → prometido × entregue', { tag: '@smoke' }, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockF2(page);
    await routeStructuralJudge(page);
    await page.goto('/play');
    await page.getByTestId('problem-study-rate-limiter').click();
    await openPlanning(page);

    const step = page.getByTestId('brief-step');
    await expect(step).toBeVisible();
    await expect(page.getByTestId('brief-step-count')).toHaveText('Passo 2 de 3');
    await page.screenshot({ path: `${PRINTS}/desktop-01-passo-unico-contas.png` });
    for (const [id, v] of [['peak', '20.000'], ['replicas', '10'], ['memory', '500']] as const) {
      await page.getByTestId(`estimate-input-${id}`).fill(v);
      await page.getByTestId(`estimate-check-${id}`).click();
    }
    await page.screenshot({ path: `${PRINTS}/desktop-02-passo-unico-contas.png` });
    await page.getByTestId('estimate-continue').click();

    await expect(page.getByTestId('brief-step-count')).toHaveText('Passo 3 de 3');
    const decoy = getMission('rate-limiter')!.contract.decoys[1]!.text['pt-BR'];
    const chips = page.locator('[data-suggestion-text]');
    const n = await chips.count();
    for (let i = 0; i < n; i += 1) {
      const chip = chips.nth(i);
      const text = await chip.getAttribute('data-suggestion-text');
      if (text === getMission('rate-limiter')!.contract.decoys[0]!.text['pt-BR']) continue;
      await chip.click();
    }
    await expect(page.getByTestId('requirements-panel')).toContainText(decoy);
    await page.screenshot({ path: `${PRINTS}/desktop-03-passo-unico-requisitos.png` });
    await page.getByTestId('requirements-advance').click();
    await expect(page.getByTestId('canvas-hud')).toBeVisible();

    // C4: a missão manda na carga; o dock não tem RPS nem leitura/escrita.
    await expect(page.getByTestId('sim-rps')).toBeHidden();
    await expect(page.getByTestId('dock-load')).toContainText('Carga da missão');
    expect(await page.evaluate(() => window.__GAME_STATE__.graph.simulation?.rps)).toBe(5_000);

    await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), OK);
    if (!(await page.getByTestId('contract-goals').isVisible())) await page.getByTestId('canvas-left-mission').click();
    if (!(await page.getByTestId('contract-goals').isVisible())) await page.getByTestId('mission-tab-goals').click();
    await expect(page.getByTestId('contract-goals')).toBeVisible();
    await expect(page.getByTestId('contract-count')).toHaveText(/\d+ de 8 cumpridos/);
    await expect(page.locator('[data-testid="contract-list"] li[data-status="out_of_scope"]')).toHaveCount(1);
    await page.screenshot({ path: `${PRINTS}/desktop-04-metas-do-contrato-no-canvas.png` });

    await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), GREAT);
    await expect(page.getByTestId('contract-count')).toHaveText('8 de 8 cumpridos');
    await page.getByTestId('dock-load').click();
    await expect(page.getByTestId('mission-load-rps')).toContainText('5.000 RPS');
    await expect(page.getByTestId('mission-load-drawing-replicas')).toHaveText('Você estimou 10 réplicas; o desenho tem 4.');
    await page.screenshot({ path: `${PRINTS}/desktop-05-carga-da-missao.png` });

    await page.evaluate(() => (document.querySelector('[data-testid=submit-button]') as HTMLButtonElement).click());
    await expect(page.getByTestId('result-contract-summary')).toBeVisible();
    await closeVictory(page);
    await page.getByTestId('result-tab-requirements').click();
    await expect(page.getByTestId('result-contract')).toBeVisible();
    await expect(page.getByTestId('result-contract-decoys')).toContainText('Ninguém pediu auditoria');
    await page.getByTestId('result-contract').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${PRINTS}/desktop-06-resultado-prometido-x-entregue.png` });
  });

  test('pular avisa que planejar é bônus e o resultado mostra o que ficou sem promessa (AD-114)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await unlockF2(page);
    await routeStructuralJudge(page);
    await page.goto('/play');
    await page.getByTestId('problem-study-rate-limiter').click();
    await openPlanning(page);
    await page.getByTestId('brief-step-skip').click();
    await expect(page.getByTestId('brief-step-warn')).toContainText('estrela de planejamento');
    await page.screenshot({ path: `${PRINTS}/desktop-07-pular-avisa.png` });
    await page.getByTestId('brief-step-skip-confirm').click();
    await expect(page.getByTestId('canvas-hud')).toBeVisible();
    await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), GREAT);
    await page.evaluate(() => (document.querySelector('[data-testid=submit-button]') as HTMLButtonElement).click());
    await expect(page.getByTestId('result-contract-summary')).toContainText('Contrato 0/100');
    await expect(page.getByTestId('result-seal')).toHaveAttribute('data-sealed', 'true');
    await expect(page.getByTestId('result-star-plan')).toHaveAttribute('data-done', 'false');
  });
});

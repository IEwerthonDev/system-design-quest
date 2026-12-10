import { expect, test } from '@playwright/test';
import { MISSION_FIXTURES } from '../libs/shared/src/missions/fichas';
import { openBossMission, releaseHorde } from './boss-support';
import { PRINTS } from './contract-support';
import { closeVictory, openF1, routePassJudge, sealF1 } from './victory-support';

/** AD-119: sealing a mission ends in a game victory screen with loot. */
test.describe('tela de vitória', () => {
  test('selar a F1: nota, estrelas e espólio revelados um a um, com efeito em cada item; "Pular" mostra tudo', { tag: '@smoke' }, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openF1(page);
    await sealF1(page);
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.victory?.state)).toBe('revealing');
    await expect(page.getByTestId('victory-title')).toHaveText('Vitória!');
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.victory?.revealed ?? 0), { timeout: 10_000 }).toBeGreaterThan(0);
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.fx?.last ?? '')).toMatch(/^mission\.(loot|victory)/);
    await page.screenshot({ path: `${PRINTS}/desktop-vitoria-01-revelando.png` });
    await page.getByTestId('victory-skip').click();
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.victory?.state)).toBe('done');
    const loot = await page.evaluate(() => window.__GAME_STATE__.victory?.loot);
    expect(loot).toEqual(expect.arrayContaining(['seal', 'xp', 'mission', 'runes']));
    expect(loot![0]).toBe('seal');
    await expect(page.getByTestId('victory-score')).toHaveText('92');
    await expect(page.getByTestId('victory-loot-runes')).toContainText('API Gateway');
    await expect(page.getByTestId('victory-next')).toBeFocused();
    await page.screenshot({ path: `${PRINTS}/desktop-vitoria-02-espolio.png` });
    await page.getByTestId('victory-details').click();
    await expect(page.getByTestId('victory-screen')).toBeHidden();
    await expect(page.getByTestId('result-seal')).toHaveAttribute('data-sealed', 'true');
    await page.getByTestId('result-tab-requirements').click();
  });

  test('"Próxima missão" leva à F2 e "Rever desenho" volta ao canvas', { tag: '@smoke' }, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openF1(page, { reduceMotion: true });
    await sealF1(page);
    await page.getByTestId('victory-review').click();
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
    await expect(page.getByTestId('victory-screen')).toBeHidden();
    await page.evaluate(() => (document.querySelector('[data-testid=submit-button]') as HTMLButtonElement).click());
    await expect(page.getByTestId('victory-screen')).toHaveCount(1);
    await expect(page.getByTestId('victory-loot-seal')).toContainText('Missão selada de novo');
    await page.getByTestId('victory-next').click();
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.problemId)).toBe('rate-limiter');
  });

  test('movimento reduzido: tudo aparece de uma vez, sem nada voando', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openF1(page, { reduceMotion: true });
    await sealF1(page);
    await expect(page.getByTestId('victory-screen')).toHaveAttribute('data-still', 'true');
    expect(await page.evaluate(() => window.__GAME_STATE__.victory?.state)).toBe('done');
    await expect(page.getByTestId('victory-skip')).toBeHidden();
    expect(await page.locator('.sdq-fx-ring, .sdq-fx-sweep, .sdq-fx-rays').count()).toBe(0);
  });

  test('efeitos desligados também mostram tudo de uma vez', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openF1(page, { fxQuality: 'off' });
    await sealF1(page);
    await expect(page.getByTestId('victory-screen')).toHaveAttribute('data-still', 'true');
    expect(await page.evaluate(() => window.__GAME_STATE__.victory?.state)).toBe('done');
  });

  test('D1: o cartão de fim do chefe leva à vitória com o troféu, sem cartões empilhados', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await routePassJudge(page);
    await openBossMission(page, { reduceMotion: true });
    await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), MISSION_FIXTURES['delivery-app/great']!);
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.mission?.currentStepId)).toBeNull();
    await releaseHorde(page);
    await page.getByTestId('boss-intro-go').click();
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.boss?.status), { timeout: 20_000 }).toBe('won');
    await expect(page.getByTestId('boss-finish')).toBeVisible();
    await page.getByTestId('boss-finish').click();
    await expect(page.getByTestId('victory-screen')).toBeVisible();
    await expect(page.getByTestId('victory-title')).toHaveText('Chefe vencido!');
    await expect(page.getByTestId('victory-loot-boss')).toContainText('Troféu: Black Friday');
    await expect(page.getByTestId('boss-end')).toBeHidden();
    await expect(page.getByTestId('boss-intro')).toBeHidden();
    await expect(page.getByTestId('victory-next')).toHaveCount(0);
    await page.screenshot({ path: `${PRINTS}/desktop-vitoria-03-chefe.png` });
  });
  test('D1 great: a caixa de XP do veredito mostra o mesmo XP e a mesma quebra da vitória, estrelas incluídas', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await routePassJudge(page);
    await openBossMission(page, { reduceMotion: true });
    await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), MISSION_FIXTURES['delivery-app/great']!);
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.mission?.currentStepId)).toBeNull();
    await page.evaluate(() => (document.querySelector('[data-testid=submit-button]') as HTMLButtonElement).click());
    await expect(page.getByTestId('victory-screen')).toBeVisible();
    const lootXp = page.getByTestId('victory-loot-xp');
    const victoryXp = Number(await lootXp.getAttribute('data-xp'));
    const victoryParts = (await lootXp.locator('small').textContent())!.trim();
    expect(victoryParts).toMatch(/\+\d+ missão/);
    expect(victoryParts).toMatch(/\+\d+ estrelas/);
    await expect(lootXp).toContainText(`+${victoryXp.toLocaleString('pt-BR')} XP`);
    await closeVictory(page);
    const gained = page.getByTestId('result-xp-gained');
    await expect(gained).toHaveAttribute('data-xp', String(victoryXp));
    await expect(gained).toHaveText(`+${victoryXp.toLocaleString('pt-BR')} XP`);
    await expect(page.getByTestId('result-xp-parts')).toHaveText(victoryParts);
    const record = await page.evaluate(() => {
      const p = JSON.parse(localStorage.getItem('sdq-progress') ?? '{}');
      return p.quests['delivery-app'];
    });
    expect(record.stars.length).toBeGreaterThan(0);
  });
});

import { expect, test } from '@playwright/test';
import { MISSION_FIXTURES } from '../libs/shared/src/missions/fichas';
import { openBossMission, releaseHorde } from './boss-support';

/** AD-117: the last mission's horde is the Black Friday boss fight. */
test.describe('chefe Black Friday (D1)', () => {
  test('o desenho ótimo aguenta as quatro fases e derruba o chefe', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openBossMission(page);
    await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), MISSION_FIXTURES['delivery-app/great']!);
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.mission != null)).toBe(true);
    await releaseHorde(page);
    await expect(page.getByTestId('boss-intro')).toBeVisible();
    await expect(page.getByTestId('boss-intro')).toContainText('Black Friday');
    await expect(page.getByTestId('boss-bar')).toBeVisible();
    await expect(page.getByTestId('boss-hp')).toHaveAttribute('aria-valuenow', '100');
    await page.getByTestId('boss-intro-go').click();
    await expect(page.getByTestId('boss-intro')).toBeHidden();
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.boss?.status), { timeout: 20_000 }).toBe('won');
    await expect(page.getByTestId('boss-end')).toHaveAttribute('data-result', 'won');
    await expect(page.getByTestId('boss-end')).toContainText('Chefe derrotado');
    await expect(page.getByTestId('boss-bar')).toBeHidden();
  });

  test('com movimento reduzido o desenho ruim cede na segunda fase e o chefe diz quem cedeu', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openBossMission(page, { reduceMotion: true });
    await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), MISSION_FIXTURES['delivery-app/bad']!);
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.mission != null)).toBe(true);
    await releaseHorde(page);
    await expect(page.getByTestId('boss-intro')).toHaveAttribute('data-still', 'true');
    await expect(page.getByTestId('boss-bar')).toHaveAttribute('data-still', 'true');
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.boss?.status), { timeout: 20_000 }).toBe('lost');
    expect(await page.evaluate(() => window.__GAME_STATE__.boss?.phaseIndex)).toBe(1);
    await expect(page.getByTestId('boss-end')).toHaveAttribute('data-result', 'lost');
    await expect(page.getByTestId('boss-end')).toContainText('cedeu na fase 2');
    await expect(page.getByTestId('dock-load')).toContainText('×1,5');
    await expect(page.getByTestId('horde-life')).not.toHaveAttribute('data-state', 'ok');
    await expect(page.getByTestId('horde-life')).not.toContainText('inteira');
    expect(await page.evaluate(() => window.__GAME_STATE__.fx?.reduced)).toBe(true);
    expect(await page.locator('.sdq-fx-float, .sdq-fx-vignette').count()).toBe(0);
    await page.getByTestId('boss-retry').click();
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.boss?.status)).toBe('fighting');
  });
});

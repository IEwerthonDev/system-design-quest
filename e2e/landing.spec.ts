import { expect, test } from '@playwright/test';

test.describe('landing entry rule', () => {
  test('first visit → landing → play without sign-in → quest board; second visit goes straight to the board', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();
    await expect(page.getByTestId('landing')).toBeVisible();
    await expect(page.locator('h1')).toHaveCount(1);
    await page.getByTestId('landing-play-guest').click();
    await expect(page.getByTestId('problem-library')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('problem-library')).toBeVisible();
    await expect(page.getByTestId('landing')).toHaveCount(0);
  });

  test('/?intro=1 reopens the landing and the traffic slider updates the readout', async ({ page }) => {
    await page.goto('/?intro=1');
    await expect(page.getByTestId('landing')).toBeVisible();
    const readout = page.getByTestId('landing-readout');
    await expect(readout).toBeVisible();
    await page.getByTestId('landing-traffic').fill('1000');
    await expect(readout).toContainText(/gargalo|bottleneck|limite|capacity/i);
  });
});

import { expect, test } from '@playwright/test';

const SHARE =
  'sdq1.eyJ2IjoxLCJwcm9ibGVtSWQiOiJ1cmwtc2hvcnRlbmVyIiwiZ3JhcGgiOnsibm9kZXMiOlt7ImlkIjoiYSIsInR5cGUiOiJhcHBfc2VydmVyIiwibGFiZWwiOiJBcHAiLCJyZXBsaWNhcyI6MSwicG9zaXRpb24iOnsieCI6MCwieSI6MCwieiI6MH0sImNvbmZpZyI6eyJraW5kIjoiY29tcHV0ZSIsInN0YXRlbGVzcyI6dHJ1ZSwibWF4UnBzUGVyUmVwbGljYSI6MjAwMH19XSwiZWRnZXMiOltdLCJzaW11bGF0aW9uIjp7InJ1bm5pbmciOmZhbHNlLCJzcGVlZCI6MSwidHJhZmZpYyI6MSwicmVhZFJhdGlvIjo4MH19fQ';

test.describe('landing is the home (/) and the game lives in /play', () => {
  test('/ → Jogar agora → /play; browser back returns to the landing and forward to the board', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();
    await expect(page.getByTestId('landing')).toBeVisible();
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.getByTestId('landing-play-guest')).toHaveText('Jogar agora, sem login');
    await page.getByTestId('landing-play-guest').click();
    await expect(page).toHaveURL(/\/play$/);
    await expect(page.getByTestId('problem-library')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('landing')).toBeVisible();
    await expect(page.getByTestId('landing-play-guest')).toHaveText('Continuar jogando');
    await page.goForward();
    await expect(page.getByTestId('problem-library')).toBeVisible();
  });

  test('deep link to /play survives a refresh and never shows the landing', async ({ page }) => {
    await page.goto('/play');
    await expect(page.getByTestId('problem-library')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('problem-library')).toBeVisible();
    await expect(page.getByTestId('landing')).toBeHidden();
  });

  test('old links: /?intro=1 → /, /#share → /play with the shared design', async ({ page }) => {
    await page.goto('/?intro=1');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('landing')).toBeVisible();
    await page.goto('about:blank');
    await page.goto(`/#${SHARE}`);
    await expect(page).toHaveURL(/\/play$/);
    await expect(page.getByTestId('landing')).toBeHidden();
  });

  test('traffic slider runs the engine and PT/EN switches the page', async ({ page }) => {
    await page.goto('/');
    const readout = page.getByTestId('landing-readout');
    await expect(readout).toContainText('App Server é o gargalo');
    await page.getByTestId('landing-traffic').fill('1000');
    await expect(readout).toContainText('Load Balancer');
    await page.getByTestId('landing-locale-en').click();
    await expect(page.locator('h1')).toHaveText('Build the system. Survive the horde.');
    await expect(page).toHaveTitle('Systems Grimoire · build the system, survive the horde');
    await expect(readout).toContainText('bottleneck');
  });

  test('"Ver apresentação" on the board goes back to /', async ({ page }) => {
    await page.goto('/play');
    await page.getByTestId('library-intro-link').click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('landing')).toBeVisible();
  });
});

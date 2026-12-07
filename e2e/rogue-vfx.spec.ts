import { expect, test, type Page } from '@playwright/test';

/**
 * Effects of the Ultimato (docs/design/VFX.md §2.2, AD-068): the curse that lands stays on the board as a mark and
 * in words, and the relic it pays is said after it, with effects on or with "Reduzir movimento" on. Needs VITE_ULTIMATUM_ENABLED=true.
 */
const rogue = (page: Page) => page.evaluate(() => window.__SDQ_E2E__!.getGameState().rogue ?? null);
const fx = (page: Page) => page.evaluate(() => window.__SDQ_E2E__!.getGameState().fx ?? null);

for (const reduced of [false, true]) {
  test(`Ultimato: maldição pega fica marcada no tabuleiro e dita em texto (${reduced ? 'movimento reduzido' : 'efeitos ligados'})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => {
      window.localStorage.setItem('sdq-intro-seen', '1');
      window.localStorage.setItem('sdq-e2e-wave-ms', '600');
    });
    await page.goto('/play?ultimato=123');
    test.skip(!(await page.getByTestId('rogue-hud').waitFor({ timeout: 10_000 }).then(() => true, () => false)), 'Ultimato desligado neste build (VITE_ULTIMATUM_ENABLED)');

    for (let i = 0; i < 4 && (await rogue(page))?.status === 'building'; i++) {
      const before = JSON.stringify((await rogue(page))?.lastWave ?? null);
      await page.getByTestId('rogue-start-wave').click();
      await expect.poll(async () => JSON.stringify((await rogue(page))?.lastWave ?? null)).not.toBe(before);
      const skip = page.getByTestId('rogue-wave-skip');
      if (await skip.isVisible().catch(() => false)) await skip.click();
      await expect.poll(async () => (await fx(page))?.last ?? '', { timeout: 12_000 }).toMatch(/^rogue\.wave\.(cleared|wounded)/);
    }
    expect((await rogue(page))?.status).toBe('crossroads');
    expect((await fx(page))?.reduced).toBe(reduced);

    /* every text the status line shows, in order: the line moves on by itself, so reading it once can miss one */
    await page.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { __fxSeen: string[] }).__fxSeen = seen;
      const el = document.querySelector('[data-testid="fx-status"]')!;
      const note = (): void => {
        const text = el.textContent ?? '';
        if (text && seen[seen.length - 1] !== text) seen.push(text);
      };
      new MutationObserver(note).observe(el, { childList: true, subtree: true, characterData: true });
    });
    await page.getByTestId('rogue-card-0').click();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await rogue(page))?.status).toBe('building');
    const onNode = page.locator('[data-testid="fx-curse"]');
    const onBoard = page.locator('[data-testid="fx-board-curse"]');
    await expect.poll(async () => (await onNode.count()) + (await onBoard.count()), { timeout: 5000 }).toBeGreaterThan(0);
    /* card 0 of seed 123 pays a relic: the status line says the curse first and the relic after it, never one over the other */
    const seen = () => page.evaluate(() => (window as unknown as { __fxSeen: string[] }).__fxSeen);
    await expect.poll(async () => (await seen()).some((x) => x.includes('Relíquia ganha')), { timeout: 6000 }).toBe(true);
    const order = await seen();
    const curse = order.findIndex((x) => x.includes('Maldição'));
    expect(curse).toBeGreaterThanOrEqual(0);
    expect(order.findIndex((x) => x.includes('Relíquia ganha'))).toBeGreaterThan(curse);
  });
}

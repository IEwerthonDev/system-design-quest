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
    /* a luta corre por baixo da apresentação: grava a vida que a barra mostra desde que aparece (ler depois é corrida) */
    await page.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { __bossHpSeen: string[] }).__bossHpSeen = seen;
      const read = (): void => {
        const bar = document.querySelector<HTMLElement>('[data-testid="boss-bar"]');
        const hp = document.querySelector<HTMLElement>('[data-testid="boss-hp"]')?.getAttribute('aria-valuenow');
        if (bar && !bar.hidden && hp != null && seen[seen.length - 1] !== hp) seen.push(hp);
      };
      new MutationObserver(read).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'aria-valuenow'] });
    });
    await releaseHorde(page);
    await expect(page.getByTestId('boss-intro')).toBeVisible();
    await expect(page.getByTestId('boss-intro')).toContainText('Black Friday');
    await expect(page.getByTestId('boss-bar')).toBeVisible();
    /* a barra do chefe entra cheia */
    expect(await page.evaluate(() => (window as unknown as { __bossHpSeen: string[] }).__bossHpSeen[0])).toBe('100');
    await page.getByTestId('boss-intro-go').click();
    await expect(page.getByTestId('boss-intro')).toBeHidden();
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.boss?.status), { timeout: 20_000 }).toBe('won');
    await expect(page.getByTestId('boss-end')).toHaveAttribute('data-result', 'won');
    await expect(page.getByTestId('boss-end')).toContainText('Chefe derrotado');
    await expect(page.getByTestId('boss-bar')).toBeHidden();
  });

  test('os avisos da luta na linha de status nunca cobrem um cartão do desenho (desktop 1440×900)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openBossMission(page, { reduceMotion: true });
    await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), MISSION_FIXTURES['delivery-app/great']!);
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.mission != null)).toBe(true);
    await releaseHorde(page, 2);
    await page.getByTestId('boss-intro-go').click();
    await page.evaluate(() => {
      const w = window as unknown as { __statusHits: string[]; __statusSeen: string[] };
      w.__statusHits = [];
      w.__statusSeen = [];
      window.setInterval(() => {
        const status = document.querySelector<HTMLElement>('[data-testid="fx-status"][data-on]');
        if (!status) return;
        const s = status.getBoundingClientRect();
        w.__statusSeen.push(status.innerText);
        for (const card of document.querySelectorAll<HTMLElement>('.sdq-node[data-node-id]')) {
          const r = card.getBoundingClientRect();
          if (s.left < r.right - 1 && r.left < s.right - 1 && s.top < r.bottom - 1 && r.top < s.bottom - 1) w.__statusHits.push(`${status.innerText.slice(0, 40)} × ${card.dataset.nodeId}`);
        }
      }, 50);
    });
    await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.boss?.status), { timeout: 30_000 }).toBe('won');
    const { hits, seen } = await page.evaluate(() => {
      const w = window as unknown as { __statusHits: string[]; __statusSeen: string[] };
      return { hits: [...new Set(w.__statusHits)], seen: [...new Set(w.__statusSeen)] };
    });
    expect(seen.some((t) => /Fúria do carrinho/.test(t))).toBe(true);
    expect(hits).toEqual([]);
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

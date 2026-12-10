import { expect, test, type Page } from '@playwright/test';
import { PRINTS } from './contract-support';
import { openF1, sealF1 } from './victory-support';

/** AD-119 nos seis tamanhos de MOBILE.md §6: a tela de vitória cabe, não rola de lado e as ações ficam à mão. */
async function measure(page: Page) {
  await page.evaluate(async () => {
    const card = document.querySelector('.sdq-victory__card');
    await Promise.all((card?.getAnimations() ?? []).map((a) => a.finished.catch(() => undefined)));
  });
  return page.evaluate(() => {
    const rect = (el: Element | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    };
    const card = rect(document.querySelector('.sdq-victory__card'));
    const buttons = [...document.querySelectorAll<HTMLElement>('[data-testid="victory-screen"] button')]
      .filter((b) => getComputedStyle(b).display !== 'none' && !b.hidden)
      .map((b) => ({ id: b.dataset.testid, ...rect(b)! }));
    const list = document.querySelector<HTMLElement>('[data-testid="victory-loot"]');
    return {
      card,
      buttons,
      vw: window.innerWidth,
      vh: window.innerHeight,
      scrollX: document.documentElement.scrollWidth > window.innerWidth + 1,
      listScrolls: list ? list.scrollHeight > list.clientHeight + 1 : false,
      listVisible: list ? list.clientHeight : 0,
    };
  });
}

test('vitória no celular: cabe na tela, sem rolagem lateral, ações ≥ 44 px e visíveis', { tag: '@smoke' }, async ({ page }, info) => {
  await openF1(page);
  await sealF1(page);
  const revealing = await measure(page);
  const skip = revealing.buttons.find((b) => b.id === 'victory-skip');
  expect(skip, 'Pular aparece durante a revelação').toBeTruthy();
  expect(skip!.h).toBeGreaterThanOrEqual(44);
  expect(skip!.w).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: `${PRINTS}/${info.project.name}-vitoria-01-revelando.png` });
  await page.getByTestId('victory-skip').tap();
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.victory?.state)).toBe('done');
  const m = await measure(page);
  expect(m.scrollX).toBe(false);
  expect(m.card).not.toBeNull();
  expect(m.card!.x).toBeGreaterThanOrEqual(0);
  expect(m.card!.y).toBeGreaterThanOrEqual(0);
  expect(m.card!.x + m.card!.w).toBeLessThanOrEqual(m.vw + 1);
  expect(m.card!.y + m.card!.h).toBeLessThanOrEqual(m.vh + 1);
  expect(m.listVisible, 'o espólio mostra pelo menos um item inteiro').toBeGreaterThanOrEqual(56);
  for (const b of m.buttons) {
    expect(b.h, `${b.id} alto o bastante`).toBeGreaterThanOrEqual(44);
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.x + b.w).toBeLessThanOrEqual(m.vw + 1);
    expect(b.y + b.h).toBeLessThanOrEqual(m.vh + 1);
  }
  expect(m.buttons.map((b) => b.id)).toEqual(['victory-next', 'victory-review', 'victory-replay', 'victory-details']);
  await page.screenshot({ path: `${PRINTS}/${info.project.name}-vitoria-02-espolio.png` });
  if (m.listScrolls) {
    await page.getByTestId('victory-loot-runes').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('victory-loot-runes')).toBeInViewport();
  }
  await page.getByTestId('victory-details').tap();
  await expect(page.getByTestId('victory-screen')).toBeHidden();
  await expect(page.getByTestId('result-seal')).toHaveAttribute('data-sealed', 'true');
});

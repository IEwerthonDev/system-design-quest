import { expect, test, type Page } from '@playwright/test';

/**
 * Quadro de missões nos seis tamanhos de MOBILE.md §6 (projetos mobile do playwright.config.ts): com uma missão
 * bloqueada à vista e o Diagnóstico do dia aberto, nada rola na horizontal, nenhum alvo tem menos de 44px e girar não recarrega.
 */
const PROGRESS = JSON.stringify({ v: 2, quests: { 'url-shortener': { problemId: 'url-shortener', bestScore: 88, bestVerdict: 'PASS', bestXp: 88, updatedAt: '2026-12-01T00:00:00.000Z', modes: ['study'], locales: ['pt-BR'], firstPassAt: '2026-12-01T00:00:00.000Z', sealed: true } }, incidents: {}, achievements: {}, counters: { comparisons: 0, survivedEvents: [] } });

async function openBoard(page: Page) {
  await page.addInitScript((progress) => {
    try {
      window.localStorage.setItem('sdq-intro-seen', '1');
      window.localStorage.setItem('sdq-progress', progress);
    } catch {
      /* sandboxed frame */
    }
  }, PROGRESS);
  await page.goto('/play');
  await expect(page.getByTestId('problem-library')).toBeVisible();
  await expect(page.getByTestId('library-diagnosis-cta')).toBeVisible();
}

async function audit(page: Page) {
  return page.evaluate(() => {
    const vis = (el: Element) => {
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && !el.closest('[aria-hidden="true"]');
    };
    const small: string[] = [];
    for (const el of document.querySelectorAll('button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="tab"], [role="button"]')) {
      if (!vis(el) || el.closest('svg')) continue;
      const r = el.getBoundingClientRect();
      const inlineLink = el.tagName === 'A' && getComputedStyle(el).display === 'inline';
      if ((r.width < 43.5 || r.height < 43.5) && !inlineLink) small.push(`${el.getAttribute('aria-label') ?? el.textContent?.trim()} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    const tiny: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent?.trim() || !vis(el) || el.closest('svg, script, style')) continue;
      if (parseFloat(getComputedStyle(el).fontSize) < 12) tiny.push(n.textContent.trim().slice(0, 20));
    }
    const scroller = document.querySelector('.sdq-library__scroll')!;
    return {
      hscroll: document.scrollingElement!.scrollWidth > innerWidth + 1 || scroller.scrollWidth > scroller.clientWidth + 1,
      small,
      tiny,
    };
  });
}

test.describe('Quadro de missões no celular e no tablet (MOBILE.md §4.6)', () => {
  test('locked mission and open diagnosis: no horizontal scroll, every target ≥ 44px, no text under 12px', async ({ page }) => {
    await openBoard(page);
    await expect(page.getByTestId('problem-lock-delivery-app')).toBeVisible();
    const r = await audit(page);
    expect(r.hscroll).toBe(false);
    expect(r.small).toEqual([]);
    expect(r.tiny).toEqual([]);
  });

  test('rotating keeps the page (no reload) and the diagnosis in view', async ({ page }) => {
    await openBoard(page);
    const vp = page.viewportSize()!;
    await page.evaluate(() => {
      (window as unknown as { __noReload: number }).__noReload = 1;
      document.querySelector('[data-testid="library-diagnosis"]')!.scrollIntoView({ block: 'start' });
    });
    await page.setViewportSize({ width: vp.height, height: vp.width });
    expect((await audit(page)).hscroll).toBe(false);
    await page.setViewportSize(vp);
    const after = await page.evaluate(() => ({
      kept: (window as unknown as { __noReload?: number }).__noReload === 1,
      diagnosis: !!document.querySelector('[data-testid="library-diagnosis-cta"]'),
    }));
    expect(after).toEqual({ kept: true, diagnosis: true });
  });
});

test('"Minhas sessões" no cabeçalho: rótulo inteiro na tela ou botão só de ícone com o nome acessível, nunca texto cortado', async ({ page }) => {
  await openBoard(page);
  const btn = page.getByTestId('library-open-sessions');
  await expect(btn).toBeVisible();
  await expect(btn).toHaveAccessibleName('Minhas sessões');
  const m = await btn.evaluate((b) => {
    const r = b.getBoundingClientRect();
    const label = b.querySelector<HTMLElement>('.sdq-library__sessions-label')!;
    const l = label.getBoundingClientRect();
    const shown = getComputedStyle(label).display !== 'none' && l.width > 0;
    const whole = !shown || (label.scrollWidth <= label.clientWidth + 1 && l.left >= r.left - 0.5 && l.right <= r.right + 0.5 && l.width > 20);
    return { whole, inView: r.left >= 0 && r.right <= window.innerWidth + 0.5 };
  });
  expect(m).toEqual({ whole: true, inView: true });
});

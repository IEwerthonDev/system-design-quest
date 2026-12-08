import { expect, test, type Page } from '@playwright/test';
import { MISSION_FIXTURES } from '../libs/shared/src/missions/fichas';

/** Diagnóstico conferido, armadilhas no resultado, entrevista no fim do tempo e glossário (AD-090). Prints com PRINTS_DIR. */
const PRINTS = process.env.PRINTS_DIR;
const SIZES = [
  { tag: 'desktop', viewport: { width: 1440, height: 900 } },
  { tag: 'mobile', viewport: { width: 390, height: 844 } },
];

const F1_SEALED = JSON.stringify({
  v: 2,
  quests: { 'url-shortener': { problemId: 'url-shortener', bestScore: 90, bestVerdict: 'PASS', bestXp: 100, updatedAt: '2026-12-01T00:00:00.000Z', modes: ['study'], locales: ['pt-BR'], sealed: true } },
  incidents: {},
  achievements: {},
  counters: { comparisons: 0, survivedEvents: [] },
});

async function seed(page: Page, progress: string | null): Promise<void> {
  await page.addInitScript((p) => {
    try {
      window.localStorage.setItem('sdq-intro-seen', '1');
      window.localStorage.setItem('sdq-locale', 'pt-BR');
      if (p && !window.localStorage.getItem('sdq-progress')) window.localStorage.setItem('sdq-progress', p);
    } catch {
      /* sandboxed frame */
    }
  }, progress);
}

async function shot(page: Page, name: string): Promise<void> {
  if (PRINTS) await page.screenshot({ path: `${PRINTS}/${name}.png` });
}

async function toCanvas(page: Page, action: string): Promise<void> {
  await page.goto('/play');
  await page.getByTestId(action).click();
  if (action.startsWith('problem-interview-')) {
    // AD-114: the interview keeps the classic order (ask → sums → requirements → drawing).
    await page.getByTestId('briefing-start').click();
    await page.getByTestId('estimate-skip').click();
    await page.getByTestId('requirements-advance').click();
    if (await page.getByTestId('requirements-advance').isVisible()) await page.getByTestId('requirements-advance').click();
  }
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.phase)).toBe('canvas');
}

const PARTIAL = { verdict: 'PARTIAL', score: 55, summary: 'ok', nextStep: '', strengths: [], criticalIssues: [], improvements: [], requirementCoverage: [], judgeDebate: { rigorous: '', pragmatic: '', consensus: '' } };

for (const size of SIZES) {
  test.describe(`aprendizado (${size.tag})`, () => {
    test.use({ viewport: size.viewport });

    test('o Diagnóstico do dia confere o conserto no desenho do jogador', async ({ page }) => {
      await seed(page, F1_SEALED);
      await page.goto('/play');
      await page.getByTestId('library-diagnosis-cta').click();
      await expect(page.getByTestId('diagnosis-check')).toBeVisible();
      await page.getByTestId('diagnosis-check-btn').click();
      await expect(page.getByTestId('diagnosis-result')).toContainText('Ainda quebra');
      await shot(page, `diagnostico-ainda-quebra-${size.tag}`);
      const fixed = await page.evaluate(() => {
        const g = window.__SDQ_E2E__!.getGraph();
        return { ...g, nodes: g.nodes.map((n) => (n.type === 'client_web' || n.type === 'client_mobile' ? n : { ...n, replicas: Math.max(2, (n.replicas ?? 1) * 2) })) };
      });
      await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), fixed);
      await page.getByTestId('diagnosis-check-btn').click();
      await expect(page.getByTestId('diagnosis-result')).toContainText('Consertado');
      await expect(page.getByTestId('diagnosis-streak')).toBeVisible();
      await shot(page, `diagnostico-consertado-${size.tag}`);
    });

    test('o resultado lista as armadilhas clássicas em que o desenho caiu', async ({ page }) => {
      await page.route('**/api/judge', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PARTIAL) }));
      await seed(page, null);
      await toCanvas(page, 'problem-study-url-shortener');
      await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), MISSION_FIXTURES['url-shortener/bad']!);
      await page.evaluate(() => (document.querySelector('[data-testid=submit-button]') as HTMLButtonElement).click());
      if (await page.getByTestId('submit-goals-send').isVisible().catch(() => false)) await page.getByTestId('submit-goals-send').click();
      const traps = page.getByTestId('result-pitfalls');
      await expect(traps).toContainText('Esquecer que a carga é de leitura');
      await traps.scrollIntoViewIfNeeded();
      await shot(page, `armadilhas-resultado-${size.tag}`);
    });

    test('na entrevista, o fim dos 45 minutos oferece enviar sem forçar', async ({ page }) => {
      await page.route('**/api/judge', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PARTIAL) }));
      await page.clock.install();
      await seed(page, null);
      await toCanvas(page, 'problem-interview-url-shortener');
      await page.evaluate((g) => window.__SDQ_E2E__!.setGraph(g), MISSION_FIXTURES['url-shortener/ok']!);
      await page.clock.fastForward('46:00');
      await expect(page.getByTestId('interview-expired-submit')).toBeVisible();
      await expect(page.getByTestId('interview-timer')).toHaveAttribute('data-state', 'over');
      await shot(page, `entrevista-fim-do-tempo-${size.tag}`);
      await page.getByTestId('interview-expired-submit').click();
      if (await page.getByTestId('submit-goals-send').isVisible().catch(() => false)) await page.getByTestId('submit-goals-send').click();
      await expect(page.getByTestId('result-seal')).toBeVisible();
    });

    test('o glossário da missão abre com os termos dela', async ({ page }) => {
      await seed(page, F1_SEALED);
      await toCanvas(page, 'problem-study-rate-limiter');
      await page.keyboard.press('g');
      await expect(page.getByTestId('glossary-term-token-bucket')).toBeVisible();
      await shot(page, `glossario-${size.tag}`);
    });
  });
}

import { expect, test, type Page } from '@playwright/test';

/** Link curto do desenho (AD-125): `/api/share*` sempre mockado aqui; o servidor tem os próprios testes. */
const SLUG = 'abcDEF12';
const URL_SHORT = `https://systems-grimoire.vercel.app/d/${SLUG}`;

const graph = {
  nodes: [
    { id: 'c', type: 'client_web', label: 'Usuários', position: { x: 0, y: 0 } },
    { id: 'l', type: 'load_balancer', label: 'Balanceador', position: { x: 300, y: 0 } },
    { id: 'a', type: 'app_server', label: 'API', position: { x: 600, y: 0 } },
  ],
  edges: [
    { id: 'e1', from: 'c', to: 'l', direction: 'forward' },
    { id: 'e2', from: 'l', to: 'a', direction: 'forward' },
  ],
};
const design = { v: 1, problemId: 'url-shortener', title: 'Encurtador do e2e', graph };

async function mockShared(page: Page, status = 200): Promise<void> {
  await page.route('**/api/share?slug=*', (route) =>
    route.fulfill(status === 200 ? { json: { slug: SLUG, design } } : { status, json: { error: 'Not found' } }),
  );
}

async function noHorizontalScroll(page: Page): Promise<void> {
  const { scroll, width } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: window.innerWidth }));
  expect(scroll).toBeLessThanOrEqual(width);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('sdq-intro-seen', '1'));
});

test('Compartilhar publica o desenho e mostra o link curto para copiar', { tag: '@smoke' }, async ({ page }) => {
  let posted: { problemId?: string; graph?: { nodes: unknown[] } } | null = null;
  await page.route('**/api/share', async (route) => {
    posted = route.request().postDataJSON() as typeof posted;
    await route.fulfill({ status: 201, json: { slug: SLUG, url: URL_SHORT } });
  });
  await page.goto('/play');
  await page.getByTestId('library-sandbox-cta').click();
  await expect(page.getByTestId('sim-start')).toBeVisible();
  await page.evaluate((g) => (window as unknown as { __BLUEPRINT__: { setGraph(x: unknown): void } }).__BLUEPRINT__.setGraph(g), graph);
  await page.getByTestId('canvas-more').click();
  await page.getByTestId('share-design').click();
  await expect(page.getByTestId('share-link-ready')).toBeVisible();
  await expect(page.getByTestId('share-link-field')).toHaveValue(URL_SHORT);
  expect(posted!.problemId).toBe('__sandbox__');
  expect(posted!.graph!.nodes).toHaveLength(3);
  const copy = await page.getByTestId('share-link-copy').boundingBox();
  expect(copy!.height).toBeGreaterThanOrEqual(44);
});

test('sem servidor, Compartilhar cai no link por hash', async ({ page }) => {
  await page.route('**/api/share', (route) => route.fulfill({ status: 503, json: { error: 'Service unavailable' } }));
  await page.goto('/play');
  await page.getByTestId('library-sandbox-cta').click();
  await expect(page.getByTestId('sim-start')).toBeVisible();
  await page.getByTestId('canvas-more').click();
  await page.getByTestId('share-design').click();
  await expect(page.getByTestId('share-copy-failed')).toBeVisible();
  await expect(page.getByTestId('share-link-field')).toHaveValue(/#sdq1\./);
});

test('?d=<slug> abre só-leitura e "Abrir no meu canvas" vira um canvas editável com as mesmas peças', { tag: '@smoke' }, async ({ page }) => {
  await mockShared(page);
  await page.goto(`/play?d=${SLUG}`);
  await expect(page.getByTestId('shared-view')).toBeVisible();
  await expect(page.getByTestId('shared-view-title')).toHaveText('Encurtador do e2e');
  await expect(page.getByTestId('shared-view-stats')).toContainText('req/s');
  await expect(page.getByTestId('component-palette')).toHaveCount(0);
  await expect(page.getByTestId('canvas-more')).toHaveCount(0);
  await expect(page.locator('[data-testid="blueprint-canvas"]')).toHaveAttribute('data-locked', 'true');
  const state = await page.evaluate(() => ({ shared: window.__GAME_STATE__.sharedView, nodes: window.__GAME_STATE__.graph.nodes.length, running: window.__GAME_STATE__.graph.simulation?.running }));
  expect(state).toEqual({ shared: { slug: SLUG, readOnly: true, nodes: 3, edges: 2 }, nodes: 3, running: true });

  await page.getByTestId('shared-fork').click();
  await expect(page.getByTestId('shared-view')).toHaveCount(0);
  await expect(page).toHaveURL(/\/play$/);
  await expect(page.getByTestId('canvas-more')).toBeVisible();
  await expect(page.locator('[data-testid="blueprint-canvas"]')).not.toHaveAttribute('data-locked', 'true');
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.graph.nodes.length)).toBe(3);
  expect(await page.evaluate(() => ({ problemId: window.__GAME_STATE__.problemId, shared: window.__GAME_STATE__.sharedView ?? null }))).toEqual({ problemId: 'url-shortener', shared: null });
});

test('/d/<slug> no navegador segue para o app (share-open.js)', async ({ page }) => {
  await mockShared(page);
  await page.route(`**/d/${SLUG}`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!DOCTYPE html><html><head><meta property="og:title" content="x"><meta name="sg-open" content="/play?d=${SLUG}"><script src="/share-open.js"></script></head><body></body></html>`,
    }),
  );
  await page.goto(`/d/${SLUG}`);
  await expect(page).toHaveURL(new RegExp(`/play\\?d=${SLUG}$`));
  await expect(page.getByTestId('shared-view')).toBeVisible();
});

test('slug que não existe volta ao Quadro com aviso', { tag: '@smoke' }, async ({ page }) => {
  await mockShared(page, 404);
  await page.goto('/play?d=zzzzzzzz');
  await expect(page.getByTestId('problem-library')).toBeVisible();
  await expect(page.getByTestId('shared-view-missing')).toBeVisible();
  await expect(page).toHaveURL(/\/play$/);
});

for (const [width, height] of [
  [390, 844],
  [844, 390],
  [820, 1180],
  [1440, 900],
] as const) {
  test(`só-leitura em ${width}×${height}: sem rolagem lateral, painel na tela e alvos ≥ 44 px`, { tag: '@smoke' }, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockShared(page);
    await page.goto(`/play?d=${SLUG}`);
    await expect(page.getByTestId('shared-view')).toBeVisible();
    await noHorizontalScroll(page);
    const panel = (await page.getByTestId('shared-view').boundingBox())!;
    // AD-126: o enquadramento desconta o painel (no celular em pé a folha cobria o desenho)
    await expect
      .poll(() =>
        page.evaluate((p) => {
          const rects = [...document.querySelectorAll('.sdq-node')].map((el) => el.getBoundingClientRect());
          return rects.every((r) => r.right <= p.x || r.left >= p.x + p.width || r.bottom <= p.y || r.top >= p.y + p.height);
        }, panel),
      )
      .toBe(true);
    expect(panel.x).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(width);
    expect(panel.y + panel.height).toBeLessThanOrEqual(height);
    for (const id of ['shared-fork', 'shared-exit']) {
      const b = (await page.getByTestId(id).boundingBox())!;
      expect(b.height, id).toBeGreaterThanOrEqual(44);
      expect(b.x + b.width, id).toBeLessThanOrEqual(width);
      expect(b.y + b.height, id).toBeLessThanOrEqual(height);
    }
  });
}

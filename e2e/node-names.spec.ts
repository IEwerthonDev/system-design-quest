import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/**
 * Nomes das peças no cartão (AD-128): o link do PoE 2 (`/d/egZfFxuJ`) tinha nomes cortados como
 * "Instance Manager (por gateway)" e "Login (Steam/PSN/XBL/Epic)". Agora o nome quebra em até 2 linhas,
 * o complemento entre parênteses vira subtítulo e a fonte desce um degrau antes de cortar.
 * `/api/share*` mockado como no share-link.spec.
 */
const SLUG = 'poe2Nome';
const FIXTURES = join(__dirname, '..', 'libs', 'shared', 'src', 'share', 'fixtures');
type FixtureNode = { id: string; label: string };
const fixture = (name: string) => JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), 'utf8')) as { nodes: FixtureNode[] };
/* poe2-hoje é o desenho do link de produção; o 1.0 tem os nomes mais longos ("Character DB (shard por conta)") */
const fixtures = { 'poe2-hoje': fixture('poe2-hoje'), 'poe2-1.0': fixture('poe2-1.0') };

async function mockShared(page: Page, graph: { nodes: FixtureNode[] }): Promise<void> {
  const design = { v: 1, problemId: '__sandbox__', title: 'PoE 2', graph };
  await page.route('**/api/share?slug=*', (route) => route.fulfill({ json: { slug: SLUG, design } }));
}

async function setTier(page: Page, tier: 'near' | 'far'): Promise<void> {
  await page.evaluate((scale) => {
    const bp = (window as unknown as { __BLUEPRINT__: { zoomAt(s: number, x: number, y: number): void } }).__BLUEPRINT__;
    const r = document.querySelector('[data-testid="blueprint-canvas"]')!.getBoundingClientRect();
    bp.zoomAt(scale, r.left + r.width / 2, r.top + r.height / 2);
  }, tier === 'near' ? 1 : 0.4);
  await expect(page.getByTestId('blueprint-canvas')).toHaveAttribute('data-zoom-level', tier);
}

/** Tudo o que estiver errado nos nomes dos cartões, em texto (lista vazia = ok). */
async function nameProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const bad: string[] = [];
    for (const card of document.querySelectorAll<HTMLElement>('.sdq-node')) {
      const full = card.dataset.label ?? '';
      const label = card.querySelector<HTMLElement>('.sdq-node__label')!;
      if (label.scrollHeight > label.clientHeight + 1) bad.push(`${full}: passa de 2 linhas (${label.scrollHeight}>${label.clientHeight})`);
      if (label.scrollWidth > label.clientWidth) bad.push(`${full}: transborda na largura (${label.scrollWidth}>${label.clientWidth})`);
      if ((label.textContent ?? '').replace(/\s+/g, ' ').trim() !== full.trim()) bad.push(`${full}: leitor de tela ouve "${label.textContent}"`);
      const sub = card.querySelector<HTMLElement>('.sdq-node__sub');
      if (sub && !sub.hidden) {
        /* sem folga de 1 px: largura fracionária do texto (Range) contra a caixa, em px CSS; "…" aparece com qualquer fração */
        const range = document.createRange();
        range.selectNodeContents(sub);
        const text = range.getBoundingClientRect().width;
        const box = sub.getBoundingClientRect().width;
        const over = sub.clientWidth > 0 ? ((text - box) * sub.clientWidth) / box : 0;
        if (sub.scrollWidth > sub.clientWidth || over > 0.05) bad.push(`${full}: subtítulo "${sub.textContent}" cortado (+${over.toFixed(2)} px)`);
      }
      const tip = card.querySelector<HTMLElement>('.sdq-node__full');
      if (tip?.textContent !== full.trim()) bad.push(`${full}: dica com "${tip?.textContent}"`);
      const box = card.getBoundingClientRect();
      const vertical = !!card.closest('.sdq-blueprint--v');
      for (const h of card.querySelectorAll<HTMLElement>('.sdq-node__handle')) {
        const r = h.getBoundingClientRect();
        const off = vertical ? r.left + r.width / 2 - (box.left + box.width / 2) : r.top + r.height / 2 - (box.top + box.height / 2);
        if (Math.abs(off) > 1.5) bad.push(`${full}: conector fora do centro (${off.toFixed(1)} px)`);
      }
    }
    return bad;
  });
}

const sizes = [
  { width: 390, height: 844, touch: true },
  { width: 844, height: 390, touch: true },
  { width: 820, height: 1180, touch: false },
  { width: 1440, height: 900, touch: false },
] as const;

for (const { width, height, touch } of sizes) {
  test.describe(`${width}×${height}${touch ? ' (toque)' : ''}`, () => {
    test.use({ viewport: { width, height }, ...(touch ? { isMobile: true, hasTouch: true } : {}) });

    test.beforeEach(async ({ page }) => {
      await page.addInitScript(() => window.localStorage.setItem('sdq-intro-seen', '1'));
    });

    for (const [name, graph] of Object.entries(fixtures)) {
      test(`${name}: nenhum nome cortado, perto e longe; parênteses viram subtítulo`, { tag: '@smoke' }, async ({ page }) => {
        const withSub = graph.nodes.filter((n) => /\s\([^()]+\)$/.test(n.label));
        await mockShared(page, graph);
        await page.goto(`/play?d=${SLUG}`);
        await expect(page.getByTestId('shared-view')).toBeVisible();
        await expect(page.locator('.sdq-node')).toHaveCount(graph.nodes.length);
        await page.evaluate(() => document.fonts.ready);
        for (const tier of ['near', 'far'] as const) {
          await setTier(page, tier);
          await expect.poll(() => nameProblems(page), { message: `zoom ${tier}` }).toEqual([]);
          for (const n of withSub) {
            const sub = page.locator(`[data-node-id="${n.id}"] [data-testid="node-label-sub"]`);
            await expect(sub).toBeVisible();
            await expect(sub).toHaveText(n.label.slice(n.label.lastIndexOf('(') + 1, -1));
          }
        }
        // o texto salvo no grafo não muda
        const labels = await page.evaluate(() => window.__GAME_STATE__.graph.nodes.map((n: { label: string }) => n.label));
        expect(labels).toEqual(graph.nodes.map((n) => n.label));
      });
    }
  });
}

test.describe('nome completo a um gesto', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('sdq-intro-seen', '1'));
  });

  test('desktop: nome que nem o degrau menor comporta mostra a dica com o nome inteiro no hover', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/play');
    await page.getByTestId('library-sandbox-cta').click();
    await expect(page.getByTestId('sim-start')).toBeVisible();
    const long = 'Serviço de reconciliação de inventário entre todas as ligas sazonais e permanentes';
    await page.evaluate(
      (label) =>
        (window as unknown as { __BLUEPRINT__: { setGraph(x: unknown): void } }).__BLUEPRINT__.setGraph({
          nodes: [{ id: 'x', type: 'app_server', label, position: { x: 200, y: 200 } }],
          edges: [],
        }),
      long,
    );
    const card = page.locator('[data-node-id="x"]');
    await expect(card.locator('.sdq-node__label')).toHaveAttribute('data-fit', 'clip');
    await expect(card).toHaveAttribute('data-name-cut', '');
    await card.locator('.sdq-node__label').hover();
    await expect(page.getByTestId('node-fullname-x')).toBeVisible();
    await expect(page.getByTestId('node-fullname-x')).toHaveText(long);
  });

  test.describe('toque', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    test('tocar no cartão seleciona e o Inspetor mostra o nome inteiro no topo', async ({ page }) => {
      await page.goto('/play');
      await page.getByTestId('library-sandbox-cta').click();
      await expect(page.getByTestId('sim-start')).toBeVisible();
      const long = 'Character DB (shard por conta e por liga)';
      await page.evaluate(
        (label) =>
          (window as unknown as { __BLUEPRINT__: { setGraph(x: unknown): void } }).__BLUEPRINT__.setGraph({
            nodes: [{ id: 'db', type: 'sql_db', label, position: { x: 0, y: 0 } }],
            edges: [],
          }),
        long,
      );
      await page.getByTestId('canvas-fit').click();
      await page.locator('[data-node-id="db"] .sdq-node__socket').tap();
      await expect(page.getByTestId('inspector-name')).toHaveText(long);
      await expect(page.getByTestId('inspector-name')).toBeInViewport();
    });
  });
});

test('Inspetor: aviso de nome longo a partir de 32 caracteres, sem bloquear', { tag: '@smoke' }, async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('sdq-intro-seen', '1'));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/play');
  await page.getByTestId('library-sandbox-cta').click();
  await expect(page.getByTestId('sim-start')).toBeVisible();
  await page.evaluate(() =>
    (window as unknown as { __BLUEPRINT__: { setGraph(x: unknown): void } }).__BLUEPRINT__.setGraph({
      nodes: [{ id: 'a', type: 'app_server', label: 'API', position: { x: 200, y: 200 } }],
      edges: [],
    }),
  );
  await page.locator('[data-node-id="a"] .sdq-node__socket').click();
  await page.getByTestId('component-configure').click();
  const input = page.getByTestId('config-label');
  await expect(input).toHaveValue('API');
  const hint = page.getByTestId('config-label-hint');
  await expect(hint).toBeHidden();
  await input.fill('a'.repeat(31));
  await expect(hint).toBeHidden();
  const name = 'Instance Manager (por gateway) ×9';
  expect(name.length).toBeGreaterThanOrEqual(32);
  await input.fill(name);
  await expect(hint).toBeVisible();
  await expect(hint).toHaveText('Nomes com mais de ~32 caracteres podem aparecer cortados no desenho.');
  await input.press('Enter');
  await expect.poll(() => page.evaluate(() => window.__GAME_STATE__.graph.nodes[0]?.label)).toBe(name);
  await expect(page.locator('[data-node-id="a"] [data-testid="node-label"]')).toContainText('Instance Manager (por gateway) ×9');
  await expect(page.getByTestId('inspector-name')).toHaveText(name);
});

test.describe('palavras inteiras no nome com muitas peças', () => {
  test.use({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });

  const types = ['client_web', 'dns', 'cdn', 'load_balancer', 'api_gateway', 'app_server', 'worker', 'cache_redis', 'sql_db', 'message_queue', 'monitoring', 'logging'];
  const labels = ['Cliente web', 'DNS', 'CDN', 'Balanceador', 'API Gateway', 'Serviço de pedidos', 'Worker', 'Cache', 'Banco SQL', 'Fila', 'Monitoramento', 'Logs'];
  const graph = {
    nodes: types.map((type, i) => ({ id: `n${i}`, type, label: labels[i]!, replicas: 1, position: { x: (i % 4) * 330, y: Math.floor(i / 4) * 260 } })),
    edges: [
      ['n0', 'n1'], ['n0', 'n2'], ['n2', 'n3'], ['n3', 'n4'], ['n4', 'n5'], ['n5', 'n7'], ['n5', 'n8'], ['n5', 'n9'], ['n9', 'n6'], ['n5', 'n10'], ['n5', 'n11'],
    ].map(([from, to]) => ({ id: `${from}-${to}`, from: from!, to: to!, direction: 'forward' })),
  };

  test('enquadrado, "Balanceador" e "Monitoramento" não quebram no meio da palavra', async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('sdq-intro-seen', '1'));
    await mockShared(page, graph);
    await page.goto(`/play?d=${SLUG}`);
    await expect(page.getByTestId('shared-view')).toBeVisible();
    await expect(page.locator('.sdq-node')).toHaveCount(12);
    await page.evaluate(() => document.fonts.ready);
    const fit = page.getByTestId('canvas-fit');
    if (await fit.isVisible()) await fit.click();
    /* cada palavra cabe sozinha na linha: um retângulo só por palavra (getClientRects do Range) */
    const split = () =>
      page.evaluate((words) => {
        const out: string[] = [];
        const seen = new Set<string>();
        for (const label of document.querySelectorAll<HTMLElement>('.sdq-node__label')) {
          const node = [...label.childNodes].find((c) => c.nodeType === Node.TEXT_NODE && words.some((w) => c.textContent!.includes(w)));
          if (!node) continue;
          for (const word of words) {
            const at = node.textContent!.indexOf(word);
            if (at < 0) continue;
            seen.add(word);
            const range = document.createRange();
            range.setStart(node, at);
            range.setEnd(node, at + word.length);
            const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
            if (lines.size !== 1) out.push(`${word}: ${lines.size} linhas (fit=${label.dataset.fit})`);
          }
        }
        for (const word of words) if (!seen.has(word)) out.push(`${word}: não está em nenhum cartão`);
        return out;
      }, ['Balanceador', 'Monitoramento']);
    await expect.poll(split, { message: 'enquadrar' }).toEqual([]);
    await expect.poll(() => nameProblems(page), { message: 'enquadrar' }).toEqual([]);
  });
});

test.describe('link só-leitura com 12 peças (url-shortener)', () => {
  test.use({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2, locale: 'pt-BR' });

  /* design "4-over" do post (12 peças) com "Balanceador" no LB e "Monitoramento" na coluna mais à direita:
     em produção o "Monitoramento" saiu "Monitorament / o" com a fonte do tamanho das outras */
  const at = (x: number, y: number) => ({ x, y });
  const nodes = [
    { id: 'client', type: 'client_web', label: 'Usuários', replicas: 1, position: at(0, 200) },
    { id: 'cdn', type: 'cdn', label: 'CDN', replicas: 1, position: at(300, 0) },
    { id: 'waf', type: 'waf', label: 'WAF', replicas: 2, position: at(300, 400) },
    { id: 'gw', type: 'api_gateway', label: 'API Gateway', replicas: 4, position: at(600, 200) },
    { id: 'lb', type: 'load_balancer', label: 'Balanceador', replicas: 4, position: at(900, 200) },
    { id: 'ms1', type: 'app_server', label: 'Serviço de criação', replicas: 30, position: at(1200, 0) },
    { id: 'ms2', type: 'app_server', label: 'Serviço de redirect', replicas: 40, position: at(1200, 400) },
    { id: 'k', type: 'kafka', label: 'Kafka (eventos de clique)', replicas: 3, position: at(1500, 0) },
    { id: 'cache', type: 'cache_redis', label: 'Cache', replicas: 6, position: at(1500, 400) },
    { id: 'search', type: 'search_engine', label: 'Busca de links', replicas: 6, position: at(1800, 0) },
    { id: 'db', type: 'sql_db', label: 'Banco (32 shards × 3)', replicas: 3, position: at(1800, 400) },
    { id: 'mon', type: 'monitoring', label: 'Monitoramento', replicas: 2, position: at(2100, 200) },
  ];
  const pairs = [
    ['client', 'cdn'], ['client', 'waf'], ['cdn', 'gw'], ['waf', 'gw'], ['gw', 'lb'], ['lb', 'ms1'], ['lb', 'ms2'],
    ['ms1', 'k'], ['ms2', 'cache'], ['ms2', 'db'], ['ms1', 'db'], ['k', 'search'], ['ms1', 'mon'], ['ms2', 'mon'],
  ];
  const graph = { nodes, edges: pairs.map(([from, to]) => ({ id: `${from}-${to}`, from: from!, to: to!, direction: 'forward' })) };

  test('cada palavra numa linha só, ou reticências com o nome inteiro na dica; nunca partida sem hífen', async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('sdq-intro-seen', '1'));
    const design = { v: 1, problemId: 'url-shortener', title: '12 peças', graph, notes: [], lang: 'pt-BR' };
    await page.route('**/api/share?slug=*', (route) => route.fulfill({ json: { slug: SLUG, design } }));
    await page.goto(`/play?d=${SLUG}`);
    await expect(page.getByTestId('shared-view')).toBeVisible();
    await expect(page.locator('.sdq-node')).toHaveCount(12);
    /* por palavra: quantas linhas o Range dela ocupa; se mais de uma, se a quebra caiu num hífen (&shy;);
       se ela não cabe na caixa, se o cartão marcou o corte e o nome inteiro está na dica e no title */
    const problems = () =>
      page.evaluate(() => {
        const out: string[] = [];
        for (const card of document.querySelectorAll<HTMLElement>('.sdq-node')) {
          const full = card.dataset.label ?? '';
          const label = card.querySelector<HTMLElement>('.sdq-node__label')!;
          const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
          for (let t = walker.nextNode(); t; t = walker.nextNode()) {
            if (t.parentElement?.closest('.sdq-node__sr')) continue;
            const text = t.textContent ?? '';
            for (const m of text.matchAll(/[^\s]+/g)) {
              const range = document.createRange();
              range.setStart(t, m.index!);
              range.setEnd(t, m.index! + m[0].length);
              const rects = [...range.getClientRects()].filter((r) => r.width > 0);
              const lines = new Set(rects.map((r) => Math.round(r.top))).size;
              const word = m[0].replace(/­/g, '');
              if (lines > 1 && !m[0].includes('­')) out.push(`${full}: "${word}" partida em ${lines} linhas sem hífen (fit=${label.dataset.fit})`);
              const box = label.getBoundingClientRect();
              const right = Math.max(...rects.map((r) => r.right));
              if (right > box.right + 0.5) {
                const tip = card.querySelector('.sdq-node__full')?.textContent;
                if (!('nameCut' in card.dataset) || tip !== full || label.title !== full)
                  out.push(`${full}: "${word}" cortada sem o nome inteiro na dica (fit=${label.dataset.fit})`);
              }
            }
          }
        }
        return out;
      });
    await expect.poll(problems).toEqual([]);
    await page.evaluate(() => document.fonts.ready);
    const fit = page.getByTestId('canvas-fit');
    if (await fit.isVisible()) await fit.click();
    await expect.poll(problems, { message: 'enquadrado' }).toEqual([]);
    /* as duas palavras do caso estão nos cartões e cada uma ocupa uma linha só */
    for (const id of ['lb', 'mon']) {
      const lines = await page.locator(`[data-node-id="${id}"] .sdq-node__label`).evaluate((label) => {
        const range = document.createRange();
        range.selectNodeContents(label.firstChild!);
        return new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size;
      });
      expect(lines, id).toBe(1);
    }
  });
});

test('canvas editável: palavra que nem no mínimo cabe ganha reticências, inteira numa linha, com o nome na dica', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('sdq-intro-seen', '1'));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/play');
  await page.getByTestId('library-sandbox-cta').click();
  await expect(page.getByTestId('sim-start')).toBeVisible();
  const long = 'Monitoramentodeinfraestruturadistribuída';
  await page.evaluate(
    (label) =>
      (window as unknown as { __BLUEPRINT__: { setGraph(x: unknown): void } }).__BLUEPRINT__.setGraph({
        nodes: [{ id: 'm', type: 'monitoring', label, position: { x: 200, y: 200 } }],
        edges: [],
      }),
    long,
  );
  const card = page.locator('[data-node-id="m"]');
  const label = card.locator('.sdq-node__label');
  await expect(label).toHaveAttribute('data-fit', 'clip');
  await expect(card).toHaveAttribute('data-name-cut', '');
  await expect(label).toHaveAttribute('title', long);
  const m = await label.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el.firstChild!);
    const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size;
    const cs = getComputedStyle(el);
    /* a palavra passa da caixa (medida) e a caixa é um bloco de uma linha com reticências: a combinação que desenha "…" */
    return { lines, wider: el.scrollWidth > el.clientWidth, display: cs.display, whiteSpace: cs.whiteSpace, overflow: cs.textOverflow, wrap: cs.overflowWrap };
  });
  expect(m).toEqual({ lines: 1, wider: true, display: 'block', whiteSpace: 'nowrap', overflow: 'ellipsis', wrap: 'normal' });
  await label.hover();
  await expect(page.getByTestId('node-fullname-m')).toHaveText(long);
  await label.screenshot({ path: test.info().outputPath('reticencias.png') });
});

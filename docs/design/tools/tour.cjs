// Tour production SDQ and capture screenshots (read-only).
const { chromium } = require(require('path').resolve(__dirname, '../../../node_modules/playwright-core'));
const OUT = require('path').resolve(__dirname, '../shots');
const URL = process.env.SDQ_URL || 'https://system-design-quest.vercel.app';

const GRAPH = {
  nodes: [
    { id: 'c', type: 'client_web', label: 'Web', position: { x: 80, y: 260 } },
    { id: 'lb', type: 'load_balancer', label: 'Load Balancer', position: { x: 340, y: 260 } },
    { id: 'app', type: 'app_server', label: 'App Server', replicas: 3, position: { x: 600, y: 160 } },
    { id: 'cache', type: 'cache_redis', label: 'Redis', position: { x: 860, y: 80 } },
    { id: 'db', type: 'sql_db', label: 'Postgres', position: { x: 860, y: 340 } },
    { id: 'mq', type: 'message_queue', label: 'Queue', position: { x: 600, y: 440 } },
  ],
  edges: [
    { id: 'e1', from: 'c', to: 'lb', direction: 'forward' },
    { id: 'e2', from: 'lb', to: 'app', direction: 'forward' },
    { id: 'e3', from: 'app', to: 'cache', direction: 'forward' },
    { id: 'e4', from: 'app', to: 'db', direction: 'forward' },
    { id: 'e5', from: 'app', to: 'mq', direction: 'forward' },
  ],
};

async function shot(page, name) {
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log('shot', name);
}

async function tryClick(page, testId) {
  const el = page.getByTestId(testId).first();
  try {
    await el.click({ timeout: 4000 });
    return true;
  } catch {
    console.log('miss', testId);
    return false;
  }
}

async function run(viewport, tag) {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    args: ['--no-sandbox', `--proxy-server=${process.env.HTTPS_PROXY || ''}`, '--ignore-certificate-errors'],
  });
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    isMobile: tag === 'mobile',
    hasTouch: tag === 'mobile',
    ignoreHTTPSErrors: true,
  });
  const page = await ctx.newPage();
  await page.goto(URL, { waitUntil: 'networkidle', timeout: 60000 });
  await shot(page, `${tag}-01-home`);
  // onboarding?
  if (await page.getByTestId('onboarding-panel').isVisible().catch(() => false)) {
    await tryClick(page, 'onboarding-skip');
    await shot(page, `${tag}-02-home-after-onboarding`);
  }
  await page.mouse.wheel(0, 900);
  await shot(page, `${tag}-03-home-scrolled`);
  await page.mouse.wheel(0, -2000);

  await tryClick(page, 'library-open-sessions');
  await shot(page, `${tag}-04-sessions`);
  await page.goto(URL, { waitUntil: 'networkidle' });

  await tryClick(page, 'problem-study-url-shortener');
  await shot(page, `${tag}-05-briefing`);
  await tryClick(page, 'briefing-start');
  await shot(page, `${tag}-06-requirements`);
  await tryClick(page, 'requirements-advance');
  await shot(page, `${tag}-07-canvas-empty`);
  await page.evaluate((g) => window.__SDQ_E2E__ && window.__SDQ_E2E__.setGraph(g), GRAPH);
  await shot(page, `${tag}-08-canvas-graph`);
  // start sim if there's a start button
  const start = page.locator('[data-testid*="sim-start"], [data-testid="sim-toggle"]').first();
  if (await start.count()) {
    await start.click().catch(() => {});
    await shot(page, `${tag}-09-canvas-sim`);
  }
  if (await tryClick(page, 'chaos-lab-fab')) await shot(page, `${tag}-10-chaos`);
  await page.keyboard.press('Escape');
  if (await tryClick(page, 'chaos-lab-collapse')) {}
  if (await tryClick(page, 'mentor-fab')) await shot(page, `${tag}-11-mentor`);
  await tryClick(page, 'mentor-collapse');
  if (await tryClick(page, 'live-metrics-fab')) await shot(page, `${tag}-12-metrics`);
  await tryClick(page, 'live-metrics-collapse');
  if (tag === 'mobile' && (await tryClick(page, 'palette-fab'))) await shot(page, `${tag}-13-palette`);
  await page.keyboard.press('Escape');
  await tryClick(page, 'palette-collapse');
  // submit -> result (mock judge in prod when no key)
  if (await tryClick(page, 'submit-button')) {
    await page.waitForTimeout(2500);
    await shot(page, `${tag}-14-submit`);
    const confirm = page.locator('[data-testid*="confirm"]').first();
    if (await confirm.count()) await confirm.click().catch(() => {});
    await page.waitForTimeout(6000);
    await shot(page, `${tag}-15-result`);
  }
  // Speedrun header/timer
  await page.goto(URL, { waitUntil: 'networkidle' });
  if (await tryClick(page, 'problem-speedrun-url-shortener')) {
    await page.waitForTimeout(800);
    await tryClick(page, 'briefing-start');
    await tryClick(page, 'requirements-advance');
    await page.evaluate((g) => window.__SDQ_E2E__ && window.__SDQ_E2E__.setGraph(g), GRAPH);
    await shot(page, `${tag}-16-speedrun-canvas`);
  }
  await page.goto(URL, { waitUntil: 'networkidle' });
  const rank = page.locator('[data-testid^="problem-ranking-"]').first();
  if (await rank.count()) {
    await rank.click().catch(() => {});
    await shot(page, `${tag}-17-ranking`);
  }
  await browser.close();
}

(async () => {
  await run({ width: 1440, height: 900 }, 'desktop');
  await run({ width: 390, height: 844 }, 'mobile');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

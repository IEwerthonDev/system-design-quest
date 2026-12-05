// Prints de mockups/marca/runas-v2.html (desktop 1440x900, mobile 390x844 @2x).
// Uso: node docs/design/tools/runas_v2_shoot.cjs <pasta-de-saida> [caminho-do-playwright-core]
const path = require('path');
const out = path.resolve(process.argv[2] || '.');
const { chromium } = require(process.argv[3] || path.resolve(__dirname, '../../../node_modules/playwright-core'));
const page = path.resolve(__dirname, '../mockups/marca/runas-v2.html');
(async () => {
  require('fs').mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', `--proxy-server=${process.env.HTTPS_PROXY || ''}`, '--ignore-certificate-errors'] });
  for (const [tag, viewport, mobile] of [['desktop', { width: 1440, height: 900 }, false], ['mobile', { width: 390, height: 844 }, true]]) {
    const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1, ignoreHTTPSErrors: true });
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(`file://${page}`, { waitUntil: 'networkidle' });
    await p.evaluate(async () => { for (const i of document.images) { i.loading = 'eager'; } await document.fonts.ready; });
    await p.evaluate(async () => { window.scrollTo(0, document.body.scrollHeight); await new Promise((r) => setTimeout(r, 400)); window.scrollTo(0, 0); });
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${out}/runas-v2-${tag}.png` });
    await p.screenshot({ path: `${out}/runas-v2-${tag}-full.png`, fullPage: true });
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    console.log(tag, `overflowX=${overflow}`, errs.join('|'));
    await ctx.close();
  }
  await browser.close();
})();

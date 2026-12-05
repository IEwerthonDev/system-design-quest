// Prints de mockups/marca/{marca,runas}.html (desktop 1440x900, mobile 390x844 @2x).
// Uso: node docs/design/tools/marca_shoot.cjs <pasta-de-saida> [caminho-do-playwright-core]
const path = require('path');
const out = path.resolve(process.argv[2] || '.');
const { chromium } = require(process.argv[3] || path.resolve(__dirname, '../../../node_modules/playwright-core'));
const M = path.resolve(__dirname, '../mockups/marca');
(async () => {
  require('fs').mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', `--proxy-server=${process.env.HTTPS_PROXY || ''}`, '--ignore-certificate-errors'] });
  for (const [tag, viewport, mobile] of [['desktop', { width: 1440, height: 900 }, false], ['mobile', { width: 390, height: 844 }, true]]) {
    const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1, ignoreHTTPSErrors: true });
    for (const name of ['marca', 'runas']) {
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(e.message));
      await page.goto(`file://${M}/${name}.html`, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${out}/${name}-${tag}.png` });
      await page.screenshot({ path: `${out}/${name}-${tag}-full.png`, fullPage: true });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      console.log(name, tag, `overflowX=${overflow}`, errs.join('|'));
      await page.close();
    }
    await ctx.close();
  }
  await browser.close();
})();

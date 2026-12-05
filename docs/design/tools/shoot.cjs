// Gera os PNGs oficiais dos mockups (desktop 1440x900, mobile 390x844 @2x).
const { chromium } = require(require('path').resolve(__dirname, '../../../node_modules/playwright-core'));
const M = require('path').resolve(__dirname, '../mockups');
const shots = [
  // [arquivo, página, query, fullDesktop, fullMobile]
  ['landing', 'landing', '', true, true],
  ['home', 'home', '', true, true],
  ['canvas', 'canvas', '', false, false],
  ['result', 'result', '', false, true],
  ['runes', 'runes', '', true, true],
];
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', `--proxy-server=${process.env.HTTPS_PROXY || ''}`, '--ignore-certificate-errors'] });
  for (const [tag, vp, mobile] of [['desktop', { width: 1440, height: 900 }, false], ['mobile', { width: 390, height: 844 }, true]]) {
    const ctx = await browser.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1, ignoreHTTPSErrors: true });
    const extra = mobile ? [['canvas-sheet', 'canvas', '?sheet=1', false, false]] : [];
    for (const [name, p, q, fd, fm] of [...shots, ...extra]) {
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(e.message));
      await page.goto(`file://${M}/${p}.html${q}`, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${M}/${name}-${tag}.png` });
      if (mobile ? fm : fd) await page.screenshot({ path: `${M}/${name}-${tag}-full.png`, fullPage: true });
      const fonts = await page.evaluate(() => ['Grenze Gotisch', 'Alegreya Sans', 'JetBrains Mono'].map((f) => `${f}:${document.fonts.check(`16px "${f}"`)}`).join(' '));
      console.log(name, tag, fonts, errs.join('|'));
      await page.close();
    }
    await ctx.close();
  }
  await browser.close();
})();

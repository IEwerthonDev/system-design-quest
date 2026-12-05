// Usage: node review.cjs <outdir> page1 page2 ...  -> 3 viewports, viewport + fullPage shots
const { chromium } = require(require('path').resolve(__dirname, '../../../node_modules/playwright-core'));
const M = require('path').resolve(__dirname, '../mockups');
const [out, ...pages] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', `--proxy-server=${process.env.HTTPS_PROXY || ''}`, '--ignore-certificate-errors'] });
  for (const [tag, vp, mobile] of [['d', { width: 1440, height: 900 }, false], ['t', { width: 768, height: 1024 }, true], ['m', { width: 390, height: 844 }, true]]) {
    const ctx = await browser.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1, ignoreHTTPSErrors: true });
    for (const p of pages) {
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(e.message));
      await page.goto(`file://${M}/${p}.html`, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${out}/${p}-${tag}.png` });
      await page.screenshot({ path: `${out}/${p}-${tag}-full.png`, fullPage: true });
      const info = await page.evaluate(() => {
        const sw = document.documentElement.scrollWidth, cw = document.documentElement.clientWidth;
        const small = [...document.querySelectorAll('button, a, [role=button], input, select, summary')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 44 || r.width < 44); }).map(e => (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 20) + ':' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height));
        return { hscroll: sw > cw, h: document.documentElement.scrollHeight, small: small.slice(0, 15), nsmall: small.length };
      });
      console.log(p, tag, JSON.stringify(info), errs.join('|'));
      await page.close();
    }
    await ctx.close();
  }
  await browser.close();
})();

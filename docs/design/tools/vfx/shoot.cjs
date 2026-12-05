// Prints e vídeos de mockups/vfx/vfx.html.
// Uso: node docs/design/tools/vfx/shoot.cjs <pasta-de-saida> [prints|videos|tudo] [caminho-do-playwright-core] [vídeos separados por vírgula]
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const out = path.resolve(process.argv[2] || '.');
const what = process.argv[3] || 'tudo';
const { chromium } = require(process.argv[4] || path.resolve(__dirname, '../../../../node_modules/playwright-core'));
const URL = 'file://' + path.resolve(__dirname, '../../mockups/vfx/vfx.html');
const DESK = { width: 1440, height: 900 }, MOB = { width: 390, height: 844 };
const ARGS = ['--no-sandbox', `--proxy-server=${process.env.HTTPS_PROXY || ''}`, '--ignore-certificate-errors', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

async function open(ctx, query = '') {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(URL + query, { waitUntil: 'networkidle' });
  await page.waitForSelector('html[data-ready="1"]', { timeout: 20000 });
  await page.evaluate(() => document.fonts.ready);
  return page;
}
const play = (page, name, arg) => page.evaluate(([n, a]) => { window.__p = a == null ? SGFX.play(n) : SGFX.play(n, a); }, [name, arg]);
const settle = (page) => page.evaluate(() => window.__p);

// [arquivo, passos]; passo = [efeito, arg|null, espera-ms] ou ['reduced'] ou ['shot']
const STILLS = [
  ['repouso', []],
  ['invocacao', [['summon', null, 640]]],
  ['fio-de-mana', [['summon', null, 1200], ['edge', null, 300]]],
  ['simulacao', [['sim', null, 1400]]],
  ['gargalo', [['heat', null, 4600]]],
  ['queda', [['sim', null, 900], ['down', null, 520]]],
  ['queda-desvio', [['sim', null, 900], ['down', null, 1700]]],
  ['encruzilhada', [['summon', null, 1100], ['crossroads', null, 1300]]],
  ['maldicao', [['curse', null, 1050]]],
  ['onda-chegando', [['sim', null, 900], ['wave', null, 650]]],
  ['onda-limpa', [['sim', null, 600], ['heat', null, 3700], ['clear', null, 650]]],
  ['onda-ferida', [['wound', null, 260]]],
  ['bencao', [['boon', null, 900]]],
  ['bencao-orbe', [['boon', 1, 1820]]],
  ['vitoria', [['victory', null, 900]]],
  ['derrota', [['sim', null, 900], ['defeat', null, 2200]]],
  ['meta-cumprida', [['goal', null, 1500]]],
  ['xp-nivel', [['xp', null, 980]]],
  ['conquista', [['ach', null, 950]]],
  ['reduzido-gargalo', [['reduced'], ['heat', null, 300]]],
  ['reduzido-queda', [['reduced'], ['sim', null, 200], ['down', null, 400]]],
];
const VIDEOS = [
  ['invocacao', [['summon', null, 1400], ['edge', null, 1200]]],
  ['gargalo', [['sim', null, 900], ['heat', null, 5200]]],
  ['queda', [['sim', null, 1200], ['heat', null, 3300], ['down', null, 2400]]],
  ['encruzilhada-maldicao', [['summon', null, 1000], ['crossroads', 0, 4400]]],
  ['onda', [['sim', null, 900], ['wave', null, 2200], ['wound', null, 1600], ['clear', null, 2600]]],
  ['bencao', [['boon', 1, 3200]]],
  ['vitoria', [['sim', null, 800], ['victory', null, 4200]]],
  ['derrota', [['sim', null, 1000], ['defeat', null, 3800]]],
  ['progresso', [['goal', null, 2700], ['xp', null, 2200], ['ach', null, 2600]]],
  ['reduzido', [['reduced'], ['summon', null, 900], ['sim', null, 600], ['heat', null, 900], ['down', null, 1100], ['clear', null, 1800]]],
];

async function steps(page, list) {
  for (const s of list) {
    if (s[0] === 'reduced') { await page.evaluate(() => SGFX.applyReduced(true)); continue; }
    await play(page, s[0], s[1]);
    await page.waitForTimeout(s[2]);
  }
}

async function prints(browser) {
  for (const [tag, viewport, mobile] of [['desktop', DESK, false], ['mobile', MOB, true]]) {
    const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1, ignoreHTTPSErrors: true });
    for (const [name, list] of STILLS) {
      const page = await open(ctx);
      await page.waitForTimeout(250);
      await steps(page, list);
      const stage = await page.$('#stage');
      if (name === 'repouso') {
        await page.screenshot({ path: `${out}/${name}-${tag}.png` });
        await page.screenshot({ path: `${out}/${name}-${tag}-full.png`, fullPage: true });
        const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        console.log(tag, 'overflowX', ov, 'renderer', await page.evaluate(() => SGFX.renderer));
      } else await stage.screenshot({ path: `${out}/${name}-${tag}.png` });
      await page.close();
    }
    await ctx.close();
  }
}

async function videos(browser) {
  const tmp = path.join(out, '_webm');
  fs.mkdirSync(tmp, { recursive: true });
  const only = process.argv[5] ? process.argv[5].split(',') : null;
  const runs = VIDEOS.filter((v) => !only || only.includes(v[0])).map((v) => [...v, 'desktop', DESK, false]).concat([['mobile-tour', [['summon', null, 1300], ['edge', null, 900], ['heat', null, 4200], ['down', null, 2200], ['clear', null, 2400], ['victory', null, 3200]], 'mobile', MOB, true]]).filter((r) => !only || only.includes(r[0]));
  for (const [name, list, tag, viewport, mobile] of runs) {
    const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1, ignoreHTTPSErrors: true, recordVideo: { dir: tmp, size: viewport } });
    const page = await open(ctx);
    const box = await (await page.$('#stage')).boundingBox();
    await page.waitForTimeout(400);
    const t0 = Date.now();
    await steps(page, list);
    const vid = page.video();
    await page.close(); await ctx.close();
    const webm = await vid.path();
    const mp4 = `${out}/${name}${tag === 'mobile' ? '' : '-desktop'}.mp4`;
    const crop = tag === 'mobile' ? `crop=${MOB.width}:${Math.min(MOB.height, Math.round(box.y + box.height + 40))}:0:0` : `crop=${Math.round(box.width) & ~1}:${Math.round(box.height) & ~1}:${Math.round(box.x)}:${Math.round(box.y)}`;
    try {
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '0.9', '-i', webm, '-vf', `${crop},scale=trunc(iw/2)*2:trunc(ih/2)*2`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4]);
      console.log('video', path.basename(mp4), ((Date.now() - t0) / 1000).toFixed(1) + 's');
    } catch (e) { fs.copyFileSync(webm, mp4.replace(/\.mp4$/, '.webm')); console.log('ffmpeg falhou; webm salvo', e.message); }
  }
  fs.rmSync(tmp, { recursive: true, force: true });
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ARGS });
  if (what !== 'videos') await prints(browser);
  if (what !== 'prints') await videos(browser);
  await browser.close();
})();

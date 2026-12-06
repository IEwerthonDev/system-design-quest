// Auditoria mobile dos mockups: 6 tamanhos (retrato, paisagem, tablet) com toque emulado.
// Mede rolagem horizontal, alvos < 44px, texto < 12px, controles cortados ou cobertos,
// quanto do canvas sobra e o campo com teclado virtual (altura reduzida). Salva print de cada tela.
// Uso: node docs/design/tools/mobile/audit.cjs <pasta-de-saida> [filtro] [caminho-do-playwright-core]
// App rodando (vite preview/dev): AUDIT_APP_URL=http://127.0.0.1:4300 audita a landing (/) e o Quadro (/play) no lugar dos mockups
// (mais as páginas de AUDIT_APP_PAGES);
// na landing confere também o CTA na primeira dobra e a rotação sem recarregar (posição do slider mantida).
const path = require('path');
const fs = require('fs');
const out = path.resolve(process.argv[2] || '.');
const filter = process.argv[3] && process.argv[3] !== '-' ? new RegExp(process.argv[3]) : null;
const { chromium } = require(process.argv[4] || path.resolve(__dirname, '../../../../node_modules/playwright-core'));
const M = path.resolve(__dirname, '../../mockups');

const SIZES = [
  ['retrato-390x844', 390, 844, 3],
  ['retrato-360x780', 360, 780, 3],
  ['paisagem-844x390', 844, 390, 3],
  ['paisagem-780x360', 780, 360, 3],
  ['tablet-820x1180', 820, 1180, 2],
  ['tablet-1180x820', 1180, 820, 2],
];

const APP = process.env.AUDIT_APP_URL ? process.env.AUDIT_APP_URL.replace(/\/$/, '') : null;
const APP_PAGES = { 'app/landing.html': '/', 'app/play.html': '/play' };
// AUDIT_APP_PAGES=/termos.html,/404.html acrescenta páginas estáticas do app (Termos, Privacidade, Status, 404).
// AUDIT_APP_STORAGE=<arquivo.json> semeia o localStorage antes de cada página (ex.: F2 selada para abrir o Ultimato,
// com AUDIT_APP_PAGES=/play?ultimato=123 para auditar a corrida).
for (const extra of (process.env.AUDIT_APP_PAGES || '').split(',').map((s) => s.trim()).filter(Boolean)) {
  APP_PAGES[`app/${extra.replace(/^\/+/, '').replace(/[^a-z0-9]+/gi, '-').replace(/-html$/, '') || 'raiz'}.html`] = extra;
}

const PAGES = APP ? Object.keys(APP_PAGES) : [
  ...fs.readdirSync(path.join(M, 'canvas-v2')).filter((f) => f.endsWith('.html')).map((f) => `canvas-v2/${f}`),
  ...['trilha', 'painel-missao', 'painel-missao-parado'].map((f) => `missoes/${f}.html`),
  ...['hud', 'bencao-hud', 'escolha', 'bencao'].map((f) => `roguelike/${f}.html`),
  'landing-v2/landing.html',
  'vfx/vfx.html',
];

// campos que a pessoa digita no celular; o teste encolhe a viewport como o teclado faz no Android
const FIELDS = ['.msim .field input', '.mrail .field input', '.sheet--componentes input', '#mq', '.search input', 'input[type="search"]', 'input[inputmode]'];

function measure() {
  const vw = innerWidth, vh = innerHeight;
  const vis = (el) => {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && !el.closest('[aria-hidden="true"]');
  };
  const label = (el) => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || el.className || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 40);
  const scroller = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/(auto|scroll)/.test(s.overflowY + s.overflowX) && (p.scrollHeight > p.clientHeight + 1 || p.scrollWidth > p.clientWidth + 1)) return true;
    }
    return false;
  };
  const docScroll = document.scrollingElement.scrollHeight > vh + 1;
  const res = { hscroll: document.scrollingElement.scrollWidth > vw + 1, small: [], tiny: [], cut: [], covered: [] };
  const sel = 'button, a[href], input:not([type="hidden"]), select, textarea, [role="tab"], [role="button"], summary, [tabindex="0"]';
  for (const el of document.querySelectorAll(sel)) {
    if (!vis(el) || el.closest('.rn, .world, svg, .edges, .minimap')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 43.5 || r.height < 43.5) {
      if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') {
        if (r.height < 24) res.small.push(`${label(el)} (${Math.round(r.width)}x${Math.round(r.height)}, link no texto)`);
      } else if (!(el.type === 'range' && r.width >= 44)) res.small.push(`${label(el)} (${Math.round(r.width)}x${Math.round(r.height)})`);
    }
    const out = r.left < -1 || r.right > vw + 1 || r.top < -1 || r.bottom > vh + 1;
    if (out && !scroller(el) && !docScroll) res.cut.push(`${label(el)} (${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)})`);
    else if (!out) {
      const x = Math.min(vw - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(vh - 1, Math.max(0, r.top + r.height / 2));
      const hit = document.elementFromPoint(x, y);
      if (hit && hit !== el && !el.contains(hit) && !hit.contains(el) && !hit.closest('label')?.contains(el)) {
        const tag = (hit.className && hit.className.baseVal === undefined ? String(hit.className) : hit.tagName).split(' ')[0];
        if (!/scrim/.test(tag)) res.covered.push(`${label(el)} sob ${tag}`);
      }
    }
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!n.textContent.trim() || seen.has(el) || !vis(el) || el.closest('svg, .edges, .minimap, script, style')) continue;
    seen.add(el);
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs < 12) res.tiny.push(`"${n.textContent.trim().slice(0, 24)}" ${fs}px`);
  }
  const cv = document.querySelector('.canvas, #canvas, .stage canvas, canvas');
  if (cv && vis(cv)) {
    const r = cv.getBoundingClientRect();
    const w = Math.max(0, Math.min(vw, r.right) - Math.max(0, r.left)), h = Math.max(0, Math.min(vh, r.bottom) - Math.max(0, r.top));
    res.canvas = { w: Math.round(w), h: Math.round(h), pct: Math.round((100 * w * h) / (vw * vh)) };
  }
  const css = [...document.styleSheets].map((s) => { try { return [...s.cssRules].map((r) => r.cssText).join('\n'); } catch { return ''; } }).join('\n');
  res.safe = ['top', 'right', 'bottom', 'left'].filter((k) => css.includes(`safe-area-inset-${k}`));
  res.dvh = /\d(d|s|l)vh/.test(css);
  return res;
}

async function landingChecks(page, w, h) {
  const cta = await page.getByTestId('landing-play-guest').boundingBox();
  const ctaFold = !!cta && cta.y >= 0 && cta.y + cta.height <= h && cta.x >= 0 && cta.x + cta.width <= w;
  await page.getByTestId('landing-traffic').fill('800');
  await page.waitForTimeout(150);
  const before = await page.evaluate(() => { window.__noReload = 1; return document.querySelector('#lp-rps').textContent; });
  await page.setViewportSize({ width: h, height: w });
  await page.waitForTimeout(250);
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(250);
  const after = await page.evaluate(() => ({ rps: document.querySelector('#lp-rps').textContent, kept: window.__noReload === 1, value: document.querySelector('#lp-traffic').value }));
  await page.getByTestId('landing-traffic').fill('546');
  await page.waitForTimeout(100);
  return { ctaFold, rotation: { ok: after.kept && after.rps === before && after.value === '800', before, after: after.rps } };
}

async function keyboard(page, w, h) {
  const kb = w > h ? Math.round(h * 0.55) : Math.round(h * 0.4);
  for (const s of FIELDS) {
    const el = await page.$(s);
    if (!el || !(await el.isVisible())) continue;
    await page.setViewportSize({ width: w, height: h - kb });
    await el.focus();
    await page.waitForTimeout(150);
    const r = await el.evaluate((e) => { const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, vh: innerHeight }; });
    await page.setViewportSize({ width: w, height: h });
    return { field: s, kb, ok: r.top >= 0 && r.bottom <= r.vh, top: Math.round(r.top), bottom: Math.round(r.bottom), vh: r.vh };
  }
  return null;
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', `--proxy-server=${process.env.HTTPS_PROXY || ''}`, '--ignore-certificate-errors', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const report = {};
  for (const [tag, w, h, dpr] of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: dpr, ignoreHTTPSErrors: true });
    if (process.env.AUDIT_APP_STORAGE) {
      const seed = JSON.parse(fs.readFileSync(process.env.AUDIT_APP_STORAGE, 'utf8'));
      await ctx.addInitScript((s) => { for (const [k, v] of Object.entries(s)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); }, seed);
    }
    for (const p of PAGES) {
      if (filter && !filter.test(p)) continue;
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(e.message));
      const url = APP ? `${APP}${APP_PAGES[p]}` : `file://${M}/${p}`;
      await page.goto(url, { waitUntil: 'networkidle' }).catch((e) => errs.push(String(e)));
      if (p === 'app/landing.html') await page.waitForSelector('#landing[data-stage="ready"]', { timeout: 15000 }).catch(() => errs.push('landing não ficou pronta'));
      if (p === 'app/play.html') await page.waitForSelector('[data-testid="problem-library"]', { timeout: 15000 }).catch(() => errs.push('Quadro não abriu'));
      if (APP && /ultimato/.test(APP_PAGES[p] || '')) await page.waitForSelector('[data-testid="rogue-hud"]', { timeout: 15000 }).catch(() => errs.push('corrida do Ultimato não abriu'));
      if (p.startsWith('vfx/')) await page.waitForSelector('html[data-ready="1"]', { timeout: 20000 }).catch(() => errs.push('vfx não ficou pronto'));
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(500);
      const name = p.replace('/', '__').replace('.html', '');
      await page.screenshot({ path: path.join(out, `${name}--${tag}.png`) });
      const r = await page.evaluate(measure);
      r.keyboard = await keyboard(page, w, h);
      if (p === 'app/landing.html') Object.assign(r, await landingChecks(page, w, h));
      r.errors = errs;
      (report[p] ||= {})[tag] = r;
      const flag = [r.hscroll && 'ROLAGEM-H', r.small.length && `alvos<44:${r.small.length}`, r.tiny.length && `texto<12:${r.tiny.length}`, r.cut.length && `cortes:${r.cut.length}`, r.covered.length && `cobertos:${r.covered.length}`, r.canvas && `canvas ${r.canvas.w}x${r.canvas.h} (${r.canvas.pct}%)`, r.keyboard && !r.keyboard.ok && 'TECLADO-COBRE', r.ctaFold === false && 'CTA-FORA-DA-DOBRA', r.rotation && !r.rotation.ok && 'ROTACAO-PERDE-ESTADO', errs.length && 'ERRO'].filter(Boolean).join(' · ');
      console.log(`${tag.padEnd(17)} ${p.padEnd(36)} ${flag}`);
      await page.close();
    }
    await ctx.close();
  }
  fs.writeFileSync(path.join(out, 'auditoria.json'), JSON.stringify(report, null, 1));
  await browser.close();
})();

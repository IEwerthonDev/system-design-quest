const $ = (q, r = document) => r.querySelector(q);
const $$ = (q, r = document) => [...r.querySelectorAll(q)];
const stage = $('#stage'), vp = $('#vp'), world = $('#world'), edgesSvg = $('#edges'), fxl = $('#fx'), glCanvas = $('#gl');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const E = {
  out: (t) => 1 - Math.pow(1 - t, 3),
  in: (t) => t * t * t,
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  lin: (t) => t,
};
const EASE_OUT = 'cubic-bezier(.22,1,.36,1)', EASE_IN = 'cubic-bezier(.55,0,1,.45)', EASE_STAMP = 'cubic-bezier(.34,1.4,.64,1)';
const fmt = (n) => Math.round(n).toLocaleString('pt-BR');
const svgNS = 'http://www.w3.org/2000/svg';
const sv = (tag, attrs = {}) => { const e = document.createElementNS(svgNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

const C = {
  arcane: [0.769, 0.576, 0.918], arcaneHi: [0.886, 0.788, 0.969], gold: [0.784, 0.631, 0.353], rare: [0.941, 0.824, 0.392],
  hot: [1, 0.353, 0.431], warn: [1, 0.624, 0.263], dust: [0.6, 0.561, 0.651], smoke: [0.33, 0.3, 0.37], bone: [0.929, 0.91, 0.945],
  magic: [0.561, 0.616, 1], normal: [0.847, 0.831, 0.878], ok: [0.31, 0.84, 0.61], ember: [0.55, 0.16, 0.2],
};
const RC = { normal: C.normal, magic: C.magic, rare: C.rare, unique: C.gold };
const RCSS = { normal: 'var(--g-normal)', magic: 'var(--g-magic)', rare: 'var(--g-rare)', unique: 'var(--g-unique)' };
const QCAP = { high: 1200, medium: 600, low: 250 };
const QDPR = { high: 1.5, medium: 1.25, low: 1 };

const S = {
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, quality: 'medium', sim: false, dens: 1,
  nodes: {}, edges: [], extras: [], layout: 'wide', s: 1, ox: 0, oy: 0, W: 0, H: 0, visible: true,
  integrity: 80, spoils: 4140, level: 6, xp: 380, xpMax: 500, goal: 3, busy: 0, grayed: false,
};
if (matchMedia('(pointer: coarse)').matches || (navigator.deviceMemory && navigator.deviceMemory <= 4)) S.quality = 'low';
else if ((navigator.hardwareConcurrency || 4) >= 8 && innerWidth > 1200) S.quality = 'high';

/* ── partículas: pool de tamanho fixo, zero alocação por frame ── */
const MAXP = 1400;
const F = ['x', 'y', 'vx', 'vy', 'gy', 'drag', 'life', 'ttl', 's0', 's1', 'r', 'g', 'b', 'a', 'layer', 'tx', 'ty', 'pull', 'wob', 'ph'];
const P = { n: 0, cur: 0 };
for (const f of F) P[f] = new Float32Array(MAXP);
let packetsDrawn = 0;
function spawn(o) {
  const cap = Math.max(20, QCAP[S.quality] - packetsDrawn);
  let i;
  if (P.n < cap) i = P.n++;
  else { P.cur = (P.cur + 1) % P.n; i = P.cur; }
  const c = o.c || C.arcaneHi;
  P.x[i] = o.x; P.y[i] = o.y; P.vx[i] = o.vx || 0; P.vy[i] = o.vy || 0; P.gy[i] = o.gy || 0; P.drag[i] = o.drag || 0;
  P.life[i] = 0; P.ttl[i] = o.ttl || 1; P.s0[i] = o.s ?? 4; P.s1[i] = o.s1 ?? (o.s ?? 4);
  P.r[i] = c[0]; P.g[i] = c[1]; P.b[i] = c[2]; P.a[i] = o.a ?? 1; P.layer[i] = o.matter ? 0 : 1;
  P.tx[i] = o.tx || 0; P.ty[i] = o.ty || 0; P.pull[i] = o.pull || 0; P.wob[i] = o.wob || 0; P.ph[i] = Math.random() * 6.28;
}
function killP(i) { const j = --P.n; if (i !== j) for (const f of F) P[f][i] = P[f][j]; }
function updateP(dt) {
  for (let i = 0; i < P.n; i++) {
    P.life[i] += dt;
    if (P.life[i] >= P.ttl[i]) { killP(i); i--; continue; }
    if (P.pull[i] > 0) {
      const dx = P.tx[i] - P.x[i], dy = P.ty[i] - P.y[i], d = Math.hypot(dx, dy);
      if (d < 10) { killP(i); i--; continue; }
      P.vx[i] += (dx / d) * P.pull[i] * dt; P.vy[i] += (dy / d) * P.pull[i] * dt;
    }
    P.vy[i] += P.gy[i] * dt;
    const k = Math.exp(-P.drag[i] * dt);
    P.vx[i] *= k; P.vy[i] *= k;
    P.x[i] += P.vx[i] * dt + (P.wob[i] ? Math.sin(P.life[i] * 3 + P.ph[i]) * P.wob[i] * dt : 0);
    P.y[i] += P.vy[i] * dt;
  }
}
function burst(x, y, n, o = {}) {
  for (let k = 0; k < n; k++) {
    const a = o.angle != null ? o.angle + rnd(-o.spread, o.spread) : rnd(0, Math.PI * 2);
    const sp = rnd(o.v0 ?? 40, o.v1 ?? 140);
    spawn({ x: x + rnd(-(o.jx || 0), o.jx || 0), y: y + rnd(-(o.jy || 0), o.jy || 0), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, gy: o.gy || 0, drag: o.drag ?? 2,
      ttl: rnd(o.t0 ?? 0.5, o.t1 ?? 0.9), s: rnd(o.s0 ?? 3, o.s1 ?? 5), s1: o.send ?? 1, c: o.c, a: o.a ?? 1, matter: o.matter, wob: o.wob || 0 });
  }
}

/* ── renderizadores: Three.js (points aditivos + normais) e Canvas 2D de reserva ── */
const VERT = `attribute float aSize; attribute vec4 aColor; varying vec4 vC; uniform float uDpr;
void main(){ vC = aColor; gl_PointSize = aSize * uDpr; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG_LIGHT = `varying vec4 vC; void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float d = dot(p, p); if (d > 1.0) discard;
float halo = exp(-d * 4.5); float core = exp(-d * 26.0); float a = (halo * 0.5 + core) * vC.a;
gl_FragColor = vec4(mix(vC.rgb, vec3(1.0), core * 0.5) * a, a); }`;
const FRAG_MATTER = `varying vec4 vC; void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float d = dot(p, p); if (d > 1.0) discard;
float a = smoothstep(1.0, 0.0, d) * 0.85 * vC.a; gl_FragColor = vec4(vC.rgb * a, a); }`;

async function makeRenderer() {
  try {
    if (new URLSearchParams(location.search).has('no-webgl')) throw new Error('forçado');
    const THREE = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js');
    const r = new THREE.WebGLRenderer({ canvas: glCanvas, alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'low-power' });
    r.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    const cam = new THREE.OrthographicCamera(0, 1, 0, 1, -1, 1);
    const layer = (frag, dst, order) => {
      const g = new THREE.BufferGeometry();
      const pos = new Float32Array(MAXP * 3 * 2), col = new Float32Array(MAXP * 4 * 2), size = new Float32Array(MAXP * 2);
      const ap = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
      const ac = new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage);
      const as = new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', ap); g.setAttribute('aColor', ac); g.setAttribute('aSize', as);
      const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms: { uDpr: { value: 1 } }, transparent: true, depthTest: false, depthWrite: false,
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: dst });
      const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = order; scene.add(pts);
      return { g, pos, col, size, ap, ac, as, m, n: 0 };
    };
    const L = [layer(FRAG_MATTER, THREE.OneMinusSrcAlphaFactor, 0), layer(FRAG_LIGHT, THREE.OneFactor, 1)];
    glCanvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); swapTo2D(); });
    return {
      name: 'WebGL',
      resize(W, H, dpr) { r.setPixelRatio(dpr); r.setSize(W, H, false); cam.left = 0; cam.right = W; cam.top = 0; cam.bottom = H; cam.updateProjectionMatrix(); for (const l of L) l.m.uniforms.uDpr.value = dpr; },
      begin() { L[0].n = 0; L[1].n = 0; },
      push(li, x, y, s, cr, cg, cb, a) {
        const l = L[li], i = l.n; if (i >= MAXP * 2) return; l.n++;
        l.pos[i * 3] = x; l.pos[i * 3 + 1] = y; l.pos[i * 3 + 2] = 0;
        l.col[i * 4] = cr; l.col[i * 4 + 1] = cg; l.col[i * 4 + 2] = cb; l.col[i * 4 + 3] = a; l.size[i] = s;
      },
      end() { for (const l of L) { l.g.setDrawRange(0, l.n); l.ap.needsUpdate = l.ac.needsUpdate = l.as.needsUpdate = true; } r.render(scene, cam); },
    };
  } catch (err) {
    return make2D();
  }
}
function make2D() {
  const c2 = document.createElement('canvas'); c2.id = 'gl'; c2.setAttribute('aria-hidden', 'true');
  glCanvas.replaceWith(c2);
  const ctx = c2.getContext('2d');
  const cache = new Map();
  const sprite = (li, cr, cg, cb) => {
    const key = li + ':' + Math.round(cr * 15) + Math.round(cg * 15) + Math.round(cb * 15);
    let sp = cache.get(key); if (sp) return sp;
    sp = document.createElement('canvas'); sp.width = sp.height = 64; const x = sp.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32), rgb = `${(cr * 255) | 0},${(cg * 255) | 0},${(cb * 255) | 0}`;
    if (li) { g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, `rgba(${rgb},.9)`); g.addColorStop(0.5, `rgba(${rgb},.25)`); g.addColorStop(1, `rgba(${rgb},0)`); }
    else { g.addColorStop(0, `rgba(${rgb},.85)`); g.addColorStop(1, `rgba(${rgb},0)`); }
    x.fillStyle = g; x.fillRect(0, 0, 64, 64); cache.set(key, sp); return sp;
  };
  let dpr = 1, W = 0, H = 0; const q = [[], []];
  return {
    name: 'Canvas 2D',
    resize(w, hh, d) { W = w; H = hh; dpr = d; c2.width = w * d; c2.height = hh * d; },
    begin() { q[0].length = 0; q[1].length = 0; },
    push(li, x, y, s, cr, cg, cb, a) { q[li].push(x, y, s, cr, cg, cb, a); },
    end() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      for (const li of [0, 1]) {
        ctx.globalCompositeOperation = li ? 'lighter' : 'source-over'; const a = q[li];
        for (let i = 0; i < a.length; i += 7) { ctx.globalAlpha = clamp(a[i + 6], 0, 1); const s = a[i + 2] * (li ? 1.6 : 1); ctx.drawImage(sprite(li, a[i + 3], a[i + 4], a[i + 5]), a[i] - s / 2, a[i + 1] - s / 2, s, s); }
      }
      ctx.globalAlpha = 1;
    },
  };
}
let R = null;
function swapTo2D() { R = make2D(); fit(); $('#rname').textContent = 'partículas (2D)'; }

/* ── mundo: nós, arestas, layout ── */
const DEFS = {
  client: { type: 'client_web', name: 'Cliente Web', sub: 'Cliente · 3.050 RPS', rarity: 'normal', util: 0.3 },
  lb: { type: 'load_balancer', name: 'Load Balancer', sub: 'Tráfego', rarity: 'magic', util: 0.38 },
  appA: { type: 'app_server', name: 'App Server A', sub: 'Computação · 2 réplicas', rarity: 'rare', util: 0.56 },
  appB: { type: 'app_server', name: 'App Server B', sub: 'Computação · 2 réplicas', rarity: 'rare', util: 0.52 },
  sql: { type: 'sql_db', name: 'Banco SQL', sub: 'Dados · primário', rarity: 'rare', util: 0.48 },
  cache: { type: 'cache_redis', name: 'Cache', sub: 'Dados · hit 90%', rarity: 'magic', util: 0.22 },
};
const TYPES = {
  cache_redis: { name: 'Cache', sub: 'Dados', rarity: 'magic', school: 'data' },
  worker: { name: 'Worker', sub: 'Computação', rarity: 'rare', school: 'compute' },
  cdn: { name: 'CDN', sub: 'Borda', rarity: 'magic', school: 'edge' },
  message_queue: { name: 'Fila de mensagens', sub: 'Mensageria', rarity: 'rare', school: 'messaging' },
  app_server: { school: 'compute' }, sql_db: { school: 'data' }, load_balancer: { school: 'traffic' }, client_web: { school: 'client' },
};
const LAY = {
  wide: { w: 940, h: 440, client: [16, 177], lb: [252, 177], appA: [490, 66], appB: [490, 290], sql: [748, 66], cache: [748, 290] },
  tall: { w: 400, h: 590, client: [112, 14], lb: [112, 150], appA: [4, 300], appB: [220, 300], sql: [4, 480], cache: [220, 480] },
};
const BASE_EDGES = [['client', 'lb', 4], ['lb', 'appA', 3], ['lb', 'appB', 3], ['appA', 'sql', 2], ['appB', 'sql', 2]];

function nodeHTML(id, d, extra) {
  return `<div class="rn${extra ? ' extra' : ''}" data-id="${id}" data-rarity="${d.rarity}" data-heat="cool">
  <div class="rn__head"><span class="rn__sock"><svg aria-hidden="true"><use href="#rv2-${d.type}"/></svg></span><div><div class="rn__name">${d.name}</div><div class="rn__type">${d.sub}</div></div></div>
  <div class="rn__load"><div class="g-meter"><span></span></div><span class="mono">0%</span></div>
  <svg class="rn__cracks" viewBox="0 0 176 86" preserveAspectRatio="none" aria-hidden="true"></svg>
  <span class="rn__flag" hidden></span><div class="rn__queue" aria-hidden="true"></div></div>`;
}
function addNode(id, d, pos, extra = false) {
  const el = h(nodeHTML(id, d, extra));
  world.appendChild(el);
  const n = { id, el, type: d.type, rarity: d.rarity, x: pos[0], y: pos[1], w: 176, h: extra ? 58 : 86, util: 0, heat: 'cool', cracks: 0, dead: false, cursed: false, queue: 0, extra, smokeT: 0, trem: 0 };
  S.nodes[id] = n; placeNode(n); setUtil(id, d.util || 0, true);
  return n;
}
function placeNode(n) { n.el.style.left = n.x + 'px'; n.el.style.top = n.y + 'px'; }
function center(n) { return [n.x + n.w / 2, n.y + n.h / 2]; }
function w2s(x, y) { return [S.ox + x * S.s, S.oy + y * S.s]; }
function nodeS(n) { const [x, y] = w2s(n.x, n.y); return { x, y, w: n.w * S.s, h: n.h * S.s, cx: x + (n.w * S.s) / 2, cy: y + (n.h * S.s) / 2 }; }
function elS(el) { const a = el.getBoundingClientRect(), b = stage.getBoundingClientRect(); return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height, cx: a.left - b.left + a.width / 2, cy: a.top - b.top + a.height / 2 }; }

function curve(e) {
  const a = S.nodes[e.from], b = S.nodes[e.to];
  const [ax, ay] = center(a), [bx, by] = center(b), dx = bx - ax, dy = by - ay;
  let p0, p1, c1, c2;
  if (Math.abs(dx) >= Math.abs(dy) * 0.9) {
    const sx = Math.sign(dx) || 1;
    p0 = [ax + (sx * a.w) / 2 + sx * 5, ay]; p1 = [bx - (sx * b.w) / 2 - sx * 5, by];
    const k = (p1[0] - p0[0]) * 0.5; c1 = [p0[0] + k, p0[1]]; c2 = [p1[0] - k, p1[1]]; e.vert = false;
  } else {
    const sy = Math.sign(dy) || 1;
    p0 = [ax, ay + (sy * a.h) / 2 + sy * 5]; p1 = [bx, by - (sy * b.h) / 2 - sy * 5];
    const k = (p1[1] - p0[1]) * 0.5; c1 = [p0[0], p0[1] + k]; c2 = [p1[0], p1[1] - k]; e.vert = true;
  }
  e.c = [p0, c1, c2, p1];
  return e.c;
}
function bez(e, u) {
  const [p0, c1, c2, p1] = e.c, v = 1 - u;
  return [v * v * v * p0[0] + 3 * v * v * u * c1[0] + 3 * v * u * u * c2[0] + u * u * u * p1[0], v * v * v * p0[1] + 3 * v * v * u * c1[1] + 3 * v * u * u * c2[1] + u * u * u * p1[1]];
}
const dOf = (c) => `M${c[0][0]},${c[0][1]} C${c[1][0]},${c[1][1]} ${c[2][0]},${c[2][1]} ${c[3][0]},${c[3][1]}`;
const portAt = (p) => `translate(${p[0]},${p[1]}) rotate(45) translate(-4,-4)`;
function addEdge(from, to, rate = 2, draw = false) {
  const e = { id: from + '>' + to, from, to, rate, err: 0, packets: [], dead: false, len: 0 };
  const g = sv('g'); const path = sv('path', { class: 'edge' + (S.sim ? ' lit' : '') + (S.sim && S.reduced ? ' static' : '') });
  const pa = sv('rect', { class: 'port', width: 8, height: 8 }), pb = sv('rect', { class: 'port', width: 8, height: 8 });
  g.append(path, pa, pb); edgesSvg.appendChild(g);
  e.g = g; e.path = path; e.pa = pa; e.pb = pb;
  S.edges.push(e); layoutEdge(e);
  return e;
}
function layoutEdge(e) {
  const c = curve(e); e.path.setAttribute('d', dOf(c)); e.pa.setAttribute('transform', portAt(c[0])); e.pb.setAttribute('transform', portAt(c[3]));
  e.len = e.path.getTotalLength();
}
function edge(from, to) { return S.edges.find((e) => e.from === from && e.to === to); }

function fit() {
  S.W = stage.clientWidth; S.H = stage.clientHeight;
  const vw = vp.clientWidth, vh = vp.clientHeight;
  const layout = vw / vh < 1.1 ? 'tall' : 'wide';
  if (layout !== S.layout) {
    S.layout = layout;
    for (const id in S.nodes) { const n = S.nodes[id]; const p = LAY[layout][id]; if (p) { n.x = p[0]; n.y = p[1]; placeNode(n); } else { n.x = clamp(n.x, 0, LAY[layout].w - n.w); n.y = clamp(n.y, 0, LAY[layout].h - n.h); placeNode(n); } }
  }
  const L = LAY[S.layout];
  S.s = Math.min(1.12, Math.min((vw - 24) / L.w, (vh - 28) / L.h));
  const l = (vw - L.w * S.s) / 2, t = (vh - L.h * S.s) / 2 + 6;
  world.style.transform = `translate(${l}px,${t}px) scale(${S.s})`;
  S.ox = vp.offsetLeft + l; S.oy = vp.offsetTop + t;
  for (const e of S.edges) layoutEdge(e);
  if (R) R.resize(S.W, S.H, Math.min(devicePixelRatio || 1, QDPR[S.quality]));
  wake();
}

/* ── calor, rachaduras, fila ── */
function hash(s) { let x = 2166136261; for (const ch of s) x = Math.imul(x ^ ch.charCodeAt(0), 16777619); return x >>> 0; }
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function crackPath(id, k) {
  const r = rng(hash(id) + k * 7919), W = 176, H = 86, side = Math.floor(r() * 4);
  let x = side === 0 ? r() * W : side === 1 ? W : side === 2 ? r() * W : 0;
  let y = side === 0 ? 0 : side === 1 ? r() * H : side === 2 ? H : r() * H;
  let ang = Math.atan2(H / 2 - y, W / 2 - x);
  let d = `M${x.toFixed(1)},${y.toFixed(1)}`; const segs = 4 + Math.floor(r() * 3);
  for (let i = 0; i < segs; i++) { ang += (r() - 0.5) * 1.1; const L = 7 + r() * 11; x += Math.cos(ang) * L; y += Math.sin(ang) * L; d += ` L${x.toFixed(1)},${y.toFixed(1)}`; }
  if (r() > 0.4) { const a2 = ang + (r() > 0.5 ? 0.9 : -0.9); d += ` M${x.toFixed(1)},${y.toFixed(1)} l${(Math.cos(a2) * 9).toFixed(1)},${(Math.sin(a2) * 9).toFixed(1)}`; }
  return d;
}
function addCracks(n, upto, animate = true) {
  const svg = $('.rn__cracks', n.el);
  while (n.cracks < upto) {
    const d = crackPath(n.id, n.cracks++);
    const g = sv('g'); const u = sv('path', { d, class: 'c-under', pathLength: 1 }), l = sv('path', { d, class: 'c-line', pathLength: 1 });
    g.append(u, l); svg.appendChild(g);
    if (animate && !S.reduced) for (const p of [u, l]) p.animate([{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { duration: 420, easing: EASE_OUT, delay: (n.cracks % 3) * 60, fill: 'backwards' });
  }
}
function clearCracks(n, ms = 260) {
  const svg = $('.rn__cracks', n.el); n.cracks = 0;
  const kids = [...svg.children];
  if (S.reduced || !ms) { kids.forEach((k) => k.remove()); return; }
  kids.forEach((k) => k.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: EASE_IN }).finished.then(() => k.remove()));
}
function setUtil(id, u, silent = false) {
  const n = S.nodes[id]; if (!n || n.dead) return;
  n.util = u;
  $('.g-meter > span', n.el).style.width = Math.min(100, u * 100) + '%';
  $('.rn__load .mono', n.el).textContent = Math.round(u * 100) + '%';
  n.el.style.setProperty('--heat', clamp((u - 0.55) / 0.5, 0, 1).toFixed(3));
  const cur = n.heat;
  let lv = 'cool';
  if (u >= 1) lv = 'saturated';
  else if (u >= 0.9 || ((cur === 'hot' || cur === 'saturated') && u >= 0.85)) lv = 'hot';
  else if (u >= 0.7 || (cur !== 'cool' && u >= 0.65)) lv = 'warm';
  if (lv !== cur) {
    n.heat = lv; n.el.dataset.heat = lv;
    if (!silent) {
      if (lv === 'hot') addCracks(n, Math.max(n.cracks, 3));
      if (lv === 'saturated') addCracks(n, Math.max(n.cracks, 5));
      if (lv === 'cool' && n.cracks) clearCracks(n, 400);
    }
  }
  const flag = $('.rn__flag', n.el);
  if (lv === 'hot' || lv === 'saturated') { flag.hidden = false; flag.className = 'rn__flag'; flag.textContent = `Gargalo · ${Math.round(u * 100)}%`; }
  else if (!n.dead) flag.hidden = true;
  setQueue(n, u > 1 ? Math.round((u - 1) * 8500) : 0);
  for (const e of S.edges) if (e.to === id) e.err = u > 1 ? (u - 1) / u + 0.08 : u > 0.9 ? 0.03 : 0;
}
function setQueue(n, depth) {
  const q = $('.rn__queue', n.el), want = depth > 0 ? Math.min(8, Math.ceil(depth / 45)) : 0;
  const have = $$('i', q);
  for (let i = have.length; i < want; i++) { const d = document.createElement('i'); q.appendChild(d); if (!S.reduced) d.animate([{ transform: 'rotate(45deg) scale(0)', opacity: 0 }, { transform: 'rotate(45deg) scale(1)', opacity: 0.9 }], { duration: 120, easing: EASE_OUT }); }
  for (let i = want; i < have.length; i++) have[i].remove();
  let lab = $('b', q);
  if (depth > 0) { if (!lab) { lab = document.createElement('b'); q.appendChild(lab); } lab.textContent = `fila ${fmt(depth)}`; } else if (lab) lab.remove();
  n.queue = depth;
}

/* ── laço único de animação ── */
const tweens = [];
function tween(ms, fn, ease = E.out) { return new Promise((res) => { tweens.push({ t0: performance.now(), ms, fn, ease, res }); wake(); }); }
let raf = 0, last = 0, fpsFrames = 0, fpsT = 0, idleSince = 0;
function wake() { if (!raf && S.visible) { last = performance.now(); raf = requestAnimationFrame(tick); } }
function anyHot() { for (const id in S.nodes) { const n = S.nodes[id]; if (!n.dead && n.heat !== 'cool') return true; } return false; }
function tick(now) {
  raf = 0;
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  fpsFrames++;
  if (now - fpsT > 500) { const fps = (fpsFrames * 1000) / (now - fpsT); const el = $('#fps'); el.textContent = fpsT ? fps.toFixed(0) : '–'; el.classList.toggle('low', fps < 50); fpsFrames = 0; fpsT = now; }
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i], p = clamp((now - tw.t0) / tw.ms, 0, 1);
    tw.fn(tw.ease(p), p);
    if (p >= 1) { tweens.splice(i, 1); tw.res(); }
  }
  emitAmbient(dt);
  updateP(dt);
  render(dt);
  $('#pcount').textContent = `${P.n + packetsDrawn} / ${QCAP[S.quality]}`;
  const active = tweens.length || P.n || S.sim || anyHot() || S.busy;
  if (active) { idleSince = 0; raf = requestAnimationFrame(tick); }
  else if (!idleSince) { idleSince = now; raf = requestAnimationFrame(tick); }
  else if (now - idleSince < 400) raf = requestAnimationFrame(tick);
  else { const f = $('#fps'); f.textContent = 'parado'; f.classList.remove('low'); fpsT = 0; }
}
function emitAmbient(dt) {
  if (S.reduced) return;
  const hot = Object.values(S.nodes).filter((n) => !n.dead && n.heat !== 'cool').sort((a, b) => b.util - a.util);
  const smokeN = S.quality === 'low' ? 1 : 3;
  hot.forEach((n, idx) => {
    const r = nodeS(n);
    n.smokeT += dt;
    if (n.heat === 'warm') {
      if (n.smokeT > 0.6) { n.smokeT = 0; spawn({ x: r.x + rnd(10, r.w - 10), y: r.y + r.h - 4, vy: -rnd(30, 50), vx: rnd(-6, 6), ttl: rnd(0.8, 1.2), s: 3.2, s1: 1, c: C.warn, a: 0.9, wob: 8 }); }
    } else if (idx < smokeN) {
      const every = n.heat === 'saturated' ? 0.07 : 0.11;
      while (n.smokeT > every) {
        n.smokeT -= every;
        spawn({ x: r.x + rnd(8, r.w - 8), y: r.y + 2, vy: -rnd(20, 34) * S.s, vx: rnd(-5, 5), gy: -6, drag: 0.3, ttl: rnd(1.3, 1.8), s: 10 * S.s, s1: 30 * S.s, c: C.smoke, a: 0.32, matter: true, wob: 10 });
        if (Math.random() < 0.35) spawn({ x: r.x + rnd(8, r.w - 8), y: r.y + r.h * rnd(0.3, 1), vy: -rnd(40, 70), vx: rnd(-10, 10), ttl: rnd(0.6, 1), s: 3, s1: 1, c: C.hot, a: 0.9, wob: 14 });
      }
      if (n.heat === 'saturated' && idx === 0 && S.quality !== 'low') {
        n.trem += dt;
        if (n.trem > 2.4) { n.trem = 0; n.el.animate([{ transform: 'none' }, { transform: 'translateX(1.5px)' }, { transform: 'translateX(-1.5px)' }, { transform: 'translateX(1.5px)' }, { transform: 'translateX(-1.5px)' }, { transform: 'none' }], { duration: 240 }); }
      }
    }
  });
}
function render(dt) {
  if (!R) return;
  R.begin();
  packetsDrawn = 0;
  if (S.sim && !S.reduced) {
    const quota = Math.floor(QCAP[S.quality] * 0.4), trail = S.quality === 'low' ? 1 : 3, sc = clamp(S.s, 0.75, 1.1);
    for (const e of S.edges) {
      if (e.dead || !e.lit) continue;
      const target = clamp(Math.round(e.rate * S.dens), 1, 12);
      const speed = (170 * (e.boost || 1)) / Math.max(60, e.len);
      for (const p of e.packets) p.u += speed * dt;
      while (e.packets.length && e.packets[0].u >= 1) {
        const p = e.packets.shift();
        if (p.err) { const [x, y] = w2s(...bez(e, 1)); burst(x, y, 3, { c: C.hot, v0: 20, v1: 60, t0: 0.25, t1: 0.4, s0: 2.5, s1: 3.5 }); }
      }
      const lastU = e.packets.length ? e.packets[e.packets.length - 1].u : 1;
      if (e.packets.length < target && lastU > 1 / target) e.packets.push({ u: 0, err: Math.random() < e.err });
      for (const p of e.packets) {
        if (packetsDrawn >= quota) break;
        const c = p.err ? C.hot : C.arcaneHi;
        for (let k = 0; k < trail; k++) {
          const u = p.u - k * 0.022; if (u < 0) break;
          const [x, y] = w2s(...bez(e, u));
          R.push(1, x, y, (7 - k * 1.8) * sc * (e.boost ? 1.15 : 1), c[0], c[1], c[2], 0.95 - k * 0.28);
          packetsDrawn++;
        }
      }
    }
  }
  for (let i = 0; i < P.n; i++) {
    const t = P.life[i] / P.ttl[i], a = P.a[i] * Math.min(1, t * 10) * Math.pow(1 - t, 1.2);
    R.push(P.layer[i], P.x[i], P.y[i], lerp(P.s0[i], P.s1[i], t), P.r[i], P.g[i], P.b[i], a);
  }
  R.end();
}

/* ── ajudantes de DOM ── */
const anim = (el, kf, o) => el.animate(kf, o).finished.catch(() => {});
function fxEl(html) { const e = h(html); fxl.appendChild(e); return e; }
function setStatus(html) { $('#status').innerHTML = html; }
function countUp(el, from, to, ms, f = fmt) { if (S.reduced || !ms) { el.textContent = f(to); return Promise.resolve(); } return tween(ms, (p) => { el.textContent = f(lerp(from, to, p)); }); }
function odo(box, text) {
  const old = $('span', box), neu = document.createElement('span'); neu.textContent = text;
  if (S.reduced) { box.replaceChildren(neu); return; }
  box.appendChild(neu);
  anim(neu, [{ transform: 'translateY(100%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: EASE_OUT });
  if (old) anim(old, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(-100%)', opacity: 0 }], { duration: 200, easing: EASE_IN }).then(() => old.remove());
}
function ringAt(x, y, r, color, ms = 600, from = 0.6, to = 1.35, width = 1.5) {
  if (S.reduced) return;
  const e = fxEl(`<div class="ring" style="left:${x - r}px;top:${y - r}px;width:${2 * r}px;height:${2 * r}px;border:${width}px solid ${color}"></div>`);
  anim(e, [{ transform: `scale(${from})`, opacity: 0.9 }, { transform: `scale(${to})`, opacity: 0 }], { duration: ms, easing: EASE_OUT }).then(() => e.remove());
}
function arcKeys(a, b, lift, n = 10, rot = 0, scale = [1, 1]) {
  const k = [], cx = (a[0] + b[0]) / 2, cy = Math.min(a[1], b[1]) - lift;
  for (let i = 0; i <= n; i++) {
    const t = i / n, v = 1 - t;
    const x = v * v * a[0] + 2 * v * t * cx + t * t * b[0], y = v * v * a[1] + 2 * v * t * cy + t * t * b[1];
    k.push({ transform: `translate(${x}px,${y}px) rotate(${rot * t}deg) scale(${lerp(scale[0], scale[1], t)})`, offset: t });
  }
  return k;
}
function quadAt(a, b, lift, t) { const cx = (a[0] + b[0]) / 2, cy = Math.min(a[1], b[1]) - lift, v = 1 - t; return [v * v * a[0] + 2 * v * t * cx + t * t * b[0], v * v * a[1] + 2 * v * t * cy + t * t * b[1]]; }
function dimTo(v, ms = 250, delay = 0) {
  const dim = $('#dim'), from = parseFloat(getComputedStyle(dim).opacity) || 0;
  dim.getAnimations().forEach((a) => a.cancel());
  dim.style.opacity = v;
  if (S.reduced || !ms) return Promise.resolve();
  return anim(dim, [{ opacity: from }, { opacity: v }], { duration: ms, delay, fill: 'backwards' });
}
async function flash(x, y, size, c, a = 0.5) { spawn({ x, y, ttl: 0.22, s: size, s1: size * 1.25, c, a }); }

/* ── efeitos ── */
async function fxSummon(type = 'cache_redis', at = null, fromBtn = null) {
  const red = S.reduced, isSlot = !at && type === 'cache_redis';
  let id = 'cache', d;
  if (isSlot) { if (S.nodes.cache) removeNode('cache'); d = DEFS.cache; }
  else {
    id = 'x' + Date.now(); const t = TYPES[type]; d = { type, name: t.name, sub: t.sub, rarity: t.rarity, util: 0 };
    if (S.extras.length >= 3) removeNode(S.extras.shift());
    S.extras.push(id);
  }
  const L = LAY[S.layout];
  const pos = isSlot ? L.cache : [clamp(at[0] - 88, 0, L.w - 176), clamp(at[1] - 29, 0, L.h - 58)];
  const tSchool = TYPES[type].school, color = RCSS[d.rarity];
  const n = addNode(id, d, pos, !isSlot);
  const r = nodeS(n);
  setStatus(`<b>${d.name}</b> invocado no canvas (${d.sub.split(' ·')[0]}).`);
  if (red) {
    await anim(n.el, [{ opacity: 0 }, { opacity: 1 }], { duration: 150 });
    const c = summonCircle(r.cx, r.cy, Math.max(r.w, r.h) * 0.62, color, tSchool, true);
    await wait(400); await anim(c, [{ opacity: 0.6 }, { opacity: 0 }], { duration: 150 }); c.remove();
    return;
  }
  n.el.style.opacity = 0;
  if (fromBtn) {
    const b = elS(fromBtn);
    const g = fxEl(`<div class="ghost" style="--rc:${color};left:0;top:0"><svg><use href="#rv2-${type}-d"/></svg></div>`);
    await anim(g, arcKeys([b.cx, b.cy], [r.cx, r.cy], 60, 12, 0, [1, 0.8]), { duration: 420, easing: EASE_OUT });
    g.remove();
  }
  const R0 = r.w * 0.56;
  const circ = summonCircle(r.cx, r.cy, R0, color, tSchool, false);
  setTimeout(() => flash(r.cx, r.cy, R0 * 2.4, RC[d.rarity], 0.5), 300);
  await wait(340);
  n.el.style.opacity = '';
  anim(n.el, [{ opacity: 0, transform: 'scale(.94)', clipPath: 'inset(45% 45% round 4px)' }, { opacity: 1, transform: 'none', clipPath: 'inset(0 0 round 4px)' }], { duration: 300, easing: EASE_OUT });
  const sock = $('.rn__sock svg', n.el);
  anim(sock, [{ opacity: 0.15, transform: 'scale(.7)' }, { opacity: 0.15, transform: 'scale(.7)', offset: 0.3 }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EASE_OUT });
  const nSp = S.quality === 'low' ? 12 : 22;
  for (let i = 0; i < nSp; i++) { const a = (i / nSp) * Math.PI * 2; spawn({ x: r.cx + Math.cos(a) * R0, y: r.cy + Math.sin(a) * R0 * 0.85, vx: Math.cos(a) * rnd(10, 40), vy: -rnd(40, 110), gy: 30, drag: 1.4, ttl: rnd(0.5, 0.9), s: rnd(3, 5), s1: 1, c: RC[d.rarity] }); }
  await wait(300);
  const sk = elS($('.rn__sock', n.el));
  await anim(circ, [{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${sk.cx - r.cx}px,${sk.cy - r.cy}px) scale(.18)`, opacity: 0 }], { duration: 260, easing: EASE_IN });
  circ.remove();
}
function summonCircle(cx, cy, R0, color, school, still) {
  const box = R0 * 2 + 20, svg = sv('svg', { class: 'summon-svg', width: box, height: box, viewBox: `${-box / 2} ${-box / 2} ${box} ${box}` });
  svg.style.left = cx - box / 2 + 'px'; svg.style.top = cy - box / 2 + 'px'; svg.style.color = color;
  const outer = sv('g'), inner = sv('g');
  outer.append(sv('circle', { r: R0, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, pathLength: 1 }));
  outer.append(sv('circle', { r: R0 * 0.86, fill: 'none', stroke: 'currentColor', 'stroke-width': 0.8, opacity: 0.5, pathLength: 1 }));
  outer.append(sv('circle', { r: R0 * 1.06, fill: 'none', stroke: 'currentColor', 'stroke-width': 0.6, opacity: 0.35, pathLength: 1 }));
  const runes = window.SG_SEAL_RUNES, nR = 18;
  for (let i = 0; i < nR; i++) {
    const a = (i / nR) * Math.PI * 2 - Math.PI / 2;
    outer.append(sv('path', { d: runes[i % runes.length], fill: 'none', stroke: 'currentColor', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', transform: `translate(${Math.cos(a) * R0 * 0.94},${Math.sin(a) * R0 * 0.94}) rotate(${(a * 180) / Math.PI + 90}) scale(${(R0 / 118).toFixed(3)})`, class: 'tick' }));
  }
  outer.append(sv('path', { d: 'M0,-5.2 5.2,0 0,5.2 -5.2,0Z', fill: 'currentColor', transform: `translate(0,${-R0})`, class: 'tick' }));
  const k = (R0 * 1.42) / 96;
  const fr = sv('g', { transform: `scale(${k}) translate(-48,-48)` });
  fr.append(sv('path', { d: window.SG_FRAMES[school] || window.SG_FRAMES.client, pathLength: 1, fill: 'none', stroke: 'currentColor', 'stroke-width': (1.5 / k).toFixed(3), 'stroke-linejoin': 'round' }));
  inner.append(fr);
  svg.append(outer, inner); fxl.appendChild(svg);
  if (still) { svg.style.opacity = 0.6; return svg; }
  const draw = [{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }];
  $$('circle', outer).forEach((c) => c.animate(draw, { duration: 360, easing: EASE_OUT }));
  [...fr.children].forEach((c) => c.animate([{ strokeDasharray: '1 1', strokeDashoffset: -1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { duration: 360, easing: EASE_OUT }));
  $$('.tick', outer).forEach((t, i) => t.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: 100 + i * 14, fill: 'backwards' }));
  outer.animate([{ transform: 'rotate(-40deg)' }, { transform: 'rotate(0deg)' }], { duration: 900, easing: EASE_OUT });
  inner.animate([{ transform: 'rotate(40deg)' }, { transform: 'rotate(0deg)' }], { duration: 900, easing: EASE_OUT });
  return svg;
}
function removeNode(id) {
  const n = S.nodes[id]; if (!n) return;
  n.el.remove(); delete S.nodes[id];
  for (const e of S.edges.filter((e) => e.from === id || e.to === id)) { e.g.remove(); S.edges.splice(S.edges.indexOf(e), 1); }
}

async function fxEdge() {
  if (!S.nodes.cache) { await fxSummonInstant(); await wait(120); }
  const pairs = [['appA', 'cache'], ['appB', 'cache']].filter(([a, b]) => !edge(a, b) && !S.nodes[a].dead);
  for (const [a, b] of [['appA', 'cache'], ['appB', 'cache']]) { const e = edge(a, b); if (e && !pairs.find((p) => p[0] === a)) { e.g.remove(); S.edges.splice(S.edges.indexOf(e), 1); pairs.push([a, b]); } }
  setStatus('Conexões criadas: <b>App Server A → Cache</b> e <b>App Server B → Cache</b> (leitura).');
  await Promise.all(pairs.map(([a, b], i) => wait(i * 160).then(() => manaWire(a, b))));
}
async function fxSummonInstant() { if (S.nodes.cache) return; const n = addNode('cache', DEFS.cache, LAY[S.layout].cache); if (!S.reduced) await anim(n.el, [{ opacity: 0 }, { opacity: 1 }], { duration: 150 }); }
async function manaWire(a, b) {
  const e = addEdge(a, b, 2);
  if (S.sim) e.lit = true;
  const tgt = S.nodes[b];
  if (S.reduced) {
    e.pb.animate([{ stroke: 'var(--g-arcane-hi)', strokeWidth: 2.4 }, { stroke: 'var(--g-arcane-hi)', strokeWidth: 2.4 }], { duration: 200 });
    return;
  }
  e.path.animate([{ strokeDasharray: `${e.len} ${e.len}`, strokeDashoffset: e.len }, { strokeDasharray: `${e.len} ${e.len}`, strokeDashoffset: 0 }], { duration: 380, easing: EASE_OUT });
  e.pb.style.opacity = 0;
  let lastU = 0;
  await tween(380, (p) => {
    const [x, y] = w2s(...bez(e, p));
    spawn({ x, y, ttl: 0.06, s: 11, c: C.arcaneHi, a: 1 });
    if (p - lastU > 0.07) { lastU = p; spawn({ x, y, vx: rnd(-14, 14), vy: rnd(-14, 14), drag: 2, ttl: rnd(0.35, 0.6), s: rnd(2.5, 4), s1: 0.5, c: C.arcane }); }
  });
  e.pb.style.opacity = '';
  const [px, py] = w2s(...e.c[3]);
  ringAt(px, py, 7, 'var(--g-arcane-hi)', 300, 1, 2.2);
  const dir = e.vert ? 'translateY(2px)' : 'translateX(2px)';
  anim(tgt.el, [{ transform: 'none' }, { transform: dir }, { transform: 'none' }], { duration: 220, easing: EASE_OUT });
}

async function fxSim(force) {
  const on = force ?? !S.sim;
  if (!on) { S.sim = false; for (const e of S.edges) { e.lit = false; e.packets = []; e.path.classList.remove('lit', 'static'); } setStatus('Simulação parada.'); for (const id in S.nodes) if (S.nodes[id].cracks && S.nodes[id].heat === 'cool') clearCracks(S.nodes[id], 400); return; }
  if (S.sim) return;
  S.sim = true;
  setStatus('Simulando: <b>3.050 RPS</b> entrando pelo Cliente Web; sucesso 99,6%.');
  if (S.reduced) { for (const e of S.edges) { e.lit = true; e.path.classList.add('lit', 'static'); } return; }
  const c = nodeS(S.nodes.client);
  const ring = fxEl(`<div class="ring" style="left:${c.cx - 40}px;top:${c.cy - 40}px;width:80px;height:80px;border:1.5px solid rgba(226,201,247,.45)"></div>`);
  const far = Math.hypot(S.W, S.H) / 40;
  anim(ring, [{ transform: 'scale(.4)', opacity: 1 }, { transform: `scale(${far})`, opacity: 0 }], { duration: 700, easing: EASE_OUT }).then(() => ring.remove());
  const depth = { client: 0 }, q = ['client'];
  while (q.length) { const id = q.shift(); for (const e of S.edges) if (e.from === id && depth[e.to] == null) { depth[e.to] = depth[id] + 1; q.push(e.to); } }
  for (const e of S.edges) {
    const dly = (depth[e.from] || 0) * 60;
    setTimeout(() => {
      if (!S.sim) return;
      e.lit = true; e.path.classList.add('lit');
      const glow = sv('path', { d: e.path.getAttribute('d'), class: 'edge-glow' }); e.g.insertBefore(glow, e.pa);
      anim(glow, [{ strokeDasharray: `${e.len} ${e.len}`, strokeDashoffset: e.len, opacity: 1 }, { strokeDasharray: `${e.len} ${e.len}`, strokeDashoffset: 0, opacity: 1, offset: 0.6 }, { strokeDasharray: `${e.len} ${e.len}`, strokeDashoffset: 0, opacity: 0 }], { duration: 520, easing: 'ease-out' }).then(() => glow.remove());
    }, dly);
  }
}
async function ensureSim() { if (!S.sim) { await fxSim(true); await wait(S.reduced ? 0 : 500); } }

async function fxHeat() {
  await ensureSim();
  const n = S.nodes.appA; if (n.dead) return;
  const from = n.util;
  setStatus('<b>App Server A</b> esquentando: a carga passou da capacidade das 2 réplicas.');
  if (S.reduced) { setUtil('appA', 1.04); addCracks(n, 5, false); setStatus('Gargalo: <b>App Server A a 104%</b> · fila 340 pedidos.'); return; }
  await tween(3200, (p) => setUtil('appA', lerp(from, 1.04, p)), E.inOut);
  setStatus('Gargalo: <b>App Server A a 104%</b> · fila 340 pedidos. Linha de status do HUD diz o mesmo.');
}

function shardPolys(rand, W, H, count) {
  const px = W * (0.4 + rand() * 0.2), py = H * (0.35 + rand() * 0.3), per = [];
  const total = 2 * (W + H);
  for (let i = 0; i < count; i++) {
    const t = ((i + rand() * 0.7) / count) * total;
    per.push(t < W ? [t, 0] : t < W + H ? [W, t - W] : t < 2 * W + H ? [W - (t - W - H), H] : [0, H - (t - 2 * W - H)]);
  }
  const corners = [[0, 0], [W, 0], [W, H], [0, H]], tri = [];
  const all = per.concat(corners).sort((a, b) => Math.atan2(a[1] - py, a[0] - px) - Math.atan2(b[1] - py, b[0] - px));
  for (let i = 0; i < all.length; i++) tri.push([[px, py], all[i], all[(i + 1) % all.length]]);
  return { tri, px, py };
}
async function fxDown() {
  await ensureSim();
  const n = S.nodes.appB; if (n.dead) { setStatus('App Server B já está caído. Use Restaurar canvas.'); return; }
  const finish = () => {
    n.dead = true; n.el.classList.add('dead'); n.el.style.visibility = ''; n.heat = 'cool'; n.el.dataset.heat = 'cool';
    const f = $('.rn__flag', n.el); f.hidden = false; f.className = 'rn__flag dead'; f.textContent = 'Caído · Queda de instância';
    setQueue(n, 0);
    for (const e of S.edges) if (e.from === 'appB' || e.to === 'appB') { e.dead = true; e.packets = []; e.path.classList.add('dead'); e.pa.classList.add('dead'); e.pb.classList.add('dead'); }
  };
  const alt = edge('lb', 'appA');
  setStatus('Desastre <b>Queda de instância</b>: App Server B caiu. Tráfego desviado para App Server A.');
  if (S.reduced) { finish(); n.el.animate([{ opacity: 0 }, { opacity: 0.45 }], { duration: 150 }); if (alt) { alt.path.classList.add('hl'); setTimeout(() => alt.path.classList.remove('hl'), 1000); alt.rate = 6; } setUtil('appA', Math.max(S.nodes.appA.util, 0.86)); return; }
  await anim(n.el, [{ transform: 'none' }, { transform: 'scale(.97)' }], { duration: 120, easing: EASE_IN });
  addCracks(n, 7, false);
  const count = S.quality === 'low' ? 8 : 13, rand = rng(hash('appB') + Date.now() % 97);
  const { tri, px, py } = shardPolys(rand, n.w, n.h, count - 4);
  const shards = tri.map(([a, b, c]) => {
    const cl = n.el.cloneNode(true); cl.classList.add('shard'); cl.style.left = n.x + 'px'; cl.style.top = n.y + 'px'; cl.style.transform = '';
    cl.style.clipPath = `polygon(${a[0]}px ${a[1]}px, ${b[0]}px ${b[1]}px, ${c[0]}px ${c[1]}px)`;
    world.appendChild(cl); return { cl, cx: (a[0] + b[0] + c[0]) / 3, cy: (a[1] + b[1] + c[1]) / 3 };
  });
  n.el.style.visibility = 'hidden';
  const r = nodeS(n);
  flash(r.cx, r.cy, r.w * 0.9, C.bone, 0.35);
  for (let i = 0; i < (S.quality === 'low' ? 14 : 30); i++) spawn({ x: r.x + rnd(0, r.w), y: r.y + rnd(0, r.h), vx: rnd(-50, 50), vy: rnd(-60, 10), gy: 140, drag: 1.2, ttl: rnd(0.7, 1.2), s: rnd(2, 4), s1: 1, c: C.dust, a: 0.8, matter: true });
  Promise.all(shards.map(({ cl, cx, cy }) => {
    const dx = cx - px, dy = cy - py, d = Math.hypot(dx, dy) || 1, out = rnd(40, 90), rot = rnd(-40, 40), fall = rnd(60, 140);
    cl.style.transformOrigin = `${cx}px ${cy}px`;
    return anim(cl, [
      { transform: 'none', opacity: 1 },
      { transform: `translate(${(dx / d) * out * 0.6}px,${(dy / d) * out * 0.6 - 8}px) rotate(${rot * 0.5}deg)`, opacity: 1, offset: 0.35 },
      { transform: `translate(${(dx / d) * out}px,${(dy / d) * out + fall}px) rotate(${rot}deg)`, opacity: 0 },
    ], { duration: 700, easing: EASE_IN }).then(() => cl.remove());
  }));
  await wait(380);
  finish();
  clearCracks(n, 0);
  anim(n.el, [{ opacity: 0 }, { opacity: 0.45 }], { duration: 400, easing: EASE_OUT });
  await wait(200);
  if (alt) {
    alt.rate = 6; alt.boost = 1.15;
    alt.path.classList.add('hl');
    await tween(600, (p) => { const [x, y] = w2s(...bez(alt, p)); spawn({ x, y, ttl: 0.08, s: 12, c: C.arcaneHi }); spawn({ x, y, vx: rnd(-10, 10), vy: rnd(-10, 10), drag: 2, ttl: 0.5, s: 3, s1: 0.5, c: C.arcane }); });
    setTimeout(() => alt.path.classList.remove('hl'), 700);
  }
  const A = S.nodes.appA, from = A.util;
  tween(700, (p) => setUtil('appA', lerp(from, Math.max(from, 0.86), p)));
}

const CURSES = [
  { name: 'Chave quente', tier: 'II', rarity: 'magic', rl: 'mágica', fam: 'fam-data', target: 'sql', anchor: 'Banco SQL', eff: 'Uma partição recebe <b>+40</b> de desvio de chave.', relic: 'Pergaminho da réplica' },
  { name: 'Tempestade de eviction', tier: 'I', rarity: 'normal', rl: 'comum', fam: 'fam-cache', target: 'cache', anchor: 'Cache', eff: 'Hit rate do cache <b>× 0,85</b>.', relic: 'Coração de pedra' },
  { name: 'Avalanche no cache', tier: 'III', rarity: 'rare', rl: 'rara', fam: 'fam-cache', target: 'cache', anchor: 'Cache', eff: 'Hit rate <b>0</b> por 20 s no cache alvo.', relic: 'Disjuntor' },
];
async function fxCurse(card = CURSES[0]) {
  let tid = card.target; if (!S.nodes[tid] || S.nodes[tid].dead) tid = 'sql';
  const n = S.nodes[tid];
  const box = $('#curses'); $('.none', box)?.remove();
  const chip = h(`<span class="curse-chip"><svg aria-hidden="true"><use href="#${card.fam}"/></svg>${card.name} ${card.tier}</span>`);
  box.appendChild(chip);
  setStatus(`Maldição <b>${card.name} ${card.tier}</b> presa em <b>${n.el.querySelector('.rn__name').textContent}</b>. Relíquia: ${card.relic}.`);
  const mark = () => {
    if (n.cursed) return; n.cursed = true;
    n.el.appendChild(h(`<svg class="rn__emblem" viewBox="0 0 64 64" aria-hidden="true">${sealInner(card)}</svg>`));
    const o = h(`<svg class="rn__curse" aria-hidden="true"><rect x=".5" y=".5" width="calc(100% - 1px)" height="calc(100% - 1px)" rx="6"/></svg>`);
    n.el.appendChild(o); return o;
  };
  const relic = () => { const s = $('#relic'); s.classList.add('full'); s.style.borderColor = 'var(--g-unique)'; s.style.color = 'var(--g-unique)'; s.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 19 12 12 21 5 12Z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/></svg>'; s.title = card.relic; };
  if (S.reduced) { mark(); relic(); return; }
  anim(chip, [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: EASE_OUT });
  const a = elS(chip), r = nodeS(n);
  const seal = fxEl(`<svg class="seal" viewBox="0 0 64 64" style="left:0;top:0">${sealInner(card)}</svg>`);
  const target = [r.x, r.y];
  await wait(200);
  await anim(seal, arcKeys([a.cx, a.cy + 6], target, 40, 14, 90, [0.6, 1.1]), { duration: 650, easing: EASE_IN, fill: 'forwards' });
  for (let i = 0; i < 28; i++) { const ang = (i / 28) * Math.PI * 2; spawn({ x: target[0] + Math.cos(ang) * 8, y: target[1] + Math.sin(ang) * 6, vx: Math.cos(ang) * rnd(70, 130), vy: Math.sin(ang) * rnd(50, 90), drag: 3.5, ttl: rnd(0.4, 0.7), s: rnd(3, 5), s1: 1, c: C.hot, a: 0.55 }); }
  ringAt(target[0], target[1], 26, 'rgba(255,90,110,.5)', 500, 0.3, 1.8, 2);
  anim(n.el, [{ transform: 'none' }, { transform: 'translateY(3px)', offset: 0.35 }, { transform: 'none' }], { duration: 250, easing: EASE_OUT });
  await wait(250);
  await anim(seal, [{ transform: `translate(${target[0]}px,${target[1]}px) rotate(90deg) scale(1.1)` }, { transform: `translate(${target[0]}px,${target[1]}px) rotate(90deg) scale(.38)`, opacity: 1 }], { duration: 220, easing: EASE_OUT });
  seal.remove();
  const o = mark();
  if (o) anim(o, [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 300, easing: EASE_OUT });
  const orb = fxEl(`<div class="orb" style="left:0;top:0;background:radial-gradient(circle,#fff6d8 0 20%,rgba(200,161,90,.9) 40%,rgba(200,161,90,0) 72%)"></div>`);
  const sl = elS($('#relic'));
  await flyOrb(orb, [r.cx, r.y], [sl.cx, sl.cy], C.gold, 520);
  relic(); ringAt(sl.cx, sl.cy, 15, 'var(--g-unique)', 400, 1, 1.8);
}
function sealInner(card) {
  return `<circle cx="32" cy="32" r="29" fill="#2a1420" stroke="#ff5a6e" stroke-width="2.4"/><circle cx="32" cy="32" r="23" fill="none" stroke="#ff5a6e" stroke-width="1" opacity=".5"/>
  <svg x="18" y="12" width="28" height="28" viewBox="0 0 24 24" color="#ff5a6e"><use href="#${card.fam}"/></svg>
  <text x="32" y="51" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="11" font-weight="600" fill="#ede8f1">${card.tier}</text>`;
}
async function flyOrb(orb, a, b, c, ms) {
  if (S.reduced) { orb.remove(); return; }
  const lift = 70;
  await tween(ms, (p) => {
    const [x, y] = quadAt(a, b, lift, p);
    orb.style.transform = `translate(${x}px,${y}px) scale(${lerp(1, 0.7, p)})`;
    spawn({ x: x + rnd(-3, 3), y: y + rnd(-3, 3), vx: rnd(-12, 12), vy: rnd(-12, 12), drag: 2, ttl: rnd(0.3, 0.55), s: rnd(2.5, 4.5), s1: 0.5, c });
  }, E.inOut);
  orb.remove();
}

async function fxWave() {
  await ensureSim();
  $('#wavet').textContent = 'Onda 4'; $('#wavev').textContent = '3.050 RPS · 60 s';
  const bar = $('#wavebar');
  setStatus('<b>Onda 4</b> chegando: 3.050 RPS por 60 s (6 s reais).');
  if (S.reduced) { bar.style.transform = 'scaleX(0)'; return; }
  anim($('#wave'), [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: EASE_OUT });
  bar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 6000, easing: 'linear', fill: 'forwards' });
  const v = $('#vign'); v.className = 'vign';
  anim(v, [{ opacity: 0 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], { duration: 800 });
  const c = nodeS(S.nodes.client), N = { high: 170, medium: 130, low: 60 }[S.quality];
  const vr = elS(vp);
  for (let i = 0; i < N; i++) {
    setTimeout(() => spawn({ x: vr.x - rnd(0, 30), y: rnd(vr.y + 10, vr.y + vr.h - 10), vx: rnd(160, 260), vy: rnd(-20, 20), tx: c.cx, ty: c.cy, pull: 900, drag: 1.6, ttl: 1.6, s: rnd(4.5, 8), s1: 3, c: Math.random() < 0.6 ? C.hot : C.arcane, a: 1 }), (i / N) * 650);
  }
  const ua = S.nodes.appA.util, ub = S.nodes.appB.util;
  await tween(1200, (p) => { S.dens = p < 0.5 ? lerp(1, 3, p * 2) : lerp(3, 1.6, (p - 0.5) * 2); if (!S.nodes.appA.dead) setUtil('appA', lerp(ua, Math.max(ua, 0.78), p)); if (!S.nodes.appB.dead) setUtil('appB', lerp(ub, Math.max(ub, 0.74), p)); }, E.lin);
}
function banner(title, sub, cls = '') {
  const b = fxEl(`<div class="banner"><strong>${title}</strong>${sub ? `<span class="mono ${cls}">${sub}</span>` : ''}</div>`);
  return b;
}
async function fxClear() {
  const nodes = Object.values(S.nodes).filter((n) => !n.dead);
  setStatus('<b>Onda limpa</b>: +620 de espólio e +5 de Integridade.');
  const after = () => { for (const n of nodes) { clearCracks(n, S.reduced ? 0 : 200); setUtil(n.id, Math.min(n.util, 0.5)); } S.dens = 1; $('#wavet').textContent = 'Entre ondas'; $('#wavev').textContent = ''; $('#wavebar').getAnimations().forEach((a) => a.cancel()); };
  const b = banner('Onda limpa', '+0');
  const sub = $('.mono', b);
  setIntegrity(Math.min(100, S.integrity + 5));
  if (S.reduced) { after(); sub.textContent = '+620 · +5 Integridade'; S.spoils += 620; $('#spoils').textContent = fmt(S.spoils); setTimeout(() => b.remove(), 2500); return; }
  const vr = elS(vp);
  const sw = fxEl(`<div class="sweep" style="left:${vr.x}px;top:${vr.y}px;bottom:auto;height:${vr.h}px;width:${vr.w * 0.34}px"></div>`);
  anim(sw, [{ transform: `translateX(${-vr.w * 0.34}px)` }, { transform: `translateX(${vr.w}px)` }], { duration: 900, easing: EASE_OUT }).then(() => sw.remove());
  for (const n of nodes) {
    const r = nodeS(n), at = clamp((r.cx - vr.x) / vr.w, 0, 1);
    setTimeout(() => { clearCracks(n, 200); setUtil(n.id, Math.min(n.util, 0.5)); }, 900 * E.out(at) * 0.75);
  }
  let goldN = 0; const cap = S.quality === 'low' ? 30 : 60;
  setTimeout(() => {
    for (const n of nodes) {
      const r = nodeS(n);
      for (let i = 0; i < 8 && goldN < cap; i++, goldN++) setTimeout(() => spawn({ x: r.x + rnd(6, r.w - 6), y: r.y + rnd(0, 8), vy: -rnd(30, 60), vx: rnd(-8, 8), gy: -8, drag: 0.4, ttl: rnd(1.1, 1.5), s: rnd(3.5, 6), s1: 1.5, c: Math.random() < 0.5 ? C.gold : C.rare, wob: 18 }), rnd(0, 300));
    }
  }, 300);
  anim(b, [{ opacity: 0, transform: 'translate(-50%, 8px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], { duration: 400, delay: 400, easing: EASE_OUT, fill: 'backwards' });
  await wait(400);
  countUp(sub, 0, 620, 800, (v) => `+${fmt(v)} · +5 Integridade`);
  countUp($('#spoils'), S.spoils, S.spoils + 620, 800); S.spoils += 620;
  await wait(1100); after();
  await wait(1000);
  await anim(b, [{ opacity: 1 }, { opacity: 0 }], { duration: 250, easing: EASE_IN }); b.remove();
}
function setIntegrity(v, animate = true) {
  const from = S.integrity; S.integrity = v;
  const fill = $('#integ > span'); fill.style.width = v + '%';
  fill.style.background = v < 35 ? 'var(--g-hot)' : v < 60 ? 'var(--g-warn)' : 'var(--g-ok)';
  countUp($('#integv'), from, v, animate ? 600 : 0);
}
async function fxWound() {
  const dmg = 15, from = S.integrity, to = Math.max(0, from - dmg);
  setStatus(`<b>Onda ferida</b>: −${dmg} de Integridade (${to} restantes). Culpado: <b>App Server A</b>, gargalo da onda.`);
  const culprit = S.nodes.appA;
  if (S.reduced) { setIntegrity(to); if (!culprit.dead) addCracks(culprit, culprit.cracks + 1, false); return; }
  const v = $('#vign'); v.className = 'vign hot';
  anim(v, [{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }], { duration: 600 });
  const m = $('#integ'), mr = elS(m);
  const chunk = fxEl(`<div style="position:absolute;left:${mr.x + (mr.w * to) / 100}px;top:${mr.y}px;width:${(mr.w * (from - to)) / 100}px;height:${mr.h}px;background:var(--g-hot)"></div>`);
  setTimeout(() => setIntegrity(to), 100);
  anim(chunk, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(12px) rotate(8deg)', opacity: 0 }], { duration: 600, delay: 100, easing: EASE_IN, fill: 'backwards' }).then(() => chunk.remove());
  const fl = fxEl(`<div class="floater" style="left:${mr.x + mr.w + 8}px;top:${mr.y + 8}px;color:var(--g-hot)">−${dmg}</div>`);
  anim(fl, [{ transform: 'none', opacity: 0 }, { transform: 'translateY(4px)', opacity: 1, offset: 0.2 }, { transform: 'translateY(22px)', opacity: 0 }], { duration: 1100, easing: EASE_OUT }).then(() => fl.remove());
  await wait(300);
  if (!culprit.dead) { addCracks(culprit, culprit.cracks + 1); const r = nodeS(culprit); burst(r.cx, r.y + r.h / 2, 10, { c: C.hot, v0: 30, v1: 90, s0: 2, s1: 3.5, t0: 0.3, t1: 0.6, jx: r.w / 3 }); }
}

async function fxDefeat() {
  setStatus('<b>Corrida quebrada</b>: a Integridade chegou a 0. Você fica com 25% do espólio: 1.240.');
  clearEnd();
  const wasSim = S.sim;
  S.grayed = true;
  const targets = [vp, $('#gl')];
  const end = fxEl(`<div class="end" id="end"><div class="sealbox"><div class="half h1" style="color:var(--g-dust)">${window.SG_SEAL_MONO}</div><div class="half h2" style="color:var(--g-dust)">${window.SG_SEAL_MONO}</div></div><h2>Corrida quebrada</h2><p>Você fica com 25% do espólio: <span class="mono">1.240</span></p><button class="g-btn g-btn--sm" type="button" data-reset>Recomeçar</button></div>`);
  $$('.half svg', end).forEach((s) => { s.setAttribute('width', 150); s.setAttribute('height', 150); });
  const [h1, h2] = $$('.half', end);
  h1.style.clipPath = 'polygon(0 0, 53% 0, 47% 28%, 55% 50%, 45% 72%, 51% 100%, 0 100%)';
  h2.style.clipPath = 'polygon(53% 0, 100% 0, 100% 100%, 51% 100%, 45% 72%, 55% 50%, 47% 28%)';
  setIntegrity(0);
  dimTo(0.4, S.reduced ? 0 : 900, S.reduced ? 0 : 300);
  if (S.reduced) { targets.forEach((t) => (t.style.filter = 'grayscale(1) brightness(.55)')); S.sim = false; h1.style.transform = 'translateX(-8px) rotate(-6deg)'; h2.style.transform = 'translateX(8px) rotate(6deg)'; return; }
  targets.forEach((t) => { t.style.transition = 'filter 1200ms cubic-bezier(.22,1,.36,1)'; t.style.filter = 'grayscale(1) brightness(.55)'; });
  if (wasSim) {
    for (const e of S.edges) for (const p of e.packets) { const [x, y] = w2s(...bez(e, p.u)); spawn({ x, y, vy: rnd(-10, 10), gy: 260, drag: 0.5, ttl: rnd(0.9, 1.3), s: 5, s1: 2, c: C.dust, a: 0.8 }); }
    S.sim = false;
  }
  end.style.opacity = 0;
  const sb = $('.sealbox', end);
  anim(end, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 600, fill: 'forwards' });
  $$('h2, p, button', end).forEach((el) => anim(el, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 400, delay: 900, easing: EASE_OUT, fill: 'backwards' }));
  anim(sb, [{ transform: 'scale(1.06)' }, { transform: 'none' }], { duration: 400, delay: 600, easing: EASE_OUT });
  setTimeout(() => { anim(h1, [{ transform: 'none' }, { transform: 'translateX(-8px) rotate(-6deg)' }], { duration: 600, easing: EASE_OUT, fill: 'forwards' }); anim(h2, [{ transform: 'none' }, { transform: 'translateX(8px) rotate(6deg)' }], { duration: 600, easing: EASE_OUT, fill: 'forwards' }); const r = elS(sb); burst(r.cx, r.cy, 14, { c: C.dust, matter: true, v0: 30, v1: 80, gy: 120, s0: 2, s1: 4, t0: 0.6, t1: 1 }); }, 900);
  const vr = elS(vp), N = S.quality === 'low' ? 24 : 50;
  for (let i = 0; i < N; i++) setTimeout(() => spawn({ x: rnd(vr.x, vr.x + vr.w), y: vr.y - 4, vy: rnd(20, 40), vx: rnd(-6, 6), ttl: rnd(2.2, 3), s: rnd(2.5, 4.5), s1: 2, c: C.dust, a: 0.7, matter: true, wob: 16 }), 800 + (i / N) * 2000);
  S.busy++; await wait(3000); S.busy--;
}
async function fxVictory() {
  setStatus('<b>Vitória</b>: as 8 rodadas aguentaram. Espólio × 1,5 = 6.210.');
  clearEnd();
  const end = fxEl(`<div class="end" id="end"><div class="sealbox g-frame g-frame--gold"><span class="g-corners"><i></i><i></i><i></i><i></i></span><div class="rays"></div>${window.SG_SEAL}</div><h2>Vitória</h2><p>Espólio × 1,5: <span class="mono">4.140</span></p><button class="g-btn g-btn--sm" type="button" data-reset>Recomeçar</button></div>`);
  const sig = $('.sealbox > svg', end); sig.setAttribute('width', 150); sig.setAttribute('height', 150);
  const lit = $$('circle[fill="#fbf5ff"][r="10"]', sig); lit.forEach((c) => { c.style.transformBox = 'fill-box'; c.style.transformOrigin = 'center'; });
  const sb = $('.sealbox', end), rays = $('.rays', end), num = $('p .mono', end);
  if (S.reduced) { dimTo(0.5, 0); num.textContent = '6.210'; return; }
  dimTo(0.5, 400);
  lit.forEach((c) => (c.style.opacity = 0.15));
  await anim(sb, [{ transform: 'scale(1.4)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: EASE_STAMP });
  lit.forEach((c, i) => anim(c, [{ opacity: 0.15, transform: 'scale(.5)' }, { opacity: 1, transform: 'scale(1.4)', offset: 0.5 }, { opacity: 1, transform: 'none' }], { duration: 360, delay: i * 70, easing: EASE_OUT, fill: 'forwards' }).then(() => (c.style.opacity = 1)));
  const r = elS(sb);
  flash(r.cx, r.cy, 260, C.gold, 0.45);
  rays.animate([{ transform: 'rotate(0deg)', opacity: 0 }, { transform: 'rotate(15deg)', opacity: 1, offset: 0.04 }, { transform: 'rotate(360deg)', opacity: 1 }], { duration: 24000, iterations: Infinity });
  const big = S.quality === 'low' ? 40 : 80;
  burst(r.cx, r.cy, big, { c: C.gold, v0: 140, v1: 380, drag: 2.2, gy: 90, s0: 3, s1: 6, t0: 0.9, t1: 1.6, send: 1 });
  burst(r.cx, r.cy, big / 4, { c: C.rare, v0: 80, v1: 220, drag: 2, gy: 60, s0: 3, s1: 5, t0: 0.8, t1: 1.3 });
  const vr = elS(vp), rain = S.quality === 'low' ? 16 : 40;
  for (let i = 0; i < rain; i++) setTimeout(() => spawn({ x: rnd(vr.x, vr.x + vr.w), y: vr.y, vy: rnd(40, 70), ttl: rnd(2, 2.8), s: rnd(3, 5), s1: 1.5, c: Math.random() < 0.6 ? C.gold : C.rare, wob: 20 }), 400 + (i / rain) * 2800);
  $$('h2, p, button', end).forEach((el) => anim(el, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 400, delay: 100, easing: EASE_OUT, fill: 'backwards' }));
  countUp(num, 4140, 6210, 800);
  S.busy++; await wait(3000); S.busy--;
}
function clearEnd() { $('#end')?.remove(); }

async function fxCrossroads(autoPick = null) {
  setStatus('<b>Encruzilhada</b>: escolha 1 de 3 maldições. Cada uma traz uma relíquia.');
  const wrap = fxEl(`<div class="cards" role="dialog" aria-label="Encruzilhada"><h2>Escolha uma maldição</h2><div class="row" role="radiogroup"></div></div>`);
  const row = $('.row', wrap);
  const cards = CURSES.map((c) => {
    const b = h(`<button class="card" type="button" role="radio" aria-checked="false" data-rarity="${c.rarity}"><span class="back"></span><span class="face"><svg class="fam" aria-hidden="true"><use href="#${c.fam}"/></svg><h3>${c.name} ${c.tier}</h3><span class="rar">${c.rl} · ${c.anchor}</span><p class="eff">${c.eff}</p><p>Relíquia: <b>${c.relic}</b></p></span><svg class="run" aria-hidden="true"><rect x=".75" y=".75" width="calc(100% - 1.5px)" height="calc(100% - 1.5px)" rx="4" pathLength="1"/></svg></button>`);
    row.appendChild(b); return b;
  });
  const blur = S.quality === 'high' && !S.reduced;
  if (S.reduced) { dimTo(0.8, 0); anim(wrap, [{ opacity: 0 }, { opacity: 1 }], { duration: 150 }); }
  else {
    dimTo(0.8, 350);
    if (blur) { world.style.transition = 'filter 350ms'; world.style.filter = 'blur(2px)'; }
    anim($('h2', wrap), [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 150, fill: 'backwards' });
    cards.forEach((b, i) => {
      anim(b, [{ transform: 'translateY(260px) rotateY(180deg) scale(.7)', opacity: 0 }, { transform: 'translateY(260px) rotateY(180deg) scale(.7)', opacity: 1, offset: 0.05 }, { transform: 'none', opacity: 1 }], { duration: 650, delay: 200 + i * 90, easing: EASE_OUT, fill: 'backwards' });
      const rect = $('.run rect', b);
      anim(rect, [{ strokeDasharray: '1 1', strokeDashoffset: 1, opacity: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0, opacity: 1, offset: 0.7 }, { strokeDasharray: '1 1', strokeDashoffset: 0, opacity: 0 }], { duration: 900, delay: 700 + i * 90, easing: EASE_OUT, fill: 'backwards' }).then(() => (rect.style.opacity = 0));
    });
  }
  setTimeout(() => cards[0].focus({ preventScroll: true }), S.reduced ? 160 : 900);
  const pick = await new Promise((res) => {
    cards.forEach((b, i) => b.addEventListener('click', () => res(i)));
    wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') res(-1); });
    if (autoPick != null) setTimeout(() => res(autoPick), S.reduced ? 600 : 1500);
  });
  if (pick >= 0) {
    cards[pick].setAttribute('aria-checked', 'true');
    if (!S.reduced) {
      anim(cards[pick], [{ transform: 'none' }, { transform: 'translateY(-12px) scale(1.04)' }], { duration: 200, easing: EASE_OUT, fill: 'forwards' });
      cards.forEach((b, i) => i !== pick && anim(b, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(12px)' }], { duration: 250, easing: EASE_IN, fill: 'forwards' }));
      await wait(380);
    }
  }
  await anim(wrap, [{ opacity: 1 }, { opacity: 0 }], { duration: S.reduced ? 150 : 220, easing: EASE_IN });
  wrap.remove();
  world.style.filter = '';
  dimTo(0, 250);
  if (pick >= 0) { setCurrent('curse'); showFicha('curse'); playhead('curse'); await fxCurse(CURSES[pick]); }
}

const BOONS = [
  { id: 'coffee', name: 'Café', rarity: 'normal', rl: 'comum · 2 ondas', waves: 2, eff: 'Computação <b>+15%</b> de capacidade.' },
  { id: 'index', name: 'Índice certeiro', rarity: 'rare', rl: 'rara · 3 ondas', waves: 3, eff: 'Consultas no SQL <b>25%</b> mais leves.' },
  { id: 'postmortem', name: 'Post-mortem sem culpa', rarity: 'unique', rl: 'lendária · 2 ondas', waves: 2, eff: 'A maldição mais forte perde <b>um grau</b>.' },
];
async function fxBoon(autoPick = 1) {
  setStatus('<b>Bênção</b> oferecida: escolha 1 de 3 ou siga sem bênção.');
  const wrap = fxEl(`<div class="cards" role="dialog" aria-label="Bênção"><h2>Uma bênção para a próxima onda</h2><div class="row" role="radiogroup"></div></div>`);
  const row = $('.row', wrap);
  const cards = BOONS.map((c) => {
    const b = h(`<button class="card boon-card" type="button" role="radio" aria-checked="false" data-rarity="${c.rarity}"><span class="face"><svg class="fam boon" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.5" fill="none" stroke="currentColor" stroke-width="1" pathLength="1"/><svg x="8" y="8" width="24" height="24" viewBox="0 0 24 24"><use href="#boon-${c.id}"/></svg></svg><h3>${c.name}</h3><span class="rar">${c.rl}</span><p class="eff">${c.eff}</p></span></button>`);
    row.appendChild(b); return b;
  });
  if (S.reduced) { dimTo(0.55, 0); anim(wrap, [{ opacity: 0 }, { opacity: 1 }], { duration: 150 }); }
  else {
    dimTo(0.55, 250);
    anim($('h2', wrap), [{ opacity: 0 }, { opacity: 1 }], { duration: 250, delay: 100, fill: 'backwards' });
    cards.forEach((b, i) => {
      anim(b, [{ transform: 'translateY(80px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 450, delay: 150 + i * 70, easing: EASE_OUT, fill: 'backwards' });
      const ring = $('circle', b);
      anim(ring, [{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { duration: 320, delay: 500 + i * 70, easing: EASE_OUT, fill: 'backwards' });
    });
  }
  const pick = await new Promise((res) => {
    cards.forEach((b, i) => b.addEventListener('click', () => res(i)));
    wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') res(-1); });
    if (autoPick != null) setTimeout(() => res(autoPick), S.reduced ? 600 : 1300);
  });
  if (pick < 0) { wrap.remove(); dimTo(0, 200); return; }
  const boon = BOONS[pick], b = cards[pick];
  b.setAttribute('aria-checked', 'true');
  const slot = $('#boon1').classList.contains('full') ? $('#boon2') : $('#boon1');
  const fillSlot = () => { slot.classList.add('full'); slot.style.borderColor = RCSS[boon.rarity]; slot.style.color = RCSS[boon.rarity]; slot.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#boon-${boon.id}"/></svg><span class="lbl">${boon.waves} ondas</span>`; slot.title = boon.name; };
  setStatus(`Bênção <b>${boon.name}</b> ativa por ${boon.waves} ondas: ${boon.eff.replace(/<\/?b>/g, '')}`);
  if (S.reduced) { cards.forEach((c, i) => i !== pick && (c.style.visibility = 'hidden')); await wait(300); wrap.remove(); dimTo(0, 0); fillSlot(); return; }
  anim(b, [{ transform: 'none' }, { transform: 'translateY(-12px) scale(1.04)' }], { duration: 200, easing: EASE_OUT, fill: 'forwards' });
  cards.forEach((c, i) => i !== pick && anim(c, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(14px)' }], { duration: 250, easing: EASE_IN, fill: 'forwards' }));
  await wait(250);
  const g = elS($('.fam', b)), sl = elS(slot);
  const orb = fxEl(`<div class="orb" style="left:0;top:0;color:${RCSS[boon.rarity]};background:radial-gradient(circle,#fff 0 18%,currentColor 40%,transparent 72%)"></div>`);
  anim(wrap, [{ opacity: 1 }, { opacity: 0 }], { duration: 300, delay: 100, easing: EASE_IN, fill: 'forwards' }).then(() => wrap.remove());
  dimTo(0, 400, 150);
  await flyOrb(orb, [g.cx, g.cy], [sl.cx, sl.cy], RC[boon.rarity], 600);
  fillSlot();
  ringAt(sl.cx, sl.cy, 15, RCSS[boon.rarity], 400, 1, 2);
  burst(sl.cx, sl.cy, 8, { c: RC[boon.rarity], v0: 30, v1: 70, s0: 2, s1: 3.5, t0: 0.3, t1: 0.5 });
}

const GOALS = ['Contar visitas', 'Dividir a carga', 'Lembrar o que é lido', 'Aguentar o pico', 'Sobreviver à queda'];
async function fxGoal() {
  if (!S.nodes.cache) { await fxSummon(); await wait(200); }
  const idx = S.goal, done = GOALS[idx - 1] || 'Meta', next = GOALS[idx] || null;
  const chk = $('#chk');
  setStatus(`Meta ${idx} de 5 cumprida: <b>${done}</b>.${next ? ` Próxima: ${next}.` : ' Pronto para Submeter.'}`);
  const t = fxEl(`<div class="toast"><svg aria-hidden="true"><use href="#i-check"/></svg><b>Meta cumprida · ${done}</b><span class="dust">${next ? 'Próxima: ' + next : 'Pronto para Submeter'}</span></div>`);
  if (S.reduced) {
    chk.classList.add('done'); $('#gcnt').innerHTML = `<span>${Math.min(5, idx + 1)}/5</span>`; if (next) $('#gtxt').innerHTML = `<span>${next}</span>`;
    S.goal = Math.min(5, idx + 1);
    setTimeout(() => { t.remove(); chk.classList.remove('done'); }, 4000); return;
  }
  anim(t, [{ opacity: 0, transform: 'translate(-50%,-10px)' }, { opacity: 1, transform: 'translate(-50%,0)' }], { duration: 260, easing: EASE_OUT });
  chk.classList.add('done');
  const path = $('path', chk);
  anim(path, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 300, easing: EASE_OUT });
  const c = elS(chk);
  setTimeout(() => burst(c.cx, c.cy, 6, { c: C.arcaneHi, v0: 50, v1: 110, drag: 3, s0: 2.5, s1: 4, t0: 0.4, t1: 0.6 }), 200);
  const cache = S.nodes.cache;
  if (cache) { const r = nodeS(cache); setTimeout(() => ringAt(r.cx, r.cy, Math.max(r.w, r.h) * 0.6, 'var(--g-arcane)', 600, 0.8, 1.15, 1.5), 100); }
  await wait(320);
  S.goal = Math.min(5, idx + 1);
  odo($('#gcnt'), `${S.goal}/5`);
  if (next) odo($('#gtxt'), next);
  await wait(2200);
  chk.classList.remove('done');
  await anim(t, [{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: EASE_IN }); t.remove();
}

async function fxXP() {
  const gain = 180, fill = $('#xpbar > span'), lab = $('#xpv');
  const fromPct = (S.xp / S.xpMax) * 100, over = S.xp + gain - S.xpMax;
  setStatus(`<b>+${gain} XP</b>. Subiu para o <b>Nível ${S.level + 1}</b>.`);
  const bar = elS($('#xpbar'));
  const fl = fxEl(`<div class="floater" style="left:${bar.x + bar.w / 2 - 24}px;top:${bar.y - 26}px;color:var(--g-arcane-hi)">+${gain} XP</div>`);
  if (S.reduced) {
    S.level++; S.xp = over; S.xpMax = 600; fill.style.width = (S.xp / S.xpMax) * 100 + '%'; lab.textContent = `${S.xp}/${S.xpMax} XP`;
    $('#lvl').innerHTML = `<span>${S.level}</span>`; $('.xpbar .lab b').textContent = `Nível ${S.level}`;
    setTimeout(() => fl.remove(), 1500); return;
  }
  anim(fl, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none', offset: 0.2 }, { opacity: 0, transform: 'translateY(-14px)' }], { duration: 1600, easing: EASE_OUT }).then(() => fl.remove());
  await tween(800, (p) => {
    const pct = lerp(fromPct, 100, p); fill.style.width = pct + '%';
    lab.textContent = `${Math.round(lerp(S.xp, S.xpMax, p))}/${S.xpMax} XP`;
    const x = bar.x + (bar.w * pct) / 100, y = bar.cy;
    spawn({ x, y, ttl: 0.06, s: 10, c: C.arcaneHi });
    if (Math.random() < 0.6) spawn({ x, y, vx: -rnd(20, 60), vy: rnd(-25, 10), drag: 2, ttl: rnd(0.3, 0.5), s: rnd(2, 3.5), s1: 0.5, c: C.arcane });
  });
  const lv = $('#lvl'), lr = elS(lv);
  S.level++;
  lv.classList.remove('glow'); void lv.offsetWidth; lv.classList.add('glow');
  odo(lv, String(S.level));
  ringAt(lr.cx, lr.cy, lr.w / 2, 'var(--g-arcane-hi)', 600, 1, 2.2, 1.5);
  burst(lr.cx, lr.cy, 12, { c: C.arcaneHi, v0: 50, v1: 120, drag: 2.5, s0: 2.5, s1: 4, t0: 0.4, t1: 0.7 });
  $('.xpbar .lab b').textContent = `Nível ${S.level}`;
  await wait(600);
  S.xpMax = 600; S.xp = over;
  fill.style.width = '0%';
  await tween(500, (p) => { fill.style.width = ((over * p) / S.xpMax) * 100 + '%'; lab.textContent = `${Math.round(over * p)}/${S.xpMax} XP`; });
}

async function fxAch() {
  $('.ach', fxl)?.remove();
  const sym = $('#rv2-cache_redis');
  const t = fxEl(`<div class="ach" role="status"><span class="ins"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${sym.innerHTML.replace(/<title>.*?<\/title>/, '')}</svg></span><b>Conquista: Sacou a tempo</b><span>+40 XP · cache antes do primeiro pico</span></div>`);
  setStatus('Conquista: <b>Sacou a tempo</b> · +40 XP.');
  const strokes = $$('.ins svg path, .ins svg rect, .ins svg g > *', t).filter((e) => e.getAttribute('fill') !== 'currentColor');
  const dots = $$('.ins svg [fill="currentColor"]', t);
  let hold = 4000, timer;
  const leave = async () => { await anim(t, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-8px)' }], { duration: 200, easing: EASE_IN }); t.remove(); };
  const arm = () => { clearTimeout(timer); timer = setTimeout(leave, hold); };
  t.addEventListener('mouseenter', () => clearTimeout(timer)); t.addEventListener('mouseleave', arm);
  t.addEventListener('focusin', () => clearTimeout(timer)); t.addEventListener('focusout', arm);
  if (S.reduced) { arm(); return; }
  anim(t, [{ opacity: 0, transform: 'translateY(-16px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: EASE_OUT });
  strokes.forEach((p) => { p.setAttribute('pathLength', 1); anim(p, [{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { duration: 600, delay: 200, easing: EASE_OUT, fill: 'backwards' }); });
  dots.forEach((d) => anim(d, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 750, fill: 'backwards' }));
  await wait(780);
  const ins = elS($('.ins', t));
  burst(ins.cx, ins.cy, 6, { c: C.gold, v0: 40, v1: 90, drag: 2.5, s0: 2.5, s1: 4, t0: 0.4, t1: 0.7 });
  arm();
}

/* ── ficha de cada efeito (mesmos números do VFX.md) ── */
const FICHA = {
  summon: { t: 'Invocação', k: 'node.summoned', d: 900, cost: 'M · 24 partículas + 1 SVG', ph: [['Arrasto', -420, 0, 'WA'], ['Círculo', 0, 360, 'SVG'], ['Clarão', 300, 460, 'GL'], ['Materializa', 340, 640, 'CSS'], ['Faíscas', 340, 900, 'GL'], ['Assenta', 640, 900, 'SVG']], red: 'Cartão com fade de 150 ms; o círculo aparece parado por 400 ms e some. Sem faísca, sem clarão.', snd: '“Thrum” grave de 110 Hz e nota afinada pela raridade (normal 523 Hz, mágica 659, rara 784).', fb: 'Faíscas em Canvas 2D; sem canvas, só o círculo e o cartão.' },
  edge: { t: 'Fio de mana', k: 'edge.created', d: 620, cost: 'B/M · 14 partículas', ph: [['Fio de mana', 0, 380, 'SVG'], ['Cabeça e rastro', 0, 380, 'GL'], ['Chegada', 380, 620, 'CSS']], red: 'A aresta aparece inteira; a porta de entrada fica com contorno arcano por 200 ms.', snd: 'Glissando curto 520→780 Hz (120 ms).', fb: 'Rastro em Canvas 2D; a aresta continua sendo SVG.' },
  sim: { t: 'Simulação e pacotes', k: 'sim.started · sim.tick', d: 1400, cost: 'M · até 40% do teto em pacotes', ph: [['Ignição', 0, 700, 'CSS'], ['Arestas acendem (BFS)', 0, 400, 'SVG'], ['Fluxo de pacotes', 300, 1400, 'GL']], red: 'Sem anel nem pacote: a aresta ativa vira tracejado parado, com o rótulo de tráfego.', snd: 'Opcional e desligado por padrão: zumbido baixo que sobe com o RPS.', fb: 'Pacotes em Canvas 2D; sem canvas, tracejado parado.' },
  heat: { t: 'Gargalo', k: 'node.heat · node.queue', d: 3200, cost: 'M por nó quente · fumaça só nos 3 mais quentes', ph: [['Morno (70%)', 900, 1700, 'CSS'], ['Brasas', 900, 1700, 'GL'], ['Quente (90%) + rachaduras', 1700, 2700, 'SVG'], ['Fumaça', 1700, 3200, 'GL'], ['Saturado + tremor + fila', 2700, 3200, 'CSS']], red: 'Cor, % e rachaduras aparecem prontas; sem fumaça, brasa ou tremor; fila com contador e losangos parados.', snd: 'Estalo seco ao entrar em quente, no máximo 1 a cada 3 s no canvas todo.', fb: 'Fumaça em Canvas 2D; sem canvas, só cor, % e rachaduras.' },
  down: { t: 'Queda de nó (Desastre)', k: 'node.down', d: 1300, cost: 'A por 1 s · 13 cacos + 30 de poeira', ph: [['Estalo', 0, 120, 'CSS'], ['Estilhaço', 120, 820, 'WA'], ['Poeira', 120, 900, 'GL'], ['Apagão (casca)', 500, 900, 'CSS'], ['Desvio do tráfego', 700, 1300, 'SVG']], red: 'Troca direta para a casca em 150 ms; o caminho alternativo fica destacado por 1 s.', snd: 'Vidro grave (passa-banda 1,2 kHz caindo a 300 Hz) e “desligar” 220→80 Hz.', fb: 'Poeira em Canvas 2D; os cacos são DOM e não dependem de WebGL.' },
  crossroads: { t: 'Encruzilhada', k: 'rogue.crossroads.opened', d: 1100, cost: 'M · desfoque só no Alto', ph: [['Escurece', 0, 350, 'CSS'], ['Cartas dadas', 200, 900, 'WA'], ['Borda da raridade', 700, 1100, 'SVG']], red: 'Fade de 150 ms para as cartas já no lugar.', snd: 'Três “cartas” (ruído curto filtrado) e nota suspensa.', fb: 'Igual: é tudo DOM.' },
  curse: { t: 'Maldição chegando', k: 'rogue.curse.applied', d: 1900, cost: 'M', ph: [['Selo nasce', 0, 200, 'CSS'], ['Desce em arco', 200, 850, 'WA'], ['Impacto', 850, 1100, 'GL'], ['Marca no nó', 1100, 1400, 'SVG'], ['Relíquia ao HUD', 1400, 1900, 'WA']], red: 'Chip, emblema, tracejado e relíquia aparecem prontos.', snd: 'Gongo grave (98 + 147 Hz) e três cliques de corrente.', fb: 'Brasas do impacto em Canvas 2D.' },
  wave: { t: 'Onda chegando', k: 'rogue.wave.started', d: 1200, cost: 'A por 1,2 s · horda de 60 a 170', ph: [['Faixa da onda', 0, 300, 'CSS'], ['Horda', 0, 1200, 'GL'], ['Pressão (vinheta)', 0, 800, 'CSS']], red: 'Faixa e linha do tempo aparecem; sem horda.', snd: 'Tambor grave (60 Hz) três vezes, acelerando.', fb: 'Horda em Canvas 2D com metade das partículas.' },
  clear: { t: 'Onda limpa', k: 'rogue.wave.cleared', d: 1800, cost: 'M · ouro até 60', ph: [['Onda de luz', 0, 900, 'CSS'], ['Rachaduras somem', 0, 700, 'SVG'], ['Partículas douradas', 300, 1800, 'GL'], ['Placar', 400, 1200, 'CSS']], red: 'Banner e números finais direto, sem varredura nem ouro.', snd: 'Acorde maior arpejado (523, 659, 784 Hz).', fb: 'Ouro em Canvas 2D.' },
  wound: { t: 'Onda ferida', k: 'rogue.wave.wounded', d: 900, cost: 'B', ph: [['Golpe (vinheta)', 0, 600, 'CSS'], ['Integridade cai', 100, 700, 'WA'], ['Culpado racha', 300, 900, 'SVG']], red: 'Medidor e número no valor final; a rachadura já desenhada.', snd: 'Golpe abafado (passa-baixa 400 Hz) e nota menor descendo.', fb: 'Igual: não usa partícula essencial.' },
  boon: { t: 'Bênção', k: 'rogue.boon.offered · rogue.boon.chosen', d: 2400, cost: 'M · rastro de até 30', ph: [['Escurece', 0, 250, 'CSS'], ['Cartas sobem', 150, 700, 'WA'], ['Anel da raridade', 500, 800, 'SVG'], ['Escolha', 1300, 1550, 'WA'], ['Orbe ao HUD', 1550, 2150, 'GL'], ['Encaixe', 2150, 2400, 'CSS']], red: 'Cartas no lugar com fade; a escolhida fica marcada e o glifo aparece no slot.', snd: 'Nota que sobe (440→880 Hz) e clique de encaixe.', fb: 'Rastro em Canvas 2D.' },
  victory: { t: 'Vitória', k: 'rogue.run.victory', d: 3400, cost: 'A por 3 s · 80 + 40', ph: [['Carimbo do sigilo', 0, 420, 'WA'], ['Clarão único', 300, 500, 'GL'], ['Raios girando', 400, 3400, 'CSS'], ['Explosão e chuva', 400, 3400, 'GL'], ['Placar', 500, 1300, 'CSS']], red: 'Selo, texto e número finais, sem raios girando nem partículas.', snd: 'Fanfarra curta sintetizada (quinta e oitava, 3 notas).', fb: 'Ouro em Canvas 2D.' },
  defeat: { t: 'Derrota', k: 'rogue.run.broken', d: 3000, cost: 'A · filter no mundo, uma vez por corrida', ph: [['Esfria (cinza)', 0, 1200, 'CSS'], ['Pacotes caem', 0, 1300, 'GL'], ['Sigilo racha', 600, 1500, 'SVG'], ['Cinzas', 800, 3000, 'GL'], ['Texto', 900, 1300, 'CSS']], red: 'Mundo cinza e sigilo já rachado, texto junto.', snd: 'Sino grave desafinado (110 e 116 Hz) por 2 s.', fb: 'Cinzas em Canvas 2D.' },
  goal: { t: 'Meta cumprida', k: 'mission.goal.met', d: 2500, cost: 'B', ph: [['Check se desenha', 0, 300, 'SVG'], ['Centelhas', 200, 700, 'GL'], ['Anel no nó da meta', 100, 700, 'CSS'], ['Contador e próxima meta', 300, 560, 'CSS'], ['Aviso', 0, 2500, 'CSS']], red: 'Check e contador no estado final; o aviso fica 4 s.', snd: 'O som do selo uma oitava acima, curto e baixo.', fb: 'Igual, sem centelhas.' },
  xp: { t: 'XP e subida de nível', k: 'progress.xp · progress.levelup', d: 1900, cost: 'B', ph: [['Barra enche', 0, 800, 'CSS'], ['Cabeça brilhante', 0, 800, 'GL'], ['Nível (brilho único)', 800, 1400, 'CSS'], ['Sobra', 1400, 1900, 'CSS']], red: 'Números e barra no valor final; “Nível 7” anunciado pela região viva. Sem brilho.', snd: 'Arpejo ascendente de 4 notas.', fb: 'Igual, sem a cabeça brilhante.' },
  ach: { t: 'Conquista', k: 'progress.achievement', d: 4000, cost: 'B', ph: [['Aviso entra', 0, 320, 'CSS'], ['Runa se desenha', 200, 800, 'SVG'], ['Centelhas', 780, 1300, 'GL'], ['Fica (pausa no hover)', 320, 4000, 'CSS']], red: 'O aviso aparece e some sem deslocamento; a runa já pronta.', snd: 'Sino claro (1.318 Hz) com decaimento de 600 ms.', fb: 'Igual, sem centelhas.' },
};
function showFicha(name) {
  const f = FICHA[name]; if (!f) return;
  $('#f-title').textContent = f.t; $('#f-key').textContent = f.k;
  $('#f-facts').innerHTML = `<span>Duração <b>${(f.d / 1000).toLocaleString('pt-BR')} s</b></span><span>Custo <b>${f.cost}</b></span><span>Teto agora <b>${QCAP[S.quality]} partículas</b></span>`;
  const t0 = Math.min(0, ...f.ph.map((p) => p[1])), span = f.d - t0;
  const tl = $('#f-tl'); tl.innerHTML = '';
  for (const [lab, a, b, l] of f.ph) {
    tl.append(h(`<span class="lab">${lab}</span>`));
    const trk = h(`<span class="trk"></span>`);
    trk.append(h(`<span class="seg-bar" data-l="${l}" style="left:${((a - t0) / span) * 100}%;width:${Math.max(1.5, ((b - a) / span) * 100)}%"><em>${l === 'WA' ? 'DOM' : l === 'GL' ? '' : ''}</em></span>`));
    tl.append(trk);
  }
  tl.append(h(`<div class="axis"><span>${t0 ? (t0 / 1000).toFixed(1).replace('.', ',') + ' s' : '0'}</span><span>${(f.d / 1000).toFixed(1).replace('.', ',')} s</span></div>`));
  tl.append(h(`<span class="head" id="f-head"></span>`));
  $('#f-red').textContent = f.red; $('#f-snd').textContent = f.snd; $('#f-fb').textContent = f.fb;
}
let headAnim = null;
function playhead(name) {
  const f = FICHA[name], head = $('#f-head'); if (!f || !head) return;
  headAnim?.cancel();
  if (S.reduced) return;
  const tl = $('#f-tl'), trk = $('.trk', tl); if (!trk) return;
  const x0 = trk.offsetLeft, w = trk.offsetWidth;
  const t0 = Math.min(0, ...f.ph.map((p) => p[1]));
  headAnim = head.animate([{ transform: `translateX(${x0}px)`, opacity: 0.9 }, { transform: `translateX(${x0 + w}px)`, opacity: 0.9 }], { duration: f.d - t0, easing: 'linear' });
  headAnim.onfinish = () => (head.style.opacity = 0);
}
function setCurrent(name) { $$('.ev').forEach((b) => b.setAttribute('aria-current', b.dataset.fx === name ? 'true' : 'false')); }

const RUN = { summon: () => fxSummon('cache_redis', null, $('.rune-btn[data-type="cache_redis"]')), edge: fxEdge, sim: () => fxSim(), heat: fxHeat, down: fxDown, crossroads: () => fxCrossroads(), curse: () => fxCurse(), wave: fxWave, clear: fxClear, wound: fxWound, boon: () => fxBoon(null), victory: fxVictory, defeat: fxDefeat, goal: fxGoal, xp: fxXP, ach: fxAch };
async function play(name, ...args) {
  setCurrent(name); showFicha(name); playhead(name);
  S.busy++; wake();
  try { await (args.length ? AUTO[name](...args) : RUN[name]()); } finally { S.busy--; wake(); }
}
const AUTO = { crossroads: (i) => fxCrossroads(i), boon: (i) => fxBoon(i) };

function reset() {
  tweens.length = 0; P.n = 0;
  fxl.innerHTML = ''; clearEnd();
  for (const id of Object.keys(S.nodes)) S.nodes[id].el.remove();
  edgesSvg.innerHTML = ''; S.nodes = {}; S.edges = []; S.extras = []; S.sim = false; S.dens = 1; S.grayed = false;
  for (const t of [vp, $('#gl'), world]) { t.style.transition = ''; t.style.filter = ''; }
  dimTo(0, 0);
  const L = LAY[S.layout];
  for (const id of ['client', 'lb', 'appA', 'appB', 'sql']) addNode(id, DEFS[id], L[id]);
  for (const [a, b, r] of BASE_EDGES) addEdge(a, b, r);
  S.integrity = 80; setIntegrity(80, false); S.spoils = 4140; $('#spoils').textContent = fmt(4140);
  $('#curses').innerHTML = '<span class="none">nenhuma</span>';
  for (const s of ['#relic', '#boon1', '#boon2']) { const e = $(s); e.className = 'slot'; e.innerHTML = ''; e.style.cssText = ''; e.removeAttribute('title'); }
  $('#wavet').textContent = 'Entre ondas'; $('#wavev').textContent = ''; const wb = $('#wavebar'); wb.getAnimations().forEach((a) => a.cancel()); wb.style.transform = '';
  S.goal = 3; $('#gcnt').innerHTML = '<span>3/5</span>'; $('#gtxt').innerHTML = '<span>Lembrar o que é lido</span>'; $('#chk').classList.remove('done');
  S.level = 6; S.xp = 380; S.xpMax = 500; $('#lvl').innerHTML = '<span>6</span>'; $('#xpbar > span').style.width = '76%'; $('#xpv').textContent = '380/500 XP'; $('.xpbar .lab b').textContent = 'Nível 6';
  setStatus('Canvas restaurado. Escolha um efeito ou arraste uma runa do Grimório.');
  wake();
}

async function tour() {
  reset(); await wait(300);
  const seq = [['summon'], ['edge'], ['sim'], ['heat'], ['crossroads', 0], ['wave'], ['wound'], ['clear'], ['boon', 1], ['down'], ['goal'], ['xp'], ['ach'], ['victory']];
  for (const [n, ...a] of seq) { await play(n, ...a); await wait(S.reduced ? 500 : 700); }
}

/* ── arrastar runa do Grimório ── */
function setupDrag() {
  for (const btn of $$('.rune-btn')) {
    btn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); summonFromRail(btn, null); } });
    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const type = btn.dataset.type, col = getComputedStyle(btn).getPropertyValue('--rc');
      const sr = stage.getBoundingClientRect();
      const ghost = fxEl(`<div class="ghost" style="--rc:${col};left:${e.clientX - sr.left}px;top:${e.clientY - sr.top}px"><svg><use href="#rv2-${type}-d"/></svg></div>`);
      const ring = fxEl(`<div class="drop-ring" style="--rc:${col};display:none"></div>`);
      let moved = false;
      const mv = (ev) => {
        const x = ev.clientX - sr.left, y = ev.clientY - sr.top; moved = true;
        ghost.style.left = x + 'px'; ghost.style.top = y + 'px';
        const inVp = x > vp.offsetLeft && y > vp.offsetTop && y < vp.offsetTop + vp.clientHeight;
        const rr = 176 * S.s * 0.62;
        ring.style.display = inVp ? 'block' : 'none'; ring.style.left = x - rr + 'px'; ring.style.top = y - rr + 'px'; ring.style.width = ring.style.height = 2 * rr + 'px';
      };
      const up = (ev) => {
        removeEventListener('pointermove', mv); removeEventListener('pointerup', up);
        ghost.remove(); ring.remove();
        const x = ev.clientX - sr.left, y = ev.clientY - sr.top;
        const inVp = x > vp.offsetLeft && y > vp.offsetTop && y < vp.offsetTop + vp.clientHeight;
        if (!moved || !inVp) { summonFromRail(btn, null); return; }
        play2(() => fxSummon(type, [(x - S.ox) / S.s, (y - S.oy) / S.s]));
      };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    });
  }
}
function summonFromRail(btn, at) {
  const type = btn.dataset.type;
  if (type === 'cache_redis') { play('summon'); return; }
  const L = LAY[S.layout], spots = S.layout === 'wide' ? [[250, 380], [470, 380], [700, 30]] : [[112, 270], [112, 440], [112, 560]];
  play2(() => fxSummon(type, spots[S.extras.length % 3], btn));
  void at; void L;
}
async function play2(fn) { setCurrent('summon'); showFicha('summon'); playhead('summon'); S.busy++; wake(); try { await fn(); } finally { S.busy--; } }

/* ── controles ── */
function applyReduced(v) { S.reduced = v; $('#reduced').checked = v; document.documentElement.dataset.reduced = v ? 'on' : 'off'; for (const e of S.edges) e.path.classList.toggle('static', v && S.sim); }
function applyQuality(q) { S.quality = q; $$('#quality button').forEach((b) => b.setAttribute('aria-checked', b.dataset.q === q ? 'true' : 'false')); fit(); const cur = $('.ev[aria-current="true"]'); if (cur) showFicha(cur.dataset.fx); }

async function main() {
  applyReduced(S.reduced);
  $('#reduced').addEventListener('change', (e) => applyReduced(e.target.checked));
  $$('#quality button').forEach((b) => b.addEventListener('click', () => applyQuality(b.dataset.q)));
  $$('.ev').forEach((b) => b.addEventListener('click', () => play(b.dataset.fx)));
  $('#reset').addEventListener('click', reset);
  $('#tour').addEventListener('click', tour);
  fxl.addEventListener('click', (e) => { if (e.target.closest('[data-reset]')) reset(); });
  setupDrag();
  R = await makeRenderer();
  $('#rname').textContent = R.name === 'WebGL' ? 'partículas (WebGL)' : 'partículas (2D)';
  applyQuality(S.quality);
  reset();
  showFicha('summon');
  new ResizeObserver(() => fit()).observe(stage);
  new IntersectionObserver((ents) => { S.visible = ents[0].isIntersecting && !document.hidden; if (S.visible) wake(); }, { threshold: 0.05 }).observe(stage);
  document.addEventListener('visibilitychange', () => { S.visible = !document.hidden; if (S.visible) wake(); });
  window.SGFX = { play, reset, tour, S, applyReduced, applyQuality, get renderer() { return R.name; } };
  document.documentElement.dataset.ready = '1';
}
main();

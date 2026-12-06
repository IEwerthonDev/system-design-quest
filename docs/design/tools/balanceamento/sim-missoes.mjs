// Uso (Node ≥ 22.18): node --no-warnings --experimental-transform-types --import ./ts-loader.mjs sim-missoes.mjs [fichas|missoes|teto|bots|dano|fila] [--proposta] [--surto=2]
// fichas: mede os desenhos de referência das 5 fichas v2 (libs/shared/src/missions/fichas) na carga da missão: custo, p99, folga, metas e estrelas, e o teto ≈ 1,25 × ótimo.
//   fichas --fatias: acrescenta, por desenho, a fatia de cada tipo de componente na conta (fixo + por requisição).
//   --preco-antigo: mede com os preços de antes da AD-064 (DNS $0,40/M, LB $0,20/M + $25, CDN $0,75/M, serverless $3,50/M, API Gateway $1/M + $10).
import { COMPONENT_PROFILES } from '../../../../libs/shared/src/simulation/component-profiles.ts';
import { evaluateSimulation } from '../../../../libs/shared/src/simulation/evaluate-simulation.ts';
import { findHeadroom } from '../../../../libs/shared/src/simulation/headroom.ts';
import { normalizeGraph } from '../../../../libs/shared/src/schema/normalize-graph.ts';

const mode = process.argv[2] ?? 'missoes';
const proposal = process.argv.includes('--proposta');
const SURTO = Number((process.argv.find((a) => a.startsWith('--surto=')) ?? '--surto=2').split('=')[1]);

const PROPOSTA = {
  load_balancer: { costPerMillionRequestsUsd: 0.05, monthlyCostUsd: 20 },
  dns: { costPerMillionRequestsUsd: 0, monthlyCostUsd: 1 },
  cdn: { costPerMillionRequestsUsd: 0.1 },
  serverless: { costPerMillionRequestsUsd: 0.4 },
  api_gateway: { costPerMillionRequestsUsd: 0.1, monthlyCostUsd: 30 },
};
if (proposal) for (const [t, patch] of Object.entries(PROPOSTA)) Object.assign(COMPONENT_PROFILES[t], patch);
const PRECO_ANTIGO = {
  load_balancer: { costPerMillionRequestsUsd: 0.2, monthlyCostUsd: 25 },
  dns: { costPerMillionRequestsUsd: 0.4, monthlyCostUsd: 1 },
  cdn: { costPerMillionRequestsUsd: 0.75 },
  serverless: { costPerMillionRequestsUsd: 3.5 },
  api_gateway: { costPerMillionRequestsUsd: 1, monthlyCostUsd: 10 },
};
if (process.argv.includes('--preco-antigo')) for (const [t, patch] of Object.entries(PRECO_ANTIGO)) Object.assign(COMPONENT_PROFILES[t], patch);
const SECONDS_PER_MONTH = 2_592_000;
function costSlices(g, ev) {
  const byType = {};
  for (const n of g.nodes) {
    const p = COMPONENT_PROFILES[n.type];
    const c = n.config;
    let units = Math.max(1, n.replicas ?? 1);
    if (c?.kind === 'sql_db') units *= Math.max(1, c.shardCount) * Math.max(1, c.replicationFactor);
    if (c?.kind === 'nosql_db' || c?.kind === 'search') units *= Math.max(1, c.shardCount);
    if (c?.kind === 'kafka') units *= Math.max(1, Math.ceil(c.replicationFactor));
    const served = ev.runtime[n.id]?.servedRps ?? 0;
    byType[n.type] = (byType[n.type] ?? 0) + p.monthlyCostUsd * units + (served * SECONDS_PER_MONTH * p.costPerMillionRequestsUsd) / 1e6;
  }
  const total = Object.values(byType).reduce((a, b) => a + b, 0) || 1;
  return Object.entries(byType)
    .sort((a, b) => b[1] - a[1])
    .filter(([, v]) => v / total >= 0.03)
    .map(([t, v]) => `${t} ${Math.round((100 * v) / total)} %`)
    .join(', ');
}

const rps = (r) => Math.round((1000 * 1.45 ** (r - 1)) / 50) * 50;
const tetoAtual = (r) => 600 + 0.9 * rps(r);
const tetoProposto = (r) => 400 + 0.5 * rps(r);
const teto = proposal ? tetoProposto : tetoAtual;

const node = (id, type, replicas = 1, config) => ({ id, type, label: id, replicas, position: { x: 0, y: 0 }, ...(config ? { config } : {}) });
const edge = (from, to) => ({ id: `${from}-${to}`, from, to, direction: 'forward' });
const sqlCfg = (shards = 1, rf = 1) => ({ kind: 'sql_db', shardCount: shards, partitioningStrategy: 'hash', keySkew: 0, accessPattern: 'read_write', topologyRole: 'primary', replicationFactor: rf, consistency: 'strong' });
const cacheCfg = (hit) => ({ kind: 'cache', hitRate: hit, maxMemoryGb: 4, evictionPolicy: 'lru' });

function graph(nodes, links, ingress, readPct) {
  const simulation = { running: false, speed: 1, traffic: 3, readRatio: readPct, rps: ingress, readRps: (ingress * readPct) / 100, writeRps: (ingress * (100 - readPct)) / 100, growthFactor: 1, targetAvailability: 99.5 };
  return normalizeGraph({ nodes, edges: links.map(([a, b]) => edge(a, b)), simulation });
}

const MISSOES = {
  'F1 encurtador (11,6k leituras + 1,16k escritas/s)': {
    ingress: 12_760, read: 91,
    variantes: {
      'LB→App×8→SQL': () => [[node('c', 'client_web'), node('lb', 'load_balancer'), node('app', 'app_server', 8), node('sql', 'sql_db', 1, sqlCfg())], [['c', 'lb'], ['lb', 'app'], ['app', 'sql']]],
      '+Cache 90%': () => [[node('c', 'client_web'), node('lb', 'load_balancer'), node('app', 'app_server', 8), node('sql', 'sql_db', 1, sqlCfg()), node('ca', 'cache_redis', 1, cacheCfg(90))], [['c', 'lb'], ['lb', 'app'], ['app', 'sql'], ['app', 'ca']]],
      '+Cache +SQL rf2': () => [[node('c', 'client_web'), node('lb', 'load_balancer'), node('app', 'app_server', 8), node('sql', 'sql_db', 1, sqlCfg(1, 2)), node('ca', 'cache_redis', 2, cacheCfg(90))], [['c', 'lb'], ['lb', 'app'], ['app', 'sql'], ['app', 'ca']]],
      '+CDN 80% +Cache +SQL rf2': () => [[node('c', 'client_web'), node('cdn', 'cdn', 1, { kind: 'cdn', hitRate: 80, ttlSeconds: 3600, edgeRegions: 8 }), node('lb', 'load_balancer'), node('app', 'app_server', 4), node('sql', 'sql_db', 1, sqlCfg(1, 2)), node('ca', 'cache_redis', 2, cacheCfg(90))], [['c', 'cdn'], ['cdn', 'lb'], ['lb', 'app'], ['app', 'sql'], ['app', 'ca']]],
    },
  },
  'F2 API com picos (5k/s, pico ×4)': {
    ingress: 20_000, read: 80,
    variantes: {
      'LB→App×4→SQL (sem limite)': () => [[node('c', 'client_web'), node('lb', 'load_balancer'), node('app', 'app_server', 4), node('sql', 'sql_db', 1, sqlCfg(1, 2))], [['c', 'lb'], ['lb', 'app'], ['app', 'sql']]],
      'Rate limiter global 8k/s': () => [[node('c', 'client_web'), node('rl', 'rate_limiter', 1, { kind: 'rate_limiter', algorithm: 'token_bucket', limitPerSec: 8000, scope: 'global' }), node('lb', 'load_balancer'), node('app', 'app_server', 4), node('sql', 'sql_db', 1, sqlCfg(1, 2))], [['c', 'rl'], ['rl', 'lb'], ['lb', 'app'], ['app', 'sql']]],
      'Gateway + cache 80%': () => [[node('c', 'client_web'), node('gw', 'api_gateway', 2), node('app', 'app_server', 6), node('sql', 'sql_db', 1, sqlCfg(1, 2)), node('ca', 'cache_redis', 1, cacheCfg(80))], [['c', 'gw'], ['gw', 'app'], ['app', 'sql'], ['app', 'ca']]],
    },
  },
  'M1 chat (23k msg/s, 50% leitura de histórico)': {
    ingress: 23_000, read: 50,
    variantes: {
      'LB→WS×3→Kafka→Worker×8→NoSQL': () => [[node('c', 'client_mobile'), node('lb', 'load_balancer'), node('ws', 'websocket_gateway', 3), node('k', 'kafka'), node('w', 'worker', 8), node('db', 'nosql_db', 1, { kind: 'nosql_db', accessPattern: 'read_write', topologyRole: 'primary', model: 'wide_column', shardCount: 3, consistency: 'quorum' })], [['c', 'lb'], ['lb', 'ws'], ['ws', 'k'], ['k', 'w'], ['w', 'db'], ['ws', 'db']]],
      '+Cache de presença': () => [[node('c', 'client_mobile'), node('lb', 'load_balancer'), node('ws', 'websocket_gateway', 3), node('k', 'kafka'), node('w', 'worker', 8), node('db', 'nosql_db', 1, { kind: 'nosql_db', accessPattern: 'read_write', topologyRole: 'primary', model: 'wide_column', shardCount: 3, consistency: 'quorum' }), node('ca', 'cache_redis', 1, cacheCfg(85))], [['c', 'lb'], ['lb', 'ws'], ['ws', 'k'], ['k', 'w'], ['w', 'db'], ['ws', 'db'], ['ws', 'ca']]],
    },
  },
  'M2 feed (300k leituras/s, 6k posts/s)': {
    ingress: 306_000, read: 98,
    variantes: {
      'Pull: App×150→NoSQL×30': () => [[node('c', 'client_mobile'), node('lb', 'load_balancer', 8), node('app', 'app_server', 150), node('db', 'nosql_db', 1, { kind: 'nosql_db', accessPattern: 'read_write', topologyRole: 'primary', model: 'wide_column', shardCount: 30, consistency: 'one' })], [['c', 'lb'], ['lb', 'app'], ['app', 'db']]],
      'Push: +Kafka→Worker +Redis timeline 95%': () => [[node('c', 'client_mobile'), node('lb', 'load_balancer', 8), node('app', 'app_server', 160), node('db', 'nosql_db', 1, { kind: 'nosql_db', accessPattern: 'read_write', topologyRole: 'primary', model: 'wide_column', shardCount: 6, consistency: 'one' }), node('ca', 'cache_redis', 4, cacheCfg(95)), node('k', 'kafka', 2), node('w', 'worker', 20)], [['c', 'lb'], ['lb', 'app'], ['app', 'db'], ['app', 'ca'], ['app', 'k'], ['k', 'w'], ['w', 'ca']]],
    },
  },
  'D1 entregas (25k posições/s + 300 pedidos/s)': {
    ingress: 25_300, read: 20,
    variantes: {
      'App×15→SQL (posição no banco)': () => [[node('c', 'client_mobile'), node('lb', 'load_balancer'), node('app', 'app_server', 15), node('sql', 'sql_db', 1, sqlCfg(1, 2))], [['c', 'lb'], ['lb', 'app'], ['app', 'sql']]],
      'WS→Kafka→Worker→Redis geo (pedidos fora do caminho quente)': () => [[node('c', 'client_mobile'), node('lb', 'load_balancer'), node('ws', 'websocket_gateway', 2), node('k', 'kafka'), node('w', 'worker', 4), node('ca', 'cache_redis', 1, cacheCfg(95))], [['c', 'lb'], ['lb', 'ws'], ['ws', 'k'], ['k', 'w'], ['w', 'ca'], ['ws', 'ca']]],
    },
  },
};

function hottest(ev) {
  return Object.entries(ev.runtime).filter(([id]) => id !== 'c').sort((a, b) => b[1].utilization - a[1].utilization)[0];
}

function grow(nodes, id, ingress, readPct) {
  const n = nodes.find((x) => x.id === id);
  const c = n.config;
  if (c?.kind === 'sql_db') {
    const writeUtil = (ingress * (100 - readPct)) / 100 / (COMPONENT_PROFILES.sql_db.writeCapacityRps * c.shardCount);
    if (writeUtil > 0.7 || c.replicationFactor >= 3) c.shardCount++;
    else c.replicationFactor++;
  } else if (c?.kind === 'nosql_db') c.shardCount++;
  else if (c?.kind === 'rate_limiter' && c.scope === 'global') return false;
  else n.replicas++;
  return true;
}
function sizeTo(nodes, links, ingress, readPct, target = 0.7) {
  for (let i = 0; i < 2000; i++) {
    const ev = evaluateSimulation(graph(nodes, links, ingress, readPct));
    const [id, rt] = hottest(ev);
    if (rt.utilization <= target || !grow(nodes, id, ingress, readPct)) break;
  }
  return graph(nodes, links, ingress, readPct);
}
const resumo = (nodes) => nodes.filter((n) => n.type !== 'client_web' && n.type !== 'client_mobile').map((n) => `${n.id}×${n.replicas}${n.config?.shardCount > 1 ? `/s${n.config.shardCount}` : ''}${n.config?.replicationFactor > 1 && n.config.kind === 'sql_db' ? `/rf${n.config.replicationFactor}` : ''}`).join(' ');

if (mode === 'missoes') {
  for (const [nome, m] of Object.entries(MISSOES)) {
    console.log(`\n## ${nome}${proposal ? ' (proposta)' : ''} — dimensionado até ρ≤0,7`);
    for (const [v, build] of Object.entries(m.variantes)) {
      const [nodes, links] = build();
      const g = sizeTo(nodes, links, m.ingress, m.read);
      console.log(`  [${resumo(nodes)}]`);
      const ev = evaluateSimulation(g);
      const [hid, h] = hottest(ev);
      const head = findHeadroom(g);
      console.log(`${v} | custo=$${ev.monthlyCostUsd} | disp=${ev.availability}% | p99=${ev.p99LatencyMs} ms | mais quente=${hid} ${Math.round(h.utilization * 100)}% | headroom=${head?.factor}×`);
    }
  }
}

const base = { app: 2, rf: 1, shards: 1, cache: false, cacheRep: 1 };
function ultimatoGraph(p, ingress) {
  const nodes = [node('c', 'client_web'), node('lb', 'load_balancer'), node('app', 'app_server', p.app), node('sql', 'sql_db', 1, sqlCfg(p.shards, p.rf))];
  const links = [['c', 'lb'], ['lb', 'app'], ['app', 'sql']];
  if (p.cache) {
    nodes.push(node('ca', 'cache_redis', p.cacheRep, cacheCfg(90)));
    links.push(['app', 'ca']);
  }
  return graph(nodes, links, ingress, 80);
}
function autosize(start, ingress, target) {
  const p = { ...start };
  for (let i = 0; i < 300; i++) {
    const ev = evaluateSimulation(ultimatoGraph(p, ingress));
    const [id, rt] = hottest(ev);
    if (rt.utilization <= target) return { p, ev };
    if (id === 'app') p.app++;
    else if (id === 'ca') p.cacheRep++;
    else if (id === 'sql') {
      const writeUtil = (0.2 * ingress) / (COMPONENT_PROFILES.sql_db.writeCapacityRps * p.shards);
      if (writeUtil > target || p.rf >= 3) p.shards++;
      else p.rf++;
    } else return { p, ev };
  }
  return { p, ev: evaluateSimulation(ultimatoGraph(p, ingress)) };
}

if (mode === 'teto') {
  console.log('r | rps | custo ρ≤0,7 (cache) | custo ρ≤0,5 (sobra) | custo ρ≤0,7 (sem cache) | teto atual | teto proposto 400+0,5×rps | razões no proposto');
  for (let r = 1; r <= 10; r++) {
    const a = autosize({ ...base, cache: true }, rps(r), 0.7).ev.monthlyCostUsd;
    const b = autosize({ ...base, cache: true }, rps(r), 0.5).ev.monthlyCostUsd;
    const c = autosize(base, rps(r), 0.7).ev.monthlyCostUsd;
    const tp = tetoProposto(r);
    console.log(`${r} | ${rps(r)} | ${a} | ${b} | ${c} | ${Math.round(tetoAtual(r))} | ${Math.round(tp)} | ${(a / tp).toFixed(2)} / ${(b / tp).toFixed(2)} / ${(c / tp).toFixed(2)}`);
  }
}

const damageAtual = (budgetPct, breachS, costRatio) =>
  Math.min(60, 5 * Math.ceil(Math.max(0, budgetPct - 100) / 25)) + Math.min(30, 5 * Math.ceil(breachS / 6)) + 5 * Math.ceil(Math.max(0, costRatio - 1) * 10);
const damageProposto = (budgetPct, breachS, costRatio) => {
  const burn = budgetPct / 100;
  const b = burn <= 1 ? 0 : Math.min(60, Math.round(15 * Math.log2(burn)));
  const l = breachS <= 6 ? 0 : Math.min(30, 5 * Math.ceil((breachS - 6) / 6));
  const c = 5 * Math.ceil(Math.max(0, costRatio - 1) * 10);
  return b + l + c;
};

if (mode === 'dano') {
  console.log('taxa de queima | budget % | dano atual (só budget) | dano proposto (15×log2, teto 60)');
  for (const burn of [1, 1.25, 1.5, 2, 3, 4, 6, 10, 14.4, 20, 50]) {
    console.log(`${burn}× | ${Math.round(burn * 100)}% | ${damageAtual(burn * 100, 0, 0)} | ${damageProposto(burn * 100, 0, 0)}`);
  }
}

function wave(g, surge, slo) {
  const segs = surge ? [[20, 1], [20, surge], [20, 1]] : [[60, 1]];
  let served = 0;
  let failed = 0;
  let breach = 0;
  for (const [dt, m] of segs) {
    const sim = g.simulation;
    const gg = normalizeGraph({ ...g, simulation: { ...sim, rps: sim.rps * m, readRps: sim.readRps * m, writeRps: sim.writeRps * m } });
    const ev = evaluateSimulation(gg);
    served += ev.ingressRps * dt;
    failed += (1 - ev.availability / 100) * ev.ingressRps * dt;
    if (ev.p99LatencyMs > 300) breach += dt;
  }
  return { budgetPct: (failed / ((1 - slo / 100) * served)) * 100, breach };
}

if (mode === 'bots') {
  const strategies = {
    idle: () => ({ ...base }),
    'greedy ρ≤0,7': (r) => autosize({ ...base, cache: true }, rps(r), 0.7).p,
    'greedy ρ≤0,55': (r) => autosize({ ...base, cache: true }, rps(r), 0.55).p,
  };
  for (const surgeFrom of [99, 3]) {
    console.log(`\n### ${surgeFrom === 99 ? 'sem maldição' : `Viralizou (×${SURTO} por 20 s) a partir da rodada 3`}${proposal ? ' — custos/teto propostos' : ''}`);
    for (const [name, strat] of Object.entries(strategies)) {
      let hpA = 100;
      let hpB = 100;
      const row = [];
      for (let r = 1; r <= 10; r++) {
        const p = strat(r);
        const g = ultimatoGraph(p, rps(r));
        const cost = evaluateSimulation(g).monthlyCostUsd;
        const w = wave(g, r >= surgeFrom ? SURTO : 0, 99.5);
        const ratio = cost / teto(r);
        const dA = damageAtual(w.budgetPct, w.breach, ratio);
        const dB = damageProposto(w.budgetPct, w.breach, ratio);
        hpA = dA === 0 ? Math.min(100, hpA + 5) : hpA - dA;
        hpB = dB === 0 ? Math.min(100, hpB + 5) : hpB - dB;
        row.push(`r${r}:${Math.round(w.budgetPct)}%/${w.breach}s/c${ratio.toFixed(2)}→${dA}|${dB}`);
        if (hpA <= 0 && hpB <= 0) break;
      }
      console.log(`${name}: ${row.join('  ')}  → Integridade final atual=${hpA} proposta=${hpB}`);
    }
  }
}

function sakasegawa(s, rho, c) {
  const b = Math.min(rho, 0.98);
  return (s * b ** (Math.sqrt(2 * (c + 1)) - 1)) / (c * (1 - b));
}
if (mode === 'fila') {
  console.log('ρ | motor hoje: App×2 (S=12 ms, c=2) p99 | opção B: c=vCPU×réplicas=4, S_cpu=1 ms, k=2, cauda base 2,5×S p99 | knee M/M/c (Millsap) c=2 / 4 / 16');
  for (const rho of [0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.95, 0.98]) {
    const a = 12 + 4.6 * sakasegawa(12, rho, 2);
    const b = 2.5 * 12 + 4.6 * 2 * sakasegawa(1, rho, 4);
    console.log(`${rho} | ${a.toFixed(0)} ms | ${b.toFixed(0)} ms`);
  }
}

if (mode === 'fichas') {
  const { MISSIONS, MISSION_FIXTURES } = await import('../../../../libs/shared/src/missions/fichas/index.ts');
  const { evaluateMission, MissionContext } = await import('../../../../libs/shared/src/missions/evaluate-mission.ts');
  const usd = (v) => `$${Math.round(v).toLocaleString('pt-BR')}`;
  const fatias = process.argv.includes('--fatias');
  console.log(`| Missão | Nível | Custo/mês | p99 | p99 leitura | Disp. | Folga | Gargalo | Metas | Estrelas |${fatias ? ' Fatias da conta (≥ 3 %) |' : ''}`);
  console.log(`|---|---|---|---|---|---|---|---|---|---|${fatias ? '---|' : ''}`);
  for (const m of MISSIONS) {
    let great = 0;
    for (const ref of m.references) {
      const g = MISSION_FIXTURES[ref.graphFixture];
      const r = evaluateMission(m, g, 'pt-BR');
      const ctx = new MissionContext(m, normalizeGraph(g));
      const ev = ctx.scenario().evaluation();
      const h = ctx.scenario().headroom();
      if (ref.level === 'great') great = ev.monthlyCostUsd;
      const steps = r.steps.filter((s) => s.done).length;
      const stars = r.bonuses.filter((b) => b.done).length;
      console.log(`| ${m.tier} | ${ref.level} | ${usd(ev.monthlyCostUsd)} | ${ev.p99LatencyMs} ms | ${ev.readLatency.p99} ms | ${ev.availability} % | ${h?.factor}× | ${h?.bottleneckLabel ?? '—'} | ${steps}/${r.steps.length} | ${stars}/3 |${fatias ? ` ${costSlices(normalizeGraph(g), ev)} |` : ''}`);
    }
    const cap = m.problem.costBudget?.monthlyUsd;
    const suggested = Math.round((great * 1.25) / 500) * 500;
    console.log(`|  | teto | ${cap ? usd(cap) : '— (sem teto)'} | | | | | 1,25 × ótimo = ${usd(suggested)} | | |`);
  }
}

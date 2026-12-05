// Uso (Node ≥ 22.18): node --no-warnings --import ./ts-loader.mjs medir-bencaos.mjs
// Mede no motor atual o efeito de algumas Bênçãos no desenho do exemplo trabalhado
// (design.md §7.1b) na onda 6. Bênçãos que mudam capacidade são emuladas no perfil do componente,
// porque evaluateSimulation ainda não aceita ChaosEffects resolvidos (T2).
import { COMPONENT_PROFILES } from '../../../../libs/shared/src/simulation/component-profiles.ts';
import { evaluateSimulation } from '../../../../libs/shared/src/simulation/evaluate-simulation.ts';
import { findHeadroom } from '../../../../libs/shared/src/simulation/headroom.ts';
import { normalizeGraph } from '../../../../libs/shared/src/schema/normalize-graph.ts';

const node = (id, type, replicas = 1, config) => ({ id, type, label: id, replicas, position: { x: 0, y: 0 }, ...(config ? { config } : {}) });
const edge = (from, to) => ({ id: `${from}-${to}`, from, to, direction: 'forward' });

function build({ rps, hit = 90, app = 5 }) {
  const nodes = [
    node('client', 'client_web'),
    node('lb', 'load_balancer'),
    node('app', 'app_server', app),
    node('cache', 'cache_redis', 1, { kind: 'cache', hitRate: hit, maxMemoryGb: 4, evictionPolicy: 'lru' }),
    node('sql', 'sql_db', 1, { kind: 'sql_db', shardCount: 2, partitioningStrategy: 'hash', keySkew: 10, accessPattern: 'read_write', topologyRole: 'primary', replicationFactor: 3, consistency: 'strong' }),
  ];
  const edges = [edge('client', 'lb'), edge('lb', 'app'), edge('app', 'cache'), edge('app', 'sql')];
  const simulation = { running: false, speed: 1, traffic: 3, readRatio: 80, rps, readRps: rps * 0.8, writeRps: rps * 0.2, growthFactor: 1, targetAvailability: 99.5 };
  return normalizeGraph({ nodes, edges, simulation });
}

function withProfile(type, patch, fn) {
  const old = { ...COMPONENT_PROFILES[type] };
  Object.assign(COMPONENT_PROFILES[type], patch(old));
  try { return fn(); } finally { Object.assign(COMPONENT_PROFILES[type], old); }
}

function line(name, g) {
  const ev = evaluateSimulation(g);
  const util = Object.entries(ev.runtime).filter(([id]) => id !== 'client').map(([id, rt]) => `${id} ${Math.round(rt.utilization * 100)}%`).join(', ');
  console.log(`${name.padEnd(34)} disp=${ev.availability} p99=${ev.p99LatencyMs} custo=${ev.monthlyCostUsd} | ${util}`);
}

const BASE = 6400;
const SURGE = BASE * 1.5;
const scaleCap = (k) => (p) => ({ readCapacityRps: p.readCapacityRps * k, writeCapacityRps: (p.writeCapacityRps ?? p.readCapacityRps) * k });

console.log('## Onda 6 (6.400 RPS), desenho do exemplo trabalhado');
line('base', build({ rps: BASE }));
line('Viralizou I (9.600)', build({ rps: SURGE }));
line('Viralizou I + Avalanche (hit 0)', build({ rps: SURGE, hit: 0 }));
line('Avalanche só (hit 0)', build({ rps: BASE, hit: 0 }));
console.log('\n## Café: computação ×1,15');
withProfile('app_server', scaleCap(1.15), () => { line('base', build({ rps: BASE })); line('Viralizou I', build({ rps: SURGE })); line('Viralizou + Avalanche', build({ rps: SURGE, hit: 0 })); });
console.log('\n## Staff de plantão: gargalo ×1,40');
withProfile('app_server', scaleCap(1.4), () => { line('Viralizou I (App ×1,4)', build({ rps: SURGE })); line('Viralizou + Avalanche (App ×1,4)', build({ rps: SURGE, hit: 0 })); });
withProfile('sql_db', scaleCap(1.4), () => { line('Viralizou + Avalanche (SQL ×1,4)', build({ rps: SURGE, hit: 0 })); });
console.log('\n## Índice certeiro: SQL serviço ×0,75 (capacidade ×1,33)');
withProfile('sql_db', (p) => ({ ...scaleCap(1 / 0.75)(p), readServiceMs: p.readServiceMs * 0.75, writeServiceMs: p.writeServiceMs * 0.75 }), () => { line('Viralizou + Avalanche', build({ rps: SURGE, hit: 0 })); });
console.log('\n## Cache quente: miss ×0,75 (hit 90 → 92,5)');
line('base', build({ rps: BASE, hit: 92.5 }));
line('Viralizou I', build({ rps: SURGE, hit: 92.5 }));
console.log('\n## Feature flag: carga ×0,87');
line('Viralizou I', build({ rps: SURGE * 0.87 }));
line('Viralizou + Avalanche', build({ rps: SURGE * 0.87, hit: 0 }));
console.log('\n## Headroom sem maldição');
for (const [n, f] of [['base', () => findHeadroom(build({ rps: BASE }))], ['Café', () => withProfile('app_server', scaleCap(1.15), () => findHeadroom(build({ rps: BASE })))], ['Staff App', () => withProfile('app_server', scaleCap(1.4), () => findHeadroom(build({ rps: BASE })))]]) {
  const h = f();
  console.log(n, h?.maxRps, h?.factor, h?.bottleneckLabel);
}

// Onda 6 inteira com os golpes do mockup (Viralizou 12–32 s, Avalanche 25–45 s), fórmula de dano da spec §5.6.
function wave(label, { k = 1, hitK = (h) => h, prof = null } = {}) {
  const segs = [[0, 12, false, false], [12, 25, true, false], [25, 32, true, true], [32, 45, false, true], [45, 60, false, false]];
  let served = 0, failed = 0, breach = 0, hottest = 0;
  const run = () => {
    for (const [t0, t1, surge, aval] of segs) {
      const rps = BASE * (surge ? 1.5 : 1) * k;
      const ev = evaluateSimulation(build({ rps, hit: aval ? 0 : hitK(90) }));
      const dt = t1 - t0;
      served += rps * dt;
      failed += (1 - ev.availability / 100) * rps * dt;
      if (ev.p99LatencyMs > 300) breach += dt;
      for (const [id, rt] of Object.entries(ev.runtime)) if (id !== 'client') hottest = Math.max(hottest, rt.utilization);
    }
  };
  prof ? withProfile(prof[0], prof[1], run) : run();
  const budgetPct = (failed / (0.005 * served)) * 100;
  const dmg = Math.min(60, 5 * Math.ceil(Math.max(0, budgetPct - 100) / 25)) + Math.min(30, 5 * Math.ceil(breach / 6));
  console.log(`${label.padEnd(28)} budget=${budgetPct.toFixed(1)}% p99>300 por ${breach}s pico=${Math.round(hottest * 100)}% dano=${dmg} ${dmg ? 'Ferida' : 'Limpa'}`);
}
console.log('\n## Onda 6 completa');
wave('sem bênção');
wave('Feature flag (×0,87)', { k: 0.87 });
wave('Café (App ×1,15)', { prof: ['app_server', scaleCap(1.15)] });
wave('Staff no SQL (×1,4)', { prof: ['sql_db', scaleCap(1.4)] });
wave('Staff no App (×1,4)', { prof: ['app_server', scaleCap(1.4)] });
wave('Índice certeiro', { prof: ['sql_db', (p) => ({ ...scaleCap(1 / 0.75)(p), readServiceMs: p.readServiceMs * 0.75, writeServiceMs: p.writeServiceMs * 0.75 })] });
wave('Cache quente (92,5)', { hitK: () => 92.5 });

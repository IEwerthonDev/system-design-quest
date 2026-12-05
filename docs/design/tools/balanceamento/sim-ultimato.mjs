// Uso (Node ≥ 22.18): node --no-warnings --import ./ts-loader.mjs sim-ultimato.mjs [tabela|surto|fixo] [--proposta]
import { COMPONENT_PROFILES } from '../../../../libs/shared/src/simulation/component-profiles.ts';
import { evaluateSimulation } from '../../../../libs/shared/src/simulation/evaluate-simulation.ts';
import { findHeadroom } from '../../../../libs/shared/src/simulation/headroom.ts';
import { normalizeGraph } from '../../../../libs/shared/src/schema/normalize-graph.ts';

const mode = process.argv[2] ?? 'tabela';
const proposal = process.argv.includes('--proposta');

if (proposal) {
  Object.assign(COMPONENT_PROFILES.load_balancer, { costPerMillionRequestsUsd: 0.05, monthlyCostUsd: 20 });
  Object.assign(COMPONENT_PROFILES.dns, { costPerMillionRequestsUsd: 0, monthlyCostUsd: 1 });
  COMPONENT_PROFILES.cdn.costPerMillionRequestsUsd = 0.1;
  COMPONENT_PROFILES.serverless.costPerMillionRequestsUsd = 0.4;
}

const rps = (r) => Math.round((1000 * 1.45 ** (r - 1)) / 50) * 50;
const cap = (r) => (proposal ? 400 + 0.5 * rps(r) : 600 + 0.9 * rps(r));
const TARGET_UTILIZATION = 0.7;
const SQL_WRITE_RPS = COMPONENT_PROFILES.sql_db.writeCapacityRps;

const node = (id, type, replicas = 1, config) => ({ id, type, label: id, replicas, position: { x: 0, y: 0 }, ...(config ? { config } : {}) });
const edge = (from, to) => ({ id: `${from}-${to}`, from, to, direction: 'forward' });

function build(p, ingress) {
  const nodes = [node('client', 'client_web')];
  const edges = [];
  let head = 'client';
  const chain = (id, type, replicas, config) => {
    nodes.push(node(id, type, replicas, config));
    edges.push(edge(head, id));
    head = id;
  };
  if (p.dns) chain('dns', 'dns', 1);
  if (p.cdn) chain('cdn', 'cdn', 1, { kind: 'cdn', hitRate: p.cdnHit, ttlSeconds: 3600, edgeRegions: 8 });
  chain('lb', 'load_balancer', p.lb);
  chain('app', 'app_server', p.app);
  nodes.push(node('sql', 'sql_db', 1, { kind: 'sql_db', shardCount: p.shards, partitioningStrategy: 'hash', keySkew: 0, accessPattern: 'read_write', topologyRole: 'primary', replicationFactor: p.rf, consistency: 'strong' }));
  edges.push(edge('app', 'sql'));
  if (p.cache) {
    nodes.push(node('cache', 'cache_redis', p.cacheRep, { kind: 'cache', hitRate: p.cacheHit, maxMemoryGb: 4, evictionPolicy: 'lru' }));
    edges.push(edge('app', 'cache'));
  }
  const simulation = { running: false, speed: 1, traffic: 3, readRatio: 80, rps: ingress, readRps: ingress * 0.8, writeRps: ingress * 0.2, growthFactor: 1, targetAvailability: 99.5 };
  return normalizeGraph({ nodes, edges, simulation });
}

function autosize(base, ingress) {
  const p = { ...base };
  for (let i = 0; i < 300; i++) {
    const ev = evaluateSimulation(build(p, ingress));
    let worst = null;
    let worstUtil = 0;
    for (const [id, rt] of Object.entries(ev.runtime)) {
      if (id !== 'client' && rt.utilization > worstUtil) {
        worstUtil = rt.utilization;
        worst = id;
      }
    }
    if (worstUtil <= TARGET_UTILIZATION) return { p, ev };
    if (worst === 'app') p.app++;
    else if (worst === 'lb') p.lb++;
    else if (worst === 'cache') p.cacheRep++;
    else if (worst === 'sql') {
      const writeUtil = (0.2 * ingress) / (SQL_WRITE_RPS * p.shards);
      if (writeUtil > TARGET_UTILIZATION || p.rf >= 3) p.shards++;
      else p.rf++;
    } else return { p, ev, stuck: worst };
  }
  return { p, ev: evaluateSimulation(build(p, ingress)) };
}

const base = { app: 2, rf: 1, shards: 1, cache: false, cacheRep: 1, cdn: false, lb: 1, dns: false, cdnHit: 99, cacheHit: 90 };
const templates = {
  inicial: base,
  cache: { ...base, cache: true },
  cache_dns: { ...base, cache: true, dns: true },
  cdn99_cache: { ...base, cache: true, cdn: true },
  cdn60_cache: { ...base, cache: true, cdn: true, cdnHit: 60 },
};

if (mode === 'fixo') {
  for (let r = 1; r <= 10; r++) {
    const g = build(base, rps(r));
    const ev = evaluateSimulation(g);
    const h = findHeadroom(g);
    console.log([r, rps(r), `custo=${ev.monthlyCostUsd}`, `teto=${Math.round(cap(r))}`, `disp=${ev.availability}`, `p99=${ev.p99LatencyMs}`, `headroom=${h?.maxRps}`, h?.bottleneckLabel].join(' | '));
  }
}

if (mode === 'tabela') {
  for (const [name, t] of Object.entries(templates)) {
    console.log(`\n## ${name}${proposal ? ' (proposta)' : ''}`);
    for (let r = 1; r <= 10; r++) {
      const { p, ev, stuck } = autosize(t, rps(r));
      const budgetPct = ((100 - ev.availability) / 0.5) * 100;
      console.log([r, rps(r), `app=${p.app} lb=${p.lb} rf=${p.rf} shards=${p.shards}`, `custo=${ev.monthlyCostUsd}`, `teto=${Math.round(cap(r))}`, `custo/teto=${(ev.monthlyCostUsd / cap(r)).toFixed(2)}`, `disp=${ev.availability}`, `p99=${ev.p99LatencyMs}`, `budget=${budgetPct.toFixed(0)}%`, stuck ?? ''].join(' | '));
    }
  }
}

if (mode === 'surto') {
  for (let r = 3; r <= 10; r++) {
    const { p, ev } = autosize(templates.cache, rps(r));
    const h = findHeadroom(build(p, rps(r)));
    const x145 = evaluateSimulation(build(p, rps(r) * 1.45));
    const x2 = evaluateSimulation(build(p, rps(r) * 2));
    console.log([r, rps(r), `custo=${ev.monthlyCostUsd}`, `headroom=${h?.factor}`, `x1,45 disp=${x145.availability} p99=${x145.p99LatencyMs}`, `x2 disp=${x2.availability} p99=${x2.p99LatencyMs}`].join(' | '));
  }
}

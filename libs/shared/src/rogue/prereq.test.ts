import { describe, expect, it } from 'vitest';
import { buildPrereqContext, describePrereq, matches, nodesMatching, type Pred } from './prereq';
import { CACHED, drawing, START } from './test-graphs';

const ctx = (g = START, opts = {}) => buildPrereqContext(g, opts);

describe('matches', () => {
  it('has: type, category, role, minimum count, replicas and config', () => {
    expect(matches({ has: { type: 'sql_db' } }, ctx())).toBe(true);
    expect(matches({ has: { type: 'cache_redis' } }, ctx())).toBe(false);
    expect(matches({ has: { category: 'compute' } }, ctx())).toBe(true);
    expect(matches({ has: { role: 'store' } }, ctx())).toBe(true);
    expect(matches({ has: { type: 'app_server', replicasMin: 2 } }, ctx())).toBe(true);
    expect(matches({ has: { type: 'app_server', replicasMin: 3 } }, ctx())).toBe(false);
    expect(matches({ has: { type: ['app_server', 'sql_db'] }, min: 2 }, ctx())).toBe(true);
    expect(matches({ has: { type: 'sql_db', config: { kind: 'sql_db', replicationFactorMin: 2 } } }, ctx())).toBe(false);
    const replicated = drawing([['client', 'client_web'], ['app', 'app_server'], ['sql', 'sql_db', 1, { kind: 'sql_db', replicationFactor: 2, shardCount: 2 }]], ['client>app', 'app>sql']);
    expect(matches({ has: { type: 'sql_db', config: { kind: 'sql_db', replicationFactorMin: 2 } } }, ctx(replicated))).toBe(true);
    expect(matches({ has: { type: 'sql_db', config: { kind: 'shards', min: 2 } } }, ctx(replicated))).toBe(true);
    expect(matches({ has: { type: 'load_balancer', config: { kind: 'lb', healthCheck: true } } }, ctx())).toBe(true);
  });

  it('onPath follows the engine routing: a cache with no incoming read traffic is off the read path', () => {
    expect(matches({ onPath: { type: 'cache_redis' }, path: 'read' }, ctx(CACHED))).toBe(true);
    const loose = drawing([['client', 'client_web'], ['app', 'app_server'], ['cache', 'cache_redis'], ['sql', 'sql_db']], ['client>app', 'app>sql']);
    expect(matches({ has: { type: 'cache_redis' } }, ctx(loose))).toBe(true);
    expect(matches({ onPath: { type: 'cache_redis' }, path: 'read' }, ctx(loose))).toBe(false);
    expect(matches({ onPath: { type: 'sql_db' }, path: 'write' }, ctx(START))).toBe(true);
  });

  it('downstreamOf finds a worker after a queue, not one on its own', () => {
    const queued = drawing([['client', 'client_web'], ['app', 'app_server'], ['mq', 'message_queue'], ['w', 'worker'], ['sql', 'sql_db']], ['client>app', 'app>mq', 'mq>w', 'w>sql']);
    const pred: Pred = { downstreamOf: { type: ['message_queue', 'kafka', 'pub_sub'] }, target: { type: 'worker' } };
    expect(matches(pred, ctx(queued))).toBe(true);
    const alone = drawing([['client', 'client_web'], ['app', 'app_server'], ['w', 'worker']], ['client>app']);
    expect(matches(pred, ctx(alone))).toBe(false);
  });

  it('workload, round, purse, unlocked, all/any/not and always', () => {
    const c = ctx(START, { round: 4, purseUse: 0.72, unlocked: ['a', 'b', 'c'] as never[] });
    expect(matches({ workload: { writeShareMin: 0.1 } }, c)).toBe(true);
    expect(matches({ workload: { writeShareMin: 0.3 } }, c)).toBe(false);
    expect(matches({ round: { min: 4 } }, c)).toBe(true);
    expect(matches({ round: { min: 5 } }, c)).toBe(false);
    expect(matches({ purseUseMin: 0.7 }, c)).toBe(true);
    expect(matches({ unlockedMin: 4 }, c)).toBe(false);
    expect(matches({ all: [{ always: true }, { has: { type: 'sql_db' } }] }, c)).toBe(true);
    expect(matches({ any: [{ has: { type: 'cdn' } }, { has: { type: 'kafka' } }] }, c)).toBe(false);
    expect(matches({ not: { has: { type: 'cdn' } } }, c)).toBe(true);
  });

  it('incoming selects non-client nodes fed by a connection', () => {
    expect(matches({ incoming: { role: 'store' } }, ctx())).toBe(true);
    expect(matches({ incoming: { role: 'source' } }, ctx())).toBe(false);
  });

  it('lists target candidates in id order', () => {
    const two = drawing([['client', 'client_web'], ['b', 'app_server'], ['a', 'app_server']], ['client>b', 'client>a']);
    expect(nodesMatching({ type: 'app_server' }, ctx(two)).map((n) => n.id)).toEqual(['a', 'b']);
  });
});

describe('describePrereq', () => {
  it('writes the predicate in Portuguese and English', () => {
    const pred: Pred = { all: [{ has: { type: 'sql_db', config: { kind: 'sql_db', replicationFactorMin: 2 } } }, { not: { has: { type: 'cache_redis' } } }] };
    expect(describePrereq(pred, 'pt')).toBe('SQL Database com réplicas (fator ≥ 2) no desenho e sem Cache');
    expect(describePrereq(pred, 'en')).toBe('SQL Database with replicas (factor ≥ 2) in the design and no Cache');
    expect(describePrereq({ onPath: { type: 'cache_redis' }, path: 'read' }, 'pt')).toBe('Cache no caminho de leitura');
  });
});

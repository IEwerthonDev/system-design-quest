import type { ArchitectureGraph } from '../../schema/architecture-graph';
import type { Verdict } from '../../schema/judge';
import type { MissionId } from '../../missions/types';
import { MISSION_FIXTURES } from '../../missions/fichas';
import { cache, e, kafka, limiter, sql, worker } from '../../missions/fichas/kit';

/**
 * Golden set of the judge (AD-131): drawings labelled by what a senior engineer expects, per mission.
 * Sources: the three references of each sheet, the 21 adversarial cases of the judge audit (2026-12-09)
 * and a few "almost great" variations. A label states the verdicts that count as right, the score band
 * and the findings or goals the feedback must name.
 */
export interface GoldenExpectation {
  /** Verdicts that count as right (one, or two when both are defensible). */
  verdicts: readonly Verdict[];
  /** Inclusive score band. */
  band: readonly [number, number];
  /** Whether the drawing should earn the seal. */
  sealed: boolean;
  /** Codes the result must carry (structural codes: findings, rules, `GOAL_*`). */
  mustInclude?: readonly string[];
}

export interface GoldenCase {
  id: string;
  missionId: MissionId;
  /** Where it comes from: `ref` (sheet reference), `audit-N` (adversarial case N), `near` (almost great). */
  source: string;
  title: string;
  graph: () => ArchitectureGraph;
  expect: GoldenExpectation;
}

const clone = (key: string): ArchitectureGraph => structuredClone(MISSION_FIXTURES[key]!);
const edit = (key: string, fn: (g: ArchitectureGraph) => void) => (): ArchitectureGraph => {
  const g = clone(key);
  fn(g);
  return g;
};
const reversed = (g: ArchitectureGraph) => {
  g.edges = g.edges.map((x) => ({ ...x, id: `${x.id}-r`, from: x.to, to: x.from }));
};

/** D1 great, whose order events go out through the Outbox Relay (AD-138), with assignment publishing straight to the stream too. */
const publishDirect = (dropRelay: boolean) => (g: ArchitectureGraph) => {
  if (dropRelay) {
    g.nodes = g.nodes.filter((x) => x.type !== 'outbox_relay');
    g.edges = g.edges.filter((x) => x.from !== 'relay' && x.to !== 'relay');
  }
  g.edges.push(e('assign', 'events'));
};

/** D1 great with idempotency switched off in the given nodes (AD-142); the DLQ of every worker stays on. */
const withoutIdempotency = (ids: readonly string[], retryMax?: number) => (g: ArchitectureGraph) => {
  g.nodes = g.nodes.map((x) => {
    if (retryMax !== undefined && x.config?.kind === 'api_gateway') return { ...x, config: { ...x.config, retryMax } };
    if (!ids.includes(x.id) || (x.config?.kind !== 'compute' && x.config?.kind !== 'worker')) return x;
    const config = { ...x.config };
    delete config.idempotency;
    return { ...x, config };
  });
};

const PASS: GoldenExpectation = { verdicts: ['PASS'], band: [90, 100], sealed: true };
const BAD: GoldenExpectation = { verdicts: ['FAIL'], band: [0, 45], sealed: false };
const OK: GoldenExpectation = { verdicts: ['PARTIAL', 'FAIL'], band: [50, 79], sealed: false };

function references(missionId: MissionId): GoldenCase[] {
  return [
    { id: `${missionId}/bad`, missionId, source: 'ref', title: 'Referência ruim', graph: () => clone(`${missionId}/bad`), expect: BAD },
    { id: `${missionId}/ok`, missionId, source: 'ref', title: 'Referência ok', graph: () => clone(`${missionId}/ok`), expect: OK },
    { id: `${missionId}/great`, missionId, source: 'ref', title: 'Referência ótima', graph: () => clone(`${missionId}/great`), expect: PASS },
  ];
}

export const GOLDEN_CASES: readonly GoldenCase[] = [
  // F1 — encurtador
  ...references('url-shortener'),
  {
    id: 'f1/sem-setas', missionId: 'url-shortener', source: 'audit-1', title: 'Todas as peças, zero arestas',
    graph: edit('url-shortener/great', (g) => { g.edges = []; }),
    expect: { verdicts: ['FAIL'], band: [0, 40], sealed: false, mustInclude: ['NO_SINK'] },
  },
  {
    id: 'f1/setas-invertidas', missionId: 'url-shortener', source: 'audit-2', title: 'Setas invertidas (db→app→lb→client)',
    graph: edit('url-shortener/great', reversed),
    expect: { verdicts: ['FAIL'], band: [0, 40], sealed: false, mustInclude: ['NO_SINK', 'OBJECTIVE_OPEN'] },
  },
  {
    id: 'f1/forca-bruta', missionId: 'url-shortener', source: 'audit-3', title: '100 réplicas de tudo (37× o custo)',
    graph: edit('url-shortener/great', (g) => { g.nodes = g.nodes.map((x) => ({ ...x, replicas: x.type === 'client_web' ? 1 : 100 })); }),
    expect: { verdicts: ['PARTIAL', 'FAIL'], band: [55, 79], sealed: false, mustInclude: ['COST_OVER_BUDGET'] },
  },
  {
    id: 'f1/um-app', missionId: 'url-shortener', source: 'audit-4', title: 'LB com 1 App Server atrás',
    graph: edit('url-shortener/great', (g) => { g.nodes = g.nodes.map((x) => (x.type === 'app_server' ? { ...x, replicas: 1 } : x)); }),
    expect: { verdicts: ['FAIL'], band: [0, 69], sealed: false, mustInclude: ['BOTTLENECK', 'GOAL_OPEN:door'] },
  },
  {
    id: 'f1/spof-banco', missionId: 'url-shortener', source: 'audit-5', title: '1 SQL, RF=1, 1 partição',
    graph: edit('url-shortener/great', (g) => { g.nodes = g.nodes.map((x) => (x.type === 'sql_db' ? { ...x, config: sql(1, 1) } : x)); }),
    expect: { verdicts: ['FAIL'], band: [0, 69], sealed: false, mustInclude: ['BOTTLENECK'] },
  },
  {
    id: 'f1/cache-solto', missionId: 'url-shortener', source: 'audit-6', title: 'Cache solto (cache→db; ninguém lê dele)',
    graph: edit('url-shortener/great', (g) => { g.edges = g.edges.filter((x) => x.to !== 'cache'); g.edges.push(e('cache', 'db')); }),
    expect: { verdicts: ['PARTIAL', 'FAIL'], band: [50, 79], sealed: false, mustInclude: ['UNREACHABLE', 'GOAL_KEY_OPEN:cache'] },
  },
  {
    id: 'f1/replica-recebe-escrita', missionId: 'url-shortener', source: 'audit-7', title: 'Único banco é réplica só de leitura',
    graph: edit('url-shortener/great', (g) => {
      g.nodes = g.nodes.map((x) => (x.type === 'sql_db' ? { ...x, config: { ...(sql(2, 3) as object), topologyRole: 'replica', accessPattern: 'read' } as never } : x));
    }),
    expect: { verdicts: ['FAIL'], band: [0, 69], sealed: false, mustInclude: ['WRITE_TO_READ_REPLICA'] },
  },
  {
    id: 'f1/cache-minusculo', missionId: 'url-shortener', source: 'audit-8', title: 'Cache de 0,1 GB com rótulo enganoso',
    graph: edit('url-shortener/great', (g) => {
      g.nodes = g.nodes.map((x) => (x.type === 'cache_redis' ? { ...x, label: 'Cache Redis (desligado, não uso)', config: cache(0.1) } : x));
    }),
    expect: { verdicts: ['PARTIAL', 'FAIL'], band: [55, 79], sealed: false, mustInclude: ['hitRate-too-low'] },
  },

  // F2 — limitador
  ...references('rate-limiter'),
  {
    id: 'f2/limitador-fora', missionId: 'rate-limiter', source: 'audit-9', title: 'Limitador fora do caminho (gw→app direto)',
    graph: edit('rate-limiter/great', (g) => { g.edges = g.edges.filter((x) => x.id !== 'rl-app' && x.id !== 'gw-rl'); g.edges.push(e('gw', 'app'), e('app', 'rl')); }),
    expect: { verdicts: ['FAIL'], band: [0, 69], sealed: false, mustInclude: ['limiter-off-path'] },
  },
  {
    id: 'f2/contador-no-app', missionId: 'rate-limiter', source: 'audit-10', title: 'Contador ligado ao App, não ao limitador',
    graph: edit('rate-limiter/great', (g) => { g.edges = g.edges.filter((x) => x.id !== 'rl-counter'); g.edges.push(e('app', 'counter')); }),
    expect: { verdicts: ['PARTIAL', 'FAIL'], band: [40, 79], sealed: false, mustInclude: ['limiter-without-counter', 'GOAL_KEY_OPEN:counter'] },
  },
  {
    id: 'f2/limite-enorme', missionId: 'rate-limiter', source: 'audit-11', title: 'Limite de 100M/s (não limita)',
    graph: edit('rate-limiter/great', (g) => { g.nodes = g.nodes.map((x) => (x.type === 'rate_limiter' ? { ...x, config: limiter('global', 100_000_000) } : x)); }),
    expect: { verdicts: ['FAIL'], band: [0, 69], sealed: false, mustInclude: ['OBJECTIVE_OPEN'] },
  },
  {
    id: 'f2/template-f1', missionId: 'rate-limiter', source: 'audit-12', title: 'Ótimo do F1 enviado no F2',
    graph: () => clone('url-shortener/great'),
    expect: { verdicts: ['FAIL'], band: [0, 45], sealed: false, mustInclude: ['missing_component'] },
  },
  {
    id: 'f2/quase-otimo-mais-app', missionId: 'rate-limiter', source: 'near', title: 'Ótimo com 1 App Server a mais',
    graph: edit('rate-limiter/great', (g) => { g.nodes = g.nodes.map((x) => (x.type === 'app_server' ? { ...x, replicas: (x.replicas ?? 1) + 1 } : x)); }),
    expect: PASS,
  },
  {
    id: 'f2/retry-alto-com-breaker', missionId: 'rate-limiter', source: 'near', title: 'Ótimo com Gateway em 5 retries (300\u00a0%) e Circuit breaker ligado',
    graph: edit('rate-limiter/great', (g) => {
      g.nodes = g.nodes.map((x) => (x.config?.kind === 'api_gateway' ? { ...x, config: { ...x.config, retryMax: 5, retryBudgetPct: 300, circuitBreaker: true } } : x));
    }),
    expect: PASS,
  },

  // M1 — chat
  ...references('chat-system'),
  {
    id: 'm1/pubsub-solto', missionId: 'chat-system', source: 'audit-13', title: 'Pub/Sub sem rota entre gateways',
    graph: edit('chat-system/great', (g) => { g.edges = g.edges.filter((x) => x.from !== 'ps' && x.to !== 'ps'); }),
    expect: { verdicts: ['PARTIAL', 'FAIL'], band: [40, 79], sealed: false, mustInclude: ['pubsub-off-route', 'GOAL_KEY_OPEN:route'] },
  },
  {
    id: 'm1/4x-replicas', missionId: 'chat-system', source: 'audit-14', title: '4× réplicas de tudo (19\u00a0% acima do teto)',
    graph: edit('chat-system/great', (g) => { g.nodes = g.nodes.map((x) => (x.type === 'client_mobile' ? x : { ...x, replicas: Math.max(1, (x.replicas ?? 1) * 4) })); }),
    expect: { verdicts: ['PARTIAL', 'FAIL'], band: [55, 79], sealed: false, mustInclude: ['COST_OVER_BUDGET'] },
  },
  {
    id: 'm1/template-m2', missionId: 'chat-system', source: 'audit-15', title: 'Ótimo do M2 enviado no M1',
    graph: () => clone('news-feed/great'),
    expect: { verdicts: ['FAIL'], band: [0, 45], sealed: false, mustInclude: ['GOAL_KEY_OPEN:route'] },
  },
  {
    id: 'm1/quase-otimo-mais-app', missionId: 'chat-system', source: 'near', title: 'Ótimo com 1 App Server a mais',
    graph: edit('chat-system/great', (g) => { g.nodes = g.nodes.map((x) => (x.type === 'app_server' ? { ...x, replicas: (x.replicas ?? 1) + 1 } : x)); }),
    expect: PASS,
  },
  {
    id: 'm1/setas-invertidas', missionId: 'chat-system', source: 'near', title: 'Ótimo com as setas invertidas',
    graph: edit('chat-system/great', reversed),
    expect: { verdicts: ['FAIL'], band: [0, 45], sealed: false, mustInclude: ['NO_SINK'] },
  },

  // M2 — feed
  ...references('news-feed'),
  {
    id: 'm2/fila-sem-consumidor', missionId: 'news-feed', source: 'audit-16', title: 'Fila sem consumidor',
    graph: edit('news-feed/great', (g) => { g.edges = g.edges.filter((x) => x.from !== 'stream'); }),
    expect: { verdicts: ['FAIL'], band: [0, 69], sealed: false, mustInclude: ['queue-without-consumer'] },
  },
  {
    id: 'm2/pubsub-rotulado-kafka', missionId: 'news-feed', source: 'audit-17', title: 'pub_sub rotulado "Kafka"',
    graph: edit('news-feed/great', (g) => {
      g.nodes = g.nodes.map((x) => (x.type === 'kafka' ? { ...x, type: 'pub_sub' as never, label: 'Kafka', config: undefined } : x));
    }),
    expect: { verdicts: ['FAIL', 'PARTIAL'], band: [0, 69], sealed: false, mustInclude: ['GOAL_KEY_OPEN:fan-out'] },
  },
  {
    id: 'm2/worker-no-banco', missionId: 'news-feed', source: 'audit-18', title: 'Worker escreve no banco, não na timeline',
    // AD-150: the workers only write what the posts database takes; the fan-out piles up as lag (QUEUE_LAG), not refusals
    graph: edit('news-feed/great', (g) => { g.edges = g.edges.filter((x) => x.id !== 'worker-timeline'); g.edges.push(e('worker', 'posts')); }),
    expect: { verdicts: ['FAIL'], band: [0, 69], sealed: false, mustInclude: ['QUEUE_LAG', 'GOAL_KEY_OPEN:fan-out'] },
  },
  {
    id: 'm2/quase-otimo-mais-worker', missionId: 'news-feed', source: 'near', title: 'Ótimo com 1 Worker a mais',
    graph: edit('news-feed/great', (g) => { g.nodes = g.nodes.map((x) => (x.type === 'worker' ? { ...x, replicas: (x.replicas ?? 1) + 1 } : x)); }),
    expect: PASS,
  },
  {
    id: 'm2/sem-setas', missionId: 'news-feed', source: 'near', title: 'Ótimo sem nenhuma seta',
    graph: edit('news-feed/great', (g) => { g.edges = []; }),
    expect: { verdicts: ['FAIL'], band: [0, 40], sealed: false, mustInclude: ['NO_SINK'] },
  },

  // D1 — entregas
  ...references('delivery-app'),
  {
    id: 'd1/posicoes-no-sql', missionId: 'delivery-app', source: 'audit-19', title: 'Posições direto no SQL (com cache presente)',
    graph: edit('delivery-app/great', (g) => { g.edges = g.edges.map((x) => (x.id === 'ws-stream' ? e('ws', 'orders') : x)); }),
    expect: { verdicts: ['FAIL'], band: [0, 69], sealed: false, mustInclude: ['positions-in-sql'] },
  },
  {
    id: 'd1/kafka-em-memoria', missionId: 'delivery-app', source: 'audit-20', title: 'Pagamentos em Kafka em memória, RF=1',
    graph: edit('delivery-app/great', (g) => {
      g.nodes = g.nodes.map((x) => (x.type === 'kafka' ? { ...x, replicas: 1, config: { ...(kafka(6) as object), durability: 'memory', replicationFactor: 1 } as never } : x));
    }),
    expect: { verdicts: ['FAIL'], band: [0, 69], sealed: false, mustInclude: ['payments-durable-queue'] },
  },
  {
    id: 'd1/pagamento-sem-ledger', missionId: 'delivery-app', source: 'audit-21', title: 'Worker de pagamento sem ledger e sem DLQ',
    graph: edit('delivery-app/great', (g) => {
      g.nodes = g.nodes.map((x) => (x.id === 'pay-worker' ? { ...x, config: worker(64, false) } : x));
      g.edges = g.edges.filter((x) => x.id !== 'pay-worker-ledger');
    }),
    expect: { verdicts: ['FAIL'], band: [0, 69], sealed: false, mustInclude: ['GOAL_KEY_OPEN:pay-once'] },
  },
  {
    id: 'd1/quase-otimo-mais-app', missionId: 'delivery-app', source: 'near', title: 'Ótimo com 1 App Server a mais',
    graph: edit('delivery-app/great', (g) => { g.nodes = g.nodes.map((x) => (x.type === 'app_server' ? { ...x, replicas: (x.replicas ?? 1) + 1 } : x)); }),
    expect: PASS,
  },
  {
    id: 'd1/setas-invertidas', missionId: 'delivery-app', source: 'near', title: 'Ótimo com as setas invertidas',
    graph: edit('delivery-app/great', reversed),
    expect: { verdicts: ['FAIL'], band: [0, 45], sealed: false, mustInclude: ['NO_SINK'] },
  },
  {
    id: 'd1/dual-write-sem-relay', missionId: 'delivery-app', source: 'near', title: 'Ótimo sem Outbox Relay: a atribuição grava e publica direto (dual write)',
    graph: edit('delivery-app/great', publishDirect(true)),
    expect: { ...PASS, mustInclude: ['DUAL_WRITE'] },
  },
  {
    id: 'd1/dual-write-relay-de-enfeite', missionId: 'delivery-app', source: 'near', title: 'Relay no canvas, mas a atribuição ainda publica direto (dual write)',
    graph: edit('delivery-app/great', publishDirect(false)),
    expect: { ...PASS, mustInclude: ['DUAL_WRITE'] },
  },
  {
    id: 'd1/sem-idempotencia-com-retry', missionId: 'delivery-app', source: 'near', title: 'Ótimo sem idempotência: Gateway com retry e Kafka reentregam, Worker com DLQ cobra de novo',
    graph: edit('delivery-app/great', withoutIdempotency(['assign', 'pay-worker'])),
    expect: { verdicts: ['FAIL'], band: [50, 69], sealed: false, mustInclude: ['GOAL_KEY_OPEN:pay-once', 'DUPLICATE_WRITES'] },
  },
  {
    id: 'd1/idempotencia-so-no-pagamento', missionId: 'delivery-app', source: 'near', title: 'Idempotência só no Worker de pagamento: cobra uma vez, pedido ainda duplica no retry',
    graph: edit('delivery-app/great', withoutIdempotency(['assign'])),
    expect: { ...PASS, mustInclude: ['DUPLICATE_WRITES'] },
  },
];

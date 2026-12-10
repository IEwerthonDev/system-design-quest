import type { ArchitectureGraph } from '../../schema/architecture-graph';
import type { ProblemDefinition } from '../../schema/problem';
import type { Mission, MissionWorkload, Predicate } from '../types';
import { budgetLoad, cache, design, e, gateway, hints, idempotentService, kafka, mq, n, retryStormGuarded, sql, t, worker, ws } from './kit';

const CLIENT = ['client_web', 'client_mobile'] as const;
const QUEUE = ['message_queue', 'kafka'] as const;
const ORDER_DOORS = ['api_gateway', 'load_balancer', 'app_server'] as const;

/**
 * Lunch peak = traffic_surge ×2. The mission load is already the lunch hour (~300 orders/s); the extra
 * ×2 is "Friday lunch", the 2–3× peak-over-average of BALANCEAMENTO §8, instead of the ×4 first drafted.
 */
export const D1_LUNCH = { event: 'traffic_surge', magnitude: 2 } as const;
export const D1_TARGETS = { p99: 300, capUsd: 20_000, lagSec: 10, availability: 99.9 } as const;

const WORKLOAD: MissionWorkload = {
  totalRps: 28_000,
  readRatio: (3 / 28) * 40,
  connections: 100_000,
  flows: [
    { id: 'position', share: 25 / 28, readRatio: 0, entry: 'websocket_gateway' },
    { id: 'order', share: 3 / 28, readRatio: 40, entry: ORDER_DOORS },
  ],
};

const lunch: Predicate = {
  kind: 'all',
  of: [
    {
      kind: 'underDisaster',
      event: D1_LUNCH.event,
      magnitude: D1_LUNCH.magnitude,
      then: {
        kind: 'all',
        of: [
          { kind: 'metric', metric: 'availability', cmp: 'gte', value: D1_TARGETS.availability },
          { kind: 'metric', metric: 'queueLagSec', on: QUEUE, cmp: 'lte', value: D1_TARGETS.lagSec },
        ],
      },
    },
    { kind: 'metric', metric: 'capacityFactor', cmp: 'gte', value: 1 },
  ],
};

export const D1_FIXTURES: Record<'bad' | 'ok' | 'great', ArchitectureGraph> = {
  bad: design(
    [
      n('client', 'client_mobile', 1, undefined, 'Mobile'),
      n('lb', 'load_balancer', 1, undefined, 'Load Balancer'),
      n('app', 'app_server', 15, undefined, 'App Server'),
      n('db', 'sql_db', 1, sql(25, 2), 'SQL'),
    ],
    [e('client', 'lb'), e('lb', 'app'), e('app', 'db')],
  ),
  ok: design(
    [
      n('client', 'client_mobile', 1, undefined, 'Mobile'),
      n('ws', 'websocket_gateway', 8, ws(), 'WebSocket Gateway'),
      n('positions', 'cache_redis', 2, cache(16), 'Posições'),
      n('lb', 'load_balancer', 2, undefined, 'Load Balancer'),
      n('app', 'app_server', 6, undefined, 'App Server'),
      n('db', 'sql_db', 1, sql(6, 3), 'Pedidos e pagamentos'),
      n('events', 'message_queue', 1, mq(), 'Eventos'),
      n('worker', 'worker', 4, worker(64, false), 'Worker'),
      n('push', 'notification', 6, undefined, 'Notificação'),
    ],
    [
      e('client', 'ws'),
      e('ws', 'positions'),
      e('client', 'lb'),
      e('lb', 'app'),
      e('app', 'db'),
      e('app', 'events'),
      e('events', 'worker'),
      e('worker', 'push'),
    ],
  ),
  great: design(
    [
      n('client', 'client_mobile', 1, undefined, 'Mobile'),
      n('ws', 'websocket_gateway', 8, ws(), 'WebSocket Gateway'),
      n('stream', 'kafka', 2, kafka(24), 'Posições'),
      n('pos-worker', 'worker', 24, worker(128, true), 'Worker de posição'),
      n('geo', 'cache_redis', 2, cache(16, { geoIndex: true }), 'Índice geográfico'),
      n('gw', 'api_gateway', 2, gateway(2), 'API Gateway'),
      n('app', 'app_server', 6, undefined, 'App Server'),
      n('assign', 'microservice', 4, idempotentService(), 'Atribuição'),
      n('orders', 'sql_db', 1, sql(6, 3), 'Pedidos'),
      n('relay', 'outbox_relay', 2, undefined, 'Outbox Relay'),
      n('events', 'kafka', 2, kafka(6), 'Eventos do pedido'),
      n('notify-worker', 'worker', 4, worker(64, true), 'Worker de aviso'),
      n('push', 'notification', 6, undefined, 'Notificação'),
      n('pay-worker', 'worker', 4, worker(64, true, true), 'Worker de pagamento'),
      n('ledger', 'sql_db', 1, sql(6, 3), 'Livro de pagamentos'),
    ],
    [
      e('client', 'ws'),
      e('ws', 'stream'),
      e('stream', 'pos-worker'),
      e('pos-worker', 'geo'),
      e('client', 'gw'),
      e('gw', 'app'),
      e('app', 'assign'),
      e('assign', 'geo'),
      e('assign', 'orders'),
      e('orders', 'relay'),
      e('relay', 'events'),
      e('events', 'notify-worker'),
      e('notify-worker', 'push'),
      e('events', 'pay-worker'),
      e('pay-worker', 'ledger'),
    ],
  ),
};

export const D1_PROBLEM: ProblemDefinition = {
  id: 'delivery-app',
  company: 'Caravanas do Reino',
  title: 'App de entregas',
  difficulty: 'hard',
  description:
    'As Caravanas do Reino entregam comida pela capital. O cliente pede, a cozinha aceita, a caravana livre mais próxima é chamada, todos acompanham no mapa e o pagamento fecha no fim. No almoço tudo acontece junto: ninguém paga duas vezes e nenhum pedido vai para duas caravanas.',
  metrics: { rps: 28_000, writeRps: 26_800, readRps: 1_200 },
  constraints: [
    '100 mil caravaneiros online no pico, posição a cada 4 s (~25.000 posições/s)',
    '~300 pedidos por segundo no almoço, ~6 mudanças de estado cada',
    'Achar caravana com p99 ≤ 300 ms',
    'Um pedido nunca vai para duas caravanas; cobrança exatamente uma vez',
    'Disponibilidade ≥ 99,9\u00a0% no caminho do pedido, inclusive no almoço de sexta (2×)',
  ],
  tags: ['geo', 'websocket', 'consistency', 'idempotency', 'queue', 'multi-az'],
  suggestedRequirements: {
    functional: [
      'Caravaneiro envia posição a cada 4 s',
      'Cliente vê caravanas e o pedido no mapa',
      'Pedido passa por estados (feito, aceito, caravana chamada, a caminho, entregue, cancelado)',
      'Atribuir a caravana livre mais próxima',
      'Cobrar no fim',
    ],
    nonFunctional: [
      '~25.000 posições/s e ~300 pedidos/s',
      'Achar caravana com p99 ≤ 300 ms',
      'Um pedido nunca vai para duas caravanas',
      'Cobrança exatamente uma vez',
      'Disponibilidade ≥ 99,9\u00a0% no caminho do pedido',
    ],
  },
  orderInTrack: 5,
  isRecommended: true,
  estimatedMinutes: { study: 50 },
  costBudget: { monthlyUsd: D1_TARGETS.capUsd, enforcement: 'soft', workload: budgetLoad(WORKLOAD) },
  rubric: {
    expectedComponents: ['websocket_gateway', 'cache_redis', 'app_server', 'microservice', 'sql_db', 'message_queue|kafka', 'worker'],
    criticalPatterns: [
      'High-frequency positions kept out of the relational database (in-memory, latest per driver)',
      'Geospatial index (cells / geohash) for proximity search',
      'Assignment in a strongly consistent transaction (no double assignment)',
      'Order state changes published as events consumed by kitchen, notification, map and payment',
      'Payments idempotent by order id, in their own ledger, with a dead-letter queue',
      'Multi-AZ for the order path',
    ],
    commonMistakes: [
      'Positions stored in the relational database',
      'Proximity search with a distance filter over the whole table',
      'Assignment without a lock (two drivers on one order)',
      'Charging inside the app call, with no id and no dead-letter queue',
      'One database for everything',
      'Forgetting cancellation and the driver who vanishes mid-delivery',
    ],
    structuralDepth: 'deep',
    antiPatterns: [
      { code: 'positions-in-sql', forbiddenPath: { from: CLIENT, to: 'sql_db', flow: 'position' }, severity: 'blocker', messageKey: 'delivery.positions_in_sql' },
      { code: 'no-persistent-connection', requiredAnyOf: ['websocket_gateway'], severity: 'major', messageKey: 'delivery.no_persistent_connection' },
    ],
    configRules: [{ code: 'payments-durable-queue', componentType: ['message_queue', 'kafka'], requireMqDurability: 'disk', severity: 'major', messageKey: 'delivery.durable_queue' }],
    scaleChecklist: {
      en: ['~25,000 positions/s against ~1,800 order events/s: two flows with different rules.', '25,000 writes/s would need ~20 SQL primaries; one in-memory geo index holds it.'],
      'pt-BR': ['~25.000 posições/s contra ~1.800 eventos de pedido/s: dois fluxos com regras diferentes.', '25.000 escritas/s pediriam ~20 primários SQL; um índice geográfico em memória segura.'],
    },
  },
};

export const D1_MISSION: Mission = {
  id: 'delivery-app',
  tier: 'D1',
  client: t('Caravanas do Reino', 'Kingdom Caravans'),
  kind: t('App de entregas', 'Food delivery app'),
  name: t('Caravanas do Reino', 'Kingdom Caravans'),
  request: t(
    'As Caravanas do Reino entregam comida pela capital. O cliente pede, a cozinha aceita, a caravana livre mais próxima é chamada, todos acompanham no mapa e o pagamento fecha no fim. No almoço tudo acontece junto: ninguém paga duas vezes e nenhum pedido vai para duas caravanas.',
    'The Kingdom Caravans deliver food across the capital. The customer orders, the kitchen accepts, the nearest free caravan is called, everyone follows it on the map and payment closes at the end. At lunch it all happens at once: nobody pays twice and no order goes to two caravans.',
  ),
  teaches: {
    main: t('Posição volátil + pedido consistente + atribuição sem duplicidade', 'Volatile positions + consistent orders + no double assignment'),
    support: [t('Índice geográfico em memória', 'In-memory geospatial index'), t('Idempotência e fila de erro', 'Idempotency and a dead-letter queue'), t('Fila entre serviços e Multi-AZ', 'Queues between services and Multi-AZ')],
  },
  estimate: [
    {
      id: 'positions',
      prompt: t('100 mil caravaneiros mandam a posição a cada 4 segundos. Quantas posições por segundo?', '100 thousand drivers send their position every 4 seconds. How many positions per second?'),
      answer: 25_000,
      unit: t('posições/s', 'positions/s'),
      steps: [t('100.000 ÷ 4 = 25.000 posições por segundo.', '100,000 ÷ 4 = 25,000 positions per second.')],
      feedsWorkload: 'totalRps',
    },
    {
      id: 'primaries',
      prompt: t('Um primário SQL do jogo aguenta ~1.200 escritas/s. Quantos primários para as posições?', 'One SQL primary in the game handles ~1,200 writes/s. How many primaries for the positions?'),
      answer: 21,
      unit: t('primários', 'primaries'),
      steps: [
        t('25.000 ÷ 1.200 ≈ 21 primários (o motor pede mais com folga).', '25,000 ÷ 1,200 ≈ 21 primaries (the engine wants more with headroom).'),
        t('Contra um Cache só. A posição de 4 s atrás já não vale nada: não precisa de banco relacional.', 'Against a single Cache. A position from 4 s ago is worthless: it does not need a relational database.'),
      ],
    },
    {
      id: 'order-events',
      prompt: t('300 pedidos por segundo, cada um com ~6 mudanças de estado. Quantos eventos de pedido por segundo?', '300 orders per second, each with ~6 state changes. How many order events per second?'),
      answer: 1_800,
      unit: t('eventos/s', 'events/s'),
      steps: [
        t('300 × 6 = 1.800 eventos por segundo.', '300 × 6 = 1,800 events per second.'),
        t('Pouco perto das posições, mas cada um mexe com dinheiro e não pode errar. Carga da missão: 28.000 RPS em dois fluxos (25.000 posições + 3.000 de pedido e mapa).', 'Small next to positions, but each one touches money and cannot go wrong. Mission load: 28,000 RPS in two flows (25,000 positions + 3,000 order and map).'),
      ],
    },
  ],
  workload: WORKLOAD,
  objective: {
    text: t(
      `Aguentar 28.000 RPS com p99 ≤ ${D1_TARGETS.p99} ms, disponibilidade ≥ 99,9\u00a0% no almoço de sexta (2×) sem fila travada, e custo até $${D1_TARGETS.capUsd.toLocaleString('pt-BR')}/mês.`,
      `Hold 28,000 RPS with p99 ≤ ${D1_TARGETS.p99} ms, availability ≥ 99.9% at Friday lunch (2×) with no stuck queue, and cost up to $${D1_TARGETS.capUsd.toLocaleString('en-US')}/month.`,
    ),
    check: {
      kind: 'all',
      of: [lunch, { kind: 'metric', metric: 'p99', cmp: 'lte', value: D1_TARGETS.p99 }, { kind: 'metric', metric: 'monthlyCost', cmp: 'lte', value: D1_TARGETS.capUsd }],
    },
    gauges: [
      { metric: 'capacityFactor', cmp: 'gte', target: 1 },
      { metric: 'p99', cmp: 'lte', target: D1_TARGETS.p99 },
      { metric: 'monthlyCost', cmp: 'lte', target: D1_TARGETS.capUsd },
    ],
  },
  steps: [
    {
      id: 'positions',
      title: t('Posição ao vivo', 'Live position'),
      howToKnow: t('As posições entram por um WebSocket Gateway e chegam a um Cache sem passar por banco SQL.', 'Positions enter through a WebSocket Gateway and reach a Cache without touching a SQL database.'),
      check: {
        kind: 'all',
        of: [
          { kind: 'edge', from: CLIENT, to: 'websocket_gateway' },
          { kind: 'reach', from: 'websocket_gateway', to: 'cache_redis', flow: 'position' },
          { kind: 'not', of: { kind: 'reach', from: CLIENT, to: 'sql_db', flow: 'position' } },
        ],
      },
      live: { text: t('Banco SQL a {value} da capacidade', 'SQL database at {value} of capacity'), metric: 'utilization', on: 'sql_db' },
      hints: hints(
        t('Uma posição de 4 segundos atrás ainda vale alguma coisa? Precisa durar para sempre?', 'Is a position from 4 seconds ago still worth anything? Does it need to last forever?'),
        t('Veja o uso do banco: as posições estão indo para ele?', 'Check the database utilisation: are positions going there?'),
        t('Posições chegam por conexão aberta e vão para um Cache, que guarda só a última de cada caravana.', 'Positions arrive over an open connection and go to a Cache that keeps only the latest per caravan.'),
        { type: 'websocket_gateway' },
      ),
    },
    {
      id: 'nearby',
      key: true,
      title: t('Achar por perto', 'Find nearby'),
      howToKnow: t('O App Server ou um serviço consulta um Cache com índice geográfico ligado.', 'The App Server or a service queries a Cache with the geospatial index on.'),
      check: {
        kind: 'all',
        of: [
          { kind: 'reach', from: ['app_server', 'microservice'], to: 'cache_redis' },
          { kind: 'config', type: 'cache_redis', field: 'geoIndex', cmp: 'eq', value: true },
        ],
      },
      live: { text: t('Cache com índice geográfico consultado pela atribuição?', 'A Cache with a geo index queried by assignment?') },
      hints: hints(
        t('Para achar as caravanas a 2 km, precisa medir a distância até todas as 100 mil?', 'To find caravans within 2 km, do you need to measure the distance to all 100 thousand?'),
        t('Configurar no Cache: índice geográfico.', 'Cache Configure: geospatial index.'),
        t('Divida o mapa em células; busque só nas células vizinhas e meça a distância desse punhado.', 'Split the map into cells; search only the neighbouring cells and measure the distance to that handful.'),
        { type: 'cache_redis' },
      ),
    },
    {
      id: 'assign',
      title: t('Um pedido, uma caravana', 'One order, one caravan'),
      howToKnow: t('A atribuição é um serviço próprio, que grava num SQL com consistência forte.', 'Assignment is its own service, writing to a SQL database with strong consistency.'),
      check: {
        kind: 'all',
        of: [
          { kind: 'reach', from: 'app_server', to: 'microservice' },
          { kind: 'reach', from: 'microservice', to: 'sql_db' },
          { kind: 'config', type: 'sql_db', field: 'consistency', cmp: 'eq', value: 'strong' },
        ],
      },
      live: { text: t('Serviços de atribuição no canvas: {value}', 'Assignment services on the canvas: {value}') },
      hints: hints(
        t('Dois pedidos saem ao mesmo tempo e a mesma caravana é a mais próxima dos dois. Quem fica com ela?', 'Two orders go out at the same time and the same caravan is nearest to both. Who gets it?'),
        t('Um serviço só para a atribuição, e no banco dele, Configurar: consistência.', 'A service just for assignment, and in its database Configure: consistency.'),
        t('A atribuição reserva a caravana numa transação forte; o segundo pedido recebe a próxima caravana livre.', 'Assignment reserves the caravan in a strong transaction; the second order gets the next free caravan.'),
        { type: 'microservice' },
      ),
    },
    {
      id: 'events',
      title: t('Estados do pedido em eventos', 'Order states as events'),
      howToKnow: t('Quem muda o estado publica numa fila; Workers consomem e avisam.', 'Whoever changes the state publishes to a queue; Workers consume and notify.'),
      check: {
        kind: 'all',
        of: [
          { kind: 'reach', from: ['microservice', 'app_server'], to: QUEUE },
          { kind: 'edge', from: QUEUE, to: 'worker' },
          { kind: 'reach', from: 'worker', to: 'notification' },
        ],
      },
      live: { text: t('Atraso dos eventos: {value}', 'Event lag: {value}'), metric: 'queueLagSec', on: QUEUE },
      hints: hints(
        t("'Aceito', 'a caminho', 'entregue': quem precisa saber de cada um?", "'Accepted', 'on the way', 'delivered': who needs to know about each?"),
        t('Escola Mensageria: cada mudança vira um evento.', 'The Messaging school: each change becomes an event.'),
        t('Quem muda o estado publica o evento; cozinha, notificação, mapa e pagamento consomem do mesmo fluxo.', 'Whoever changes the state publishes the event; kitchen, notification, map and payment consume the same stream.'),
        { school: 'messaging' },
      ),
    },
    {
      id: 'pay-once',
      key: true,
      title: t('Cobrar uma vez só', 'Charge only once'),
      howToKnow: t(
        'Um SQL de pagamentos separado do de pedidos, alimentado por um Worker com Idempotência: nenhuma cobrança repetida por retry ou reentrega da fila.',
        'A payments SQL separate from the orders one, fed by a Worker with Idempotency: no charge repeated by a retry or a queue redelivery.',
      ),
      check: {
        kind: 'all',
        of: [
          { kind: 'distinct', type: 'sql_db', min: 2 },
          { kind: 'reach', from: 'worker', to: 'sql_db' },
          { kind: 'metric', metric: 'duplicateWritePct', on: 'worker', cmp: 'lte', value: 0 },
        ],
      },
      live: { text: t('Cobranças repetidas pelo Worker: {value}', 'Charges the Worker repeats: {value}'), metric: 'duplicateWritePct', on: 'worker' },
      hints: hints(
        t('A rede caiu depois de cobrar e antes de responder. O app tenta de novo. Quantas vezes o cliente paga?', 'The network dropped after charging and before answering. The app retries. How many times does the customer pay?'),
        t('Worker de pagamento, Configurar: Idempotência. E um livro de pagamentos só dele.', 'Payment Worker, Configure: Idempotency. And a ledger of its own.'),
        t(
          'Cada cobrança leva o ID do pedido como chave; o Worker confere a chave no livro antes de cobrar e, se já cobrou, devolve o resultado salvo. A fila de erro guarda o que falhou, mas não impede cobrar 2 vezes.',
          'Each charge carries the order ID as its key; the Worker checks the key in the ledger before charging and, if it already charged, returns the saved result. The dead-letter queue keeps what failed, but does not stop a second charge.',
        ),
        { type: 'worker' },
      ),
    },
    {
      id: 'lunch',
      title: t('Hora do almoço', 'Lunch hour'),
      howToKnow: t(`No almoço de sexta (2×): disponibilidade ≥ 99,9\u00a0% e filas escoando em até ${D1_TARGETS.lagSec} s.`, `At Friday lunch (2×): availability ≥ 99.9% and queues draining within ${D1_TARGETS.lagSec} s.`),
      check: lunch,
      live: { text: t('Aguenta {maxRps} de {missionRps} RPS · gargalo: {bottleneck}', 'Holds {maxRps} of {missionRps} RPS · bottleneck: {bottleneck}') },
      hints: hints(
        t('No almoço, o que cresce: posições, pedidos ou os dois?', 'At lunch, what grows: positions, orders or both?'),
        t('Ligue Pico de tráfego no Desastre e veja quem fica vermelho.', 'Turn on Traffic surge in Disaster and see who turns red.'),
        t('Réplicas onde a posição entra (gateway, cache) e fila na frente do que é lento; o pagamento não precisa ser instantâneo, só certo.', 'Replicas where positions come in (gateway, cache) and a queue in front of what is slow; payment does not need to be instant, only right.'),
        { nodeFrom: 'bottleneck' },
      ),
    },
  ],
  bonuses: [
    {
      id: 'money-no-spof',
      title: t('Sem ponto único no caminho do dinheiro', 'No single point of failure on the money path'),
      check: {
        kind: 'all',
        of: [
          { kind: 'replicas', type: 'microservice', cmp: 'gte', value: 2 },
          { kind: 'replicas', type: 'worker', cmp: 'gte', value: 2 },
          { kind: 'distinct', type: 'sql_db', min: 2 },
          { kind: 'config', type: 'sql_db', field: 'replicationFactor', cmp: 'gte', value: 2, all: true },
        ],
      },
    },
    {
      id: 'zone-down',
      title: t('Uma zona cai', 'A zone goes down'),
      check: { kind: 'underDisaster', event: 'az_failure', then: { kind: 'metric', metric: 'availability', cmp: 'gte', value: D1_TARGETS.availability } },
    },
    {
      id: 'edge-gateway',
      title: t('Gateway na borda sem tempestade', 'Edge gateway with no retry storm'),
      check: {
        kind: 'all',
        of: [
          { kind: 'edge', from: CLIENT, to: 'api_gateway' },
          retryStormGuarded,
        ],
      },
    },
  ],
  references: [
    {
      level: 'bad',
      graphFixture: 'delivery-app/bad',
      why: t(
        'Posições, pedidos e pagamentos no mesmo banco: 25.000 escritas/s pedem dezenas de partições de SQL, a busca por proximidade varre a tabela e o pagamento disputa o banco com a posição.',
        'Positions, orders and payments in one database: 25,000 writes/s need dozens of SQL partitions, proximity search scans the table and payments fight positions for the database.',
      ),
      expected: { steps: [], bonuses: [] },
    },
    {
      level: 'ok',
      graphFixture: 'delivery-app/ok',
      why: t(
        'Posição resolvida no Cache. Mas a busca não tem índice geográfico, atribuição e pagamento dividem o mesmo banco e o Worker não tem fila de erro.',
        'Positions solved in the Cache. But search has no geo index, assignment and payment share one database and the Worker has no dead-letter queue.',
      ),
      expected: { steps: ['positions', 'events', 'lunch'], bonuses: ['zone-down'] },
    },
    {
      level: 'great',
      graphFixture: 'delivery-app/great',
      why: t(
        'Cada dado no lugar que combina com ele: posição volátil em memória com índice geográfico, pedido em transação forte, dinheiro num livro separado e idempotente. O almoço é absorvido pelas filas.',
        'Every piece of data where it fits: volatile positions in memory with a geo index, orders in a strong transaction, money in a separate idempotent ledger. Lunch is absorbed by the queues.',
      ),
      expected: { steps: ['positions', 'nearby', 'assign', 'events', 'pay-once', 'lunch'], bonuses: ['money-no-spof', 'zone-down', 'edge-gateway'] },
    },
  ],
  pitfalls: [
    { text: t('Guardar posição no banco relacional.', 'Storing positions in the relational database.'), trap: { kind: 'reach', from: 'websocket_gateway', to: 'sql_db', flow: 'position' } },
    { text: t('Buscar proximidade com distância < 2 km na tabela inteira.', 'Searching proximity with distance < 2 km over the whole table.'), trap: { kind: 'all', of: [{ kind: 'reach', from: ['app_server', 'microservice'], to: ['sql_db', 'cache_redis'] }, { kind: 'not', of: { kind: 'config', type: 'cache_redis', field: 'geoIndex', cmp: 'eq', value: true } }] } },
    { text: t('Atribuição sem trava: duas caravanas no mesmo pedido.', 'Assignment without a lock: two caravans on one order.') },
    { text: t('Cobrar sem chave de idempotência achando que a fila de erro basta: retry e reentrega da fila cobram de novo.', 'Charging with no idempotency key, trusting the dead-letter queue: retries and queue redeliveries charge again.'), trap: { kind: 'not', of: { kind: 'noFinding', code: 'DUPLICATE_WRITES' } } },
    { text: t('Gravar o pedido e publicar o evento em dois passos, sem Outbox Relay: se um falha, o evento some ou sai um evento fantasma.', 'Writing the order and publishing the event in two steps, with no Outbox Relay: if one fails, the event is lost or a ghost event goes out.'), trap: { kind: 'not', of: { kind: 'noFinding', code: 'DUAL_WRITE' } } },
    { text: t('Um banco só para tudo.', 'One database for everything.'), trap: { kind: 'all', of: [{ kind: 'has', type: 'sql_db' }, { kind: 'not', of: { kind: 'distinct', type: 'sql_db', min: 2 } }] } },
    { text: t('Esquecer o cancelamento e o caravaneiro que some no meio da entrega.', 'Forgetting cancellation and the driver who vanishes mid-delivery.') },
  ],
  disasters: [
    { event: 'traffic_surge', magnitude: D1_LUNCH.magnitude, name: t('Hora do almoço', 'Lunch hour') },
    { event: 'az_failure', name: t('Zona fora do ar', 'Zone down') },
    { event: 'primary_failover', target: 'sql_db', magnitude: 20, name: t('Failover do primário no pico', 'Primary failover at peak'), plantInDiagnosis: true },
  ],
  followUps: [
    {
      id: 'zone-at-lunch',
      question: t('E se a zona do banco de pedidos cair no almoço?', 'What if the orders database zone goes down at lunch?'),
      setup: { event: 'az_failure', loadMultiplier: 2 },
      check: {
        kind: 'all',
        of: [
          { kind: 'atLoad', multiplier: 2, then: { kind: 'underDisaster', event: 'az_failure', then: { kind: 'metric', metric: 'availability', cmp: 'gte', value: D1_TARGETS.availability } } },
          { kind: 'config', type: 'sql_db', field: 'replicationFactor', cmp: 'gte', value: 2, all: true },
        ],
      },
      teaches: t('Multi-AZ e failover.', 'Multi-AZ and failover.'),
    },
    {
      id: 'vanished-driver',
      question: t('E se o caravaneiro sumir no meio da entrega?', 'What if the driver vanishes mid-delivery?'),
      setup: {},
      check: { kind: 'all', of: [{ kind: 'has', type: 'worker', min: 2 }, { kind: 'reach', from: QUEUE, to: 'worker' }] },
      teaches: t('Prazo por estado e reatribuição.', 'A deadline per state, and reassignment.'),
    },
    {
      id: 'payments-down',
      question: t('E se o pagamento externo ficar fora por 10 minutos?', 'What if the external payment provider is down for 10 minutes?'),
      setup: { event: 'instance_crash', target: 'worker' },
      check: {
        kind: 'all',
        of: [
          { kind: 'config', type: 'worker', field: 'dlq', cmp: 'eq', value: true, all: true },
          { kind: 'underDisaster', event: 'instance_crash', target: 'worker', then: { kind: 'metric', metric: 'availability', cmp: 'gte', value: D1_TARGETS.availability } },
        ],
      },
      teaches: t('Fila + retentativa + idempotência: nenhum pedido se perde.', 'Queue + retry + idempotency: no order is lost.'),
    },
  ],
  unlocks: { requires: ['news-feed'] },
  contract: {
    functional: [{ step: 'positions' }, { step: 'nearby' }, { step: 'events' }, { step: 'assign' }, { step: 'pay-once' }],
    nonFunctional: [{ objective: true }, { step: 'nearby' }, { step: 'assign' }, { step: 'pay-once' }, { step: 'lunch' }],
    decoys: [
      {
        type: 'functional',
        text: t('Chat de voz entre cliente e caravaneiro', 'Voice chat between customer and caravaneer'),
        why: t(
          'Ninguém pediu. Voz é mídia ao vivo e não mexe em pedido, posição nem cobrança.',
          "Nobody asked for it. Voice is live media and doesn't touch orders, positions or billing.",
        ),
      },
      {
        type: 'nonFunctional',
        text: t('Guardar toda posição de toda caravana para sempre', 'Keep every position of every caravan forever'),
        why: t(
          'Uma posição vale 4 segundos. 25 mil por segundo para sempre são uns 790 bilhões de linhas por ano, que nenhum pedido usa.',
          'A position is worth 4 seconds. 25 thousand a second forever is about 790 billion rows a year that no order ever uses.',
        ),
      },
    ],
  },
  problem: D1_PROBLEM,
};

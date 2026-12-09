import type { ArchitectureGraph } from '../../schema/architecture-graph';
import type { ProblemDefinition } from '../../schema/problem';
import type { Mission, MissionWorkload, Predicate } from '../types';
import { budgetLoad, cache, design, e, hints, kafka, n, nosql, sql, t, worker, ws } from './kit';

const CLIENT = ['client_web', 'client_mobile'] as const;
const QUEUE = ['message_queue', 'kafka'] as const;

export const M1_TARGETS = { p99: 200, capUsd: 57_000 } as const;

const WORKLOAD: MissionWorkload = { totalRps: 23_000, readRatio: 50, connections: 5_000_000 };

const hold: Predicate = {
  kind: 'all',
  of: [
    { kind: 'metric', metric: 'capacityFactor', cmp: 'gte', value: 1 },
    { kind: 'metric', metric: 'p99', cmp: 'lte', value: M1_TARGETS.p99 },
    { kind: 'noFinding', code: 'QUEUE_BACKLOG' },
  ],
};

export const M1_FIXTURES: Record<'bad' | 'ok' | 'great', ArchitectureGraph> = {
  bad: design(
    [
      n('client', 'client_mobile', 1, undefined, 'Mobile'),
      n('lb', 'load_balancer', 1, undefined, 'Load Balancer'),
      n('app', 'app_server', 12, undefined, 'App Server'),
      n('db', 'sql_db', 1, sql(2, 2), 'SQL'),
    ],
    [e('client', 'lb'), e('lb', 'app'), e('app', 'db')],
  ),
  ok: design(
    [
      n('client', 'client_mobile', 1, undefined, 'Mobile'),
      n('ws', 'websocket_gateway', 30, ws(250_000), 'WebSocket Gateway'),
      n('app', 'app_server', 17, undefined, 'App Server'),
      n('db', 'nosql_db', 1, nosql(6), 'Histórico'),
      n('queue', 'kafka', 1, kafka(48), 'Fila offline'),
      n('worker', 'worker', 42, worker(16, true), 'Worker'),
      n('push', 'notification', 17, undefined, 'Notificação'),
    ],
    [e('client', 'ws'), e('ws', 'app'), e('app', 'db'), e('app', 'queue'), e('queue', 'worker'), e('worker', 'push')],
  ),
  great: design(
    [
      n('client', 'client_mobile', 1, undefined, 'Mobile'),
      n('lb', 'load_balancer', 2, undefined, 'Load Balancer'),
      n('ws', 'websocket_gateway', 30, ws(250_000), 'WebSocket Gateway'),
      n('app', 'app_server', 17, undefined, 'App Server'),
      n('ps', 'pub_sub', 2, undefined, 'Pub/Sub'),
      n('presence', 'cache_redis', 2, cache(8), 'Presença'),
      n('db', 'nosql_db', 1, nosql(4), 'Histórico'),
      n('queue', 'kafka', 1, kafka(48), 'Fila offline'),
      n('worker', 'worker', 42, worker(16, true), 'Worker'),
      n('push', 'notification', 17, undefined, 'Notificação'),
    ],
    [
      e('client', 'lb'),
      e('lb', 'ws'),
      e('ws', 'app'),
      e('app', 'ps'),
      e('ps', 'ws'),
      e('app', 'presence'),
      e('app', 'db'),
      e('app', 'queue'),
      e('queue', 'worker'),
      e('worker', 'push'),
    ],
  ),
};

export const M1_PROBLEM: ProblemDefinition = {
  id: 'chat-system',
  company: 'Correio dos Corvos',
  title: 'Chat em tempo real',
  difficulty: 'medium',
  description:
    "O Correio dos Corvos quer trocar os corvos por mensagens instantâneas, como os apps de mensagem que você usa. Conversa entre duas pessoas e em grupo, aviso de 'online', e quem está desconectado recebe tudo quando voltar.",
  metrics: { dau: 50_000_000, rps: 23_000, readRps: 11_500, writeRps: 11_500, storageGb: 400 },
  constraints: [
    '50 milhões de usuários por dia, 40 mensagens cada (~23.000 mensagens/s)',
    '5 a 10 milhões de conexões abertas ao mesmo tempo',
    'Entrega com p99 ≤ 200 ms para quem está online',
    'Nenhuma mensagem perdida; ordem preservada dentro da conversa',
    '~400 GB de histórico por dia',
  ],
  tags: ['websocket', 'pub-sub', 'presence', 'queue', 'partitioning'],
  suggestedRequirements: {
    functional: [
      'Mensagem 1:1 e em grupo (até 100 pessoas)',
      'Entrega para quem está offline ao reconectar',
      'Status online / visto por último',
      'Histórico da conversa',
    ],
    nonFunctional: [
      '~23.000 mensagens/s e 5 milhões de conexões abertas',
      'Entrega com p99 ≤ 200 ms para quem está online',
      'Nenhuma mensagem perdida',
      'Ordem preservada dentro da conversa',
    ],
  },
  orderInTrack: 3,
  isRecommended: true,
  estimatedMinutes: { study: 35 },
  costBudget: { monthlyUsd: M1_TARGETS.capUsd, enforcement: 'soft', workload: budgetLoad(WORKLOAD) },
  rubric: {
    expectedComponents: ['websocket_gateway', 'app_server', 'pub_sub|message_queue|kafka', 'nosql_db', 'cache_redis'],
    criticalPatterns: [
      'Persistent connection (WebSocket) from client to gateway',
      'Pub/sub routes a message to the gateway that holds the recipient',
      'Presence kept in a cache with a short TTL',
      'Offline delivery through a queue, workers and push notification',
      'History in a wide-column store partitioned by conversation',
    ],
    commonMistakes: [
      'Polling instead of a persistent connection',
      'Forgetting users sit on different gateways',
      'Presence in the primary database (millions of useless writes)',
      'Promising exactly-once without saying how (at-least-once + message id dedupe)',
      'Global ordering instead of per-conversation ordering',
      'Large groups sent as N one-to-one messages with no limit',
    ],
    structuralDepth: 'deep',
    antiPatterns: [
      { code: 'no-persistent-connection', requiredAnyOf: ['websocket_gateway'], severity: 'major', messageKey: 'chat.no_persistent_connection' },
      { code: 'pubsub-off-route', requiredPath: { from: 'pub_sub', to: 'websocket_gateway' }, severity: 'major', messageKey: 'chat.pubsub_off_route' },
      { code: 'history-in-sql', forbiddenType: 'sql_db', unlessAnyOf: ['nosql_db'], severity: 'major', messageKey: 'chat.history_in_sql' },
    ],
    configRules: [{ code: 'history-unpartitioned', componentType: 'nosql_db', minShardCount: 2, severity: 'major', messageKey: 'chat.history_unpartitioned' }],
    scaleChecklist: {
      en: ['~23,000 messages/s and 5–10 million open connections: connections, not RPS, size the gateways.', '~400 GB of history a day (~150 TB a year): partition by conversation.'],
      'pt-BR': ['~23.000 mensagens/s e 5 a 10 milhões de conexões: conexões, não RPS, dimensionam os gateways.', '~400 GB de histórico por dia (~150 TB por ano): particione por conversa.'],
    },
  },
};

export const M1_MISSION: Mission = {
  id: 'chat-system',
  tier: 'M1',
  client: t('Correio dos Corvos', 'Raven Post'),
  kind: t('Chat em tempo real', 'Chat system'),
  name: t('Correio dos Corvos', 'Raven Post'),
  request: t(
    "O Correio dos Corvos quer trocar os corvos por mensagens instantâneas, como os apps de mensagem que você usa. Conversa entre duas pessoas e em grupo, aviso de 'online', e quem está desconectado recebe tudo quando voltar.",
    "The Raven Post wants to swap ravens for instant messages, like the messaging apps you use. One-to-one and group chats, an 'online' indicator, and whoever is offline gets everything when they come back.",
  ),
  teaches: {
    main: t('Conexão persistente e entrega', 'Persistent connections and delivery'),
    support: [
      t('Roteamento entre gateways (pub/sub)', 'Routing between gateways (pub/sub)'),
      t('Presença com prazo e fila para quem está offline', 'Presence with a TTL and a queue for offline users'),
      t('Histórico particionado', 'Partitioned history'),
    ],
  },
  estimate: [
    {
      id: 'messages',
      prompt: t('50 milhões de usuários, 40 mensagens por dia cada. Quantas mensagens por segundo?', '50 million users, 40 messages a day each. How many messages per second?'),
      answer: 23_000,
      unit: t('mensagens/s', 'messages/s'),
      steps: [
        t('50 milhões × 40 = 2 bilhões de mensagens por dia.', '50 million × 40 = 2 billion messages a day.'),
        t('2.000.000.000 ÷ 86.400 ≈ 23.000/s. Carga da missão: 23.000 RPS, metade envio e metade entrega.', '2,000,000,000 ÷ 86,400 ≈ 23,000/s. Mission load: 23,000 RPS, half sending and half delivering.'),
      ],
      feedsWorkload: 'totalRps',
    },
    {
      id: 'connections',
      prompt: t('10\u00a0% dos usuários estão conectados ao mesmo tempo. Quantas conexões abertas?', '10% of users are connected at the same time. How many open connections?'),
      answer: 5_000_000,
      unit: t('conexões', 'connections'),
      steps: [
        t('50 milhões × 10\u00a0% = 5 milhões de conexões.', '50 million × 10% = 5 million connections.'),
        t('Aqui o gargalo é conexão, não RPS: com 100 a 500 mil conexões por gateway, são de 10 a 50 gateways só para manter as portas abertas.', 'Here the bottleneck is connections, not RPS: at 100 to 500 thousand connections per gateway, you need 10 to 50 gateways just to keep the doors open.'),
      ],
      measure: { kind: 'connections', type: 'websocket_gateway' },
    },
    {
      id: 'history',
      prompt: t('Cada mensagem tem ~200 bytes. Quanto histórico por dia?', 'Each message is ~200 bytes. How much history per day?'),
      answer: 400,
      unit: t('GB/dia', 'GB/day'),
      steps: [
        t('2 bilhões × 200 B = 400 GB por dia.', '2 billion × 200 B = 400 GB a day.'),
        t('Em um ano, ~150 TB: precisa particionar, e por conversa, para a ordem ficar junta.', 'In a year, ~150 TB: you need partitions, and by conversation, so ordering stays together.'),
      ],
    },
  ],
  workload: WORKLOAD,
  objective: {
    text: t(
      `Aguentar 23.000 RPS (metade envio, metade entrega) e 5 milhões de conexões com p99 ≤ ${M1_TARGETS.p99} ms, nenhuma fila crescendo e custo até $${M1_TARGETS.capUsd.toLocaleString('pt-BR')}/mês.`,
      `Hold 23,000 RPS (half sending, half delivering) and 5 million connections with p99 ≤ ${M1_TARGETS.p99} ms, no growing queue and cost up to $${M1_TARGETS.capUsd.toLocaleString('en-US')}/month.`,
    ),
    check: { kind: 'all', of: [hold, { kind: 'metric', metric: 'monthlyCost', cmp: 'lte', value: M1_TARGETS.capUsd }] },
    gauges: [
      { metric: 'capacityFactor', cmp: 'gte', target: 1 },
      { metric: 'p99', cmp: 'lte', target: M1_TARGETS.p99 },
      { metric: 'monthlyCost', cmp: 'lte', target: M1_TARGETS.capUsd },
    ],
  },
  steps: [
    {
      id: 'socket',
      title: t('Porta sempre aberta', 'Always-open door'),
      howToKnow: t('O cliente chega a um WebSocket Gateway com réplicas para as 5 milhões de conexões.', 'The client reaches a WebSocket Gateway with replicas for the 5 million connections.'),
      check: {
        kind: 'all',
        of: [
          { kind: 'reach', from: CLIENT, to: 'websocket_gateway' },
          { kind: 'metric', metric: 'utilization', on: 'websocket_gateway', cmp: 'lt', value: 1 },
        ],
      },
      live: { text: t('WebSocket Gateway a {value} (conexões ou RPS) · precisa ficar abaixo de 100\u00a0%', 'WebSocket Gateway at {value} (connections or RPS) · must stay below 100%'), metric: 'utilization', on: 'websocket_gateway' },
      hints: hints(
        t("Se o celular tiver que perguntar 'tem mensagem nova?' a cada segundo, quantas perguntas inúteis são?", "If the phone has to ask 'any new message?' every second, how many useless questions is that?"),
        t('Escola Tráfego tem quem mantenha uma conexão aberta com cada cliente. Veja quantas conexões cada réplica segura.', 'The Traffic school has something that keeps one connection open per client. Check how many connections each replica holds.'),
        t('Cliente → WebSocket Gateway, com réplicas suficientes para as conexões abertas.', 'Client → WebSocket Gateway, with enough replicas for the open connections.'),
        { type: 'websocket_gateway' },
      ),
    },
    {
      id: 'route',
      key: true,
      title: t('Achar o destinatário', 'Find the recipient'),
      howToKnow: t('O App Server publica num Pub/Sub que entrega aos gateways.', 'The App Server publishes to a Pub/Sub that delivers to the gateways.'),
      check: {
        kind: 'all',
        of: [
          { kind: 'reach', from: 'app_server', to: 'pub_sub' },
          { kind: 'reach', from: 'pub_sub', to: 'websocket_gateway' },
        ],
      },
      live: { text: t('Pub/Sub entre o App Server e os gateways?', 'A Pub/Sub between the App Server and the gateways?') },
      hints: hints(
        t('Ana está ligada no gateway 1 e Bia no gateway 2. Como a mensagem de Ana chega a Bia?', "Ana is on gateway 1 and Bia on gateway 2. How does Ana's message reach Bia?"),
        t('Escola Mensageria: algo que entrega a mesma mensagem a quem estiver inscrito.', 'The Messaging school: something that delivers the same message to every subscriber.'),
        t('O App Server publica num Pub/Sub por conversa; cada gateway assina as conversas de quem está ligado nele.', 'The App Server publishes to a Pub/Sub per conversation; each gateway subscribes to the conversations of whoever is connected to it.'),
        { type: 'pub_sub' },
      ),
    },
    {
      id: 'presence',
      title: t('Quem está online', "Who's online"),
      howToKnow: t('O App Server ou o gateway guarda a presença num Cache.', 'The App Server or the gateway keeps presence in a Cache.'),
      check: { kind: 'reach', from: ['app_server', 'websocket_gateway'], to: 'cache_redis' },
      live: { text: t('Cache de presença a {value} da capacidade', 'Presence cache at {value} of capacity'), metric: 'utilization', on: 'cache_redis' },
      hints: hints(
        t('Como o app sabe que alguém sumiu se a pessoa só fechou o celular?', 'How does the app know someone left if they just closed the phone?'),
        t('Escola Dados: algo rápido onde cada conexão renova um registro com prazo.', 'The Data school: something fast where each connection renews a record with a TTL.'),
        t("Cada gateway renova 'online' num Cache com prazo curto; quem não renova vira 'visto por último'.", "Each gateway renews 'online' in a Cache with a short TTL; whoever stops renewing becomes 'last seen'."),
        { type: 'cache_redis' },
      ),
    },
    {
      id: 'offline',
      title: t('Quem está offline recebe depois', 'Offline users get it later'),
      howToKnow: t('Mensagem vai do App Server a uma fila, um Worker consome e manda a notificação.', 'A message goes from the App Server to a queue; a Worker consumes it and sends the notification.'),
      check: {
        kind: 'all',
        of: [
          { kind: 'reach', from: 'app_server', to: QUEUE },
          { kind: 'edge', from: QUEUE, to: 'worker' },
          { kind: 'reach', from: 'worker', to: 'notification' },
        ],
      },
      live: { text: t('Atraso da fila offline: {value}', 'Offline queue lag: {value}'), metric: 'queueLagSec', on: QUEUE },
      hints: hints(
        t('Se Bia está desconectada, onde a mensagem espera?', 'If Bia is offline, where does the message wait?'),
        t('Escola Mensageria + um Worker que cuide de quem está fora.', 'The Messaging school + a Worker that looks after offline users.'),
        t('Mensagem para offline vai a uma fila; um Worker manda o aviso por push e o histórico entrega o resto quando ela volta.', 'A message for an offline user goes to a queue; a Worker sends the push and the history delivers the rest when she is back.'),
        { school: 'messaging' },
      ),
    },
    {
      id: 'history',
      title: t('Histórico que cresce', 'History that grows'),
      howToKnow: t('O App Server grava num NoSQL de coluna larga que aguenta as escritas.', 'The App Server writes to a wide-column NoSQL store that keeps up with the writes.'),
      check: {
        kind: 'all',
        of: [
          { kind: 'reach', from: 'app_server', to: 'nosql_db' },
          { kind: 'config', type: 'nosql_db', field: 'model', cmp: 'eq', value: 'wide_column' },
          { kind: 'metric', metric: 'utilization', on: 'nosql_db', cmp: 'lt', value: 1 },
        ],
      },
      live: { text: t('Histórico a {value} da capacidade', 'History at {value} of capacity'), metric: 'utilization', on: 'nosql_db' },
      hints: hints(
        t('400 GB por dia num banco só: quanto tempo até encher?', '400 GB a day in one database: how long until it fills up?'),
        t('Configurar no NoSQL: modelo e número de partições.', 'NoSQL Configure: model and number of partitions.'),
        t('Coluna larga, particionado pela conversa: tudo de uma conversa fica junto e em ordem.', 'Wide column, partitioned by conversation: everything in one conversation stays together and in order.'),
        { type: 'nosql_db' },
      ),
    },
    {
      id: 'hold',
      title: t('Aguentar a conversa', 'Hold the conversation'),
      howToKnow: t(`Na carga da missão: capacidade de sobra, p99 ≤ ${M1_TARGETS.p99} ms e nenhum nó acima de 70\u00a0%.`, `At the mission load: spare capacity, p99 ≤ ${M1_TARGETS.p99} ms and no node above 70%.`),
      check: hold,
      live: { text: t('Aguenta {maxRps} de {missionRps} RPS · gargalo: {bottleneck}', 'Holds {maxRps} of {missionRps} RPS · bottleneck: {bottleneck}') },
      hints: hints(
        t('Qual peça satura primeiro com 23.000 mensagens por segundo?', 'Which piece saturates first at 23,000 messages per second?'),
        t('Linha de status: {bottleneck}.', 'Status line: {bottleneck}.'),
        t('Dê fôlego ao gargalo (réplicas ou partições), ou tire trabalho dele.', 'Give the bottleneck room (replicas or partitions), or take work off it.'),
        { nodeFrom: 'bottleneck' },
      ),
    },
  ],
  bonuses: [
    {
      id: 'no-spof',
      title: t('Sem ponto único em gateway, pub/sub e presença', 'No single point of failure in gateway, pub/sub and presence'),
      check: {
        kind: 'all',
        of: [
          { kind: 'replicas', type: 'pub_sub', cmp: 'gte', value: 2 },
          { kind: 'replicas', type: 'websocket_gateway', cmp: 'gte', value: 2 },
          { kind: 'has', type: 'cache_redis' },
          { kind: 'noFinding', code: 'SPOF', on: 'cache_redis' },
        ],
      },
    },
    {
      id: 'big-group',
      title: t('Grupo grande sem atraso', 'Big group, no delay'),
      check: {
        kind: 'all',
        of: [
          { kind: 'config', type: 'websocket_gateway', field: 'fanOutLimit', cmp: 'gte', value: 100 },
          { kind: 'has', type: 'pub_sub' },
          { kind: 'metric', metric: 'p99', cmp: 'lte', value: 150 },
        ],
      },
    },
    {
      id: 'gateway-crash',
      title: t('Gateway cai, ninguém perde nada', 'A gateway falls, nobody loses anything'),
      check: { kind: 'underDisaster', event: 'instance_crash', target: 'websocket_gateway', then: { kind: 'metric', metric: 'availability', cmp: 'gte', value: 99.5 } },
    },
  ],
  references: [
    {
      level: 'bad',
      graphFixture: 'chat-system/bad',
      why: t(
        'O cliente pergunta a cada segundo se tem mensagem: milhões de perguntas inúteis. O SQL recebe 11.500 escritas/s, a mensagem espera a próxima pergunta e não há fila para quem está offline.',
        'The client asks every second whether there is a message: millions of useless questions. SQL gets 11,500 writes/s, a message waits for the next poll and there is no queue for offline users.',
      ),
      expected: { steps: [], bonuses: [] },
    },
    {
      level: 'ok',
      graphFixture: 'chat-system/ok',
      why: t(
        'Entrega em tempo real se os dois estiverem no mesmo gateway; sem pub/sub, o gateway 1 não acha quem está no 2. Presença fica no banco, sem prazo.',
        'Real-time delivery if both sit on the same gateway; without pub/sub, gateway 1 cannot find who is on gateway 2. Presence lives in the database, with no TTL.',
      ),
      expected: { steps: ['socket', 'offline', 'history', 'hold'], bonuses: ['gateway-crash'] },
    },
    {
      level: 'great',
      graphFixture: 'chat-system/great',
      why: t(
        'A mensagem acha o destinatário em qualquer gateway, a presença expira sozinha e o histórico cresce por conversa. O próximo gargalo é o Worker de offline: bom gancho para a primeira pergunta.',
        'A message finds its recipient on any gateway, presence expires on its own and history grows per conversation. The next bottleneck is the offline Worker: a good hook for the first question.',
      ),
      expected: { steps: ['socket', 'route', 'presence', 'offline', 'history', 'hold'], bonuses: ['no-spof', 'big-group', 'gateway-crash'] },
    },
  ],
  pitfalls: [
    { text: t('Perguntar de tempos em tempos (polling) em vez de conexão aberta.', 'Polling instead of an open connection.'), trap: { kind: 'all', of: [{ kind: 'reach', from: CLIENT, to: 'app_server' }, { kind: 'not', of: { kind: 'reach', from: CLIENT, to: 'websocket_gateway' } }] } },
    { text: t('Esquecer que os usuários estão em gateways diferentes.', 'Forgetting users are on different gateways.'), trap: { kind: 'all', of: [{ kind: 'has', type: 'websocket_gateway' }, { kind: 'not', of: { kind: 'has', type: 'pub_sub' } }] } },
    { text: t('Guardar presença no banco principal: milhões de escritas inúteis.', 'Keeping presence in the main database: millions of useless writes.'), trap: { kind: 'all', of: [{ kind: 'reach', from: ['app_server', 'websocket_gateway'], to: ['sql_db', 'nosql_db'] }, { kind: 'not', of: { kind: 'reach', from: ['app_server', 'websocket_gateway'], to: 'cache_redis' } }] } },
    { text: t('Prometer "exatamente uma vez" sem dizer como; o certo é pelo menos uma vez + ID da mensagem para descartar repetida.', 'Promising "exactly once" without saying how; the right answer is at least once + a message ID to drop duplicates.') },
    { text: t('Ordem global em vez de ordem por conversa.', 'Global ordering instead of per-conversation ordering.') },
    { text: t('Grupo grande enviado como N mensagens 1:1 sem limite.', 'A big group sent as N one-to-one messages with no limit.') },
  ],
  disasters: [
    { event: 'instance_crash', target: 'websocket_gateway', name: t('Gateway cai', 'A gateway falls'), plantInDiagnosis: true },
    { event: 'connection_flap', target: 'websocket_gateway', name: t('Rede oscila', 'The network flickers') },
    { event: 'traffic_surge', magnitude: 5, name: t('Festival na praça', 'Festival in the square') },
  ],
  followUps: [
    {
      id: 'reconnect-storm',
      question: t('E se um gateway cair e 1 milhão de pessoas reconectar ao mesmo tempo?', 'What if a gateway falls and 1 million people reconnect at once?'),
      setup: { event: 'instance_crash', target: 'websocket_gateway', loadMultiplier: 1.2 },
      check: {
        kind: 'atLoad',
        multiplier: 1.2,
        then: { kind: 'underDisaster', event: 'instance_crash', target: 'websocket_gateway', then: { kind: 'metric', metric: 'availability', cmp: 'gte', value: 99.5 } },
      },
      teaches: t('Reconexão com espera aleatória e folga de gateways.', 'Reconnecting with random backoff, and spare gateways.'),
    },
    {
      id: 'huge-group',
      question: t('E se um grupo tiver 5.000 pessoas?', 'What if a group has 5,000 people?'),
      setup: { event: 'traffic_surge', magnitude: 2 },
      check: { kind: 'underDisaster', event: 'traffic_surge', magnitude: 2, then: { kind: 'metric', metric: 'queueLagSec', on: 'pub_sub', cmp: 'lte', value: 5 } },
      teaches: t('Grupo grande é fan-out: prepara a próxima missão.', 'A big group is fan-out: it sets up the next mission.'),
    },
    {
      id: 'multi-device',
      question: t('E se a pessoa usar celular e computador ao mesmo tempo?', 'What if someone uses phone and computer at the same time?'),
      setup: {},
      check: { kind: 'reach', from: 'websocket_gateway', to: 'nosql_db' },
      teaches: t("Presença por aparelho e o histórico como fonte de verdade; o juiz avalia como o 'lido' é sincronizado.", "Presence per device and history as the source of truth; the judge checks how 'read' is synced."),
    },
  ],
  unlocks: { requires: ['rate-limiter'] },
  contract: {
    functional: [{ step: 'route' }, { step: 'offline' }, { step: 'presence' }, { step: 'history' }],
    nonFunctional: [{ objective: true }, { step: 'hold' }, { step: 'offline' }, { step: 'route' }],
    decoys: [
      {
        type: 'functional',
        text: t('Chamada de vídeo em grupo', 'Group video calls'),
        why: t(
          'O Correio pediu mensagens. Vídeo é mídia ao vivo (servidores de mídia, outra banda de rede), uma missão inteira à parte.',
          'The Post asked for messages. Video is live media (media servers, a different network budget), a whole separate mission.',
        ),
      },
      {
        type: 'nonFunctional',
        text: t('Entrega com p99 ≤ 10 ms no mundo todo', 'Delivery with p99 ≤ 10 ms worldwide'),
        why: t(
          '200 ms já parece instantâneo para quem lê. 10 ms entre continentes não existe: a luz na fibra leva uns 55 ms só para cruzar o Atlântico e voltar.',
          "200 ms already feels instant to a reader. 10 ms across continents doesn't exist: light in fibre takes about 55 ms just to cross the Atlantic and back.",
        ),
      },
    ],
  },
  problem: M1_PROBLEM,
};

import type { ArchitectureGraph } from '../../schema/architecture-graph';
import type { ProblemDefinition } from '../../schema/problem';
import type { Mission, MissionWorkload, Predicate } from '../types';
import { budgetLoad, cache, design, e, gateway, hints, limiter, mq, n, sql, t, worker } from './kit';

const CLIENT = ['client_web', 'client_mobile'] as const;
const QUEUE = ['message_queue', 'kafka'] as const;

/**
 * Peak = bot_swarm ×4: everything above the base comes from a few keys. Chosen over a plain surge with a
 * calibrated excess share because the mission teaches telling abuse (429, outside the SLI) from honest load,
 * and only a per-key limit can do that; a legitimate ×4 surge stays as the "Abertura da feira" disaster.
 */
export const F2_PEAK = { event: 'bot_swarm', magnitude: 4 } as const;
export const F2_TARGETS = { p99: 100, capUsd: 4_000, queueLagSec: 30 } as const;

const WORKLOAD: MissionWorkload = { totalRps: 5_000, readRatio: 90, excessShare: 0.2 };

const underPeak = (then: Predicate): Predicate => ({ kind: 'underDisaster', event: F2_PEAK.event, magnitude: F2_PEAK.magnitude, then });

const withinCap: Predicate = {
  kind: 'all',
  of: [
    { kind: 'metric', metric: 'capacityFactor', cmp: 'gte', value: 1 },
    { kind: 'metric', metric: 'p99', cmp: 'lte', value: F2_TARGETS.p99 },
    { kind: 'metric', metric: 'monthlyCost', cmp: 'lte', value: F2_TARGETS.capUsd },
  ],
};

const retryStormGuarded: Predicate = {
  kind: 'any',
  of: [
    { kind: 'config', type: 'api_gateway', field: 'retryMax', cmp: 'lte', value: 2, all: true },
    { kind: 'config', type: 'api_gateway', field: 'circuitBreaker', cmp: 'eq', value: true, all: true },
  ],
};

const peakHeld: Predicate = underPeak({
  kind: 'all',
  of: [
    { kind: 'metric', metric: 'utilization', on: 'app_server', cmp: 'lt', value: 1 },
    { kind: 'metric', metric: 'dropped', on: 'rate_limiter', cmp: 'gt', value: 0 },
    { kind: 'metric', metric: 'availability', cmp: 'gte', value: 99.9 },
  ],
});

export const F2_FIXTURES: Record<'bad' | 'ok' | 'great', ArchitectureGraph> = {
  bad: design(
    [
      n('client', 'client_web', 1, undefined, 'Web'),
      n('lb', 'load_balancer', 1, undefined, 'Load Balancer'),
      n('app', 'app_server', 15, undefined, 'App Server'),
      n('db', 'sql_db', 1, sql(7, 3), 'SQL'),
    ],
    [e('client', 'lb'), e('lb', 'app'), e('app', 'db')],
  ),
  ok: design(
    [
      n('client', 'client_web', 1, undefined, 'Web'),
      n('gw', 'api_gateway', 3, gateway(3), 'API Gateway'),
      n('rl', 'rate_limiter', 2, limiter('user'), 'Rate Limiter'),
      n('counter', 'cache_redis', 1, cache(), 'Contador'),
      n('app', 'app_server', 4, undefined, 'App Server'),
      n('db', 'sql_db', 1, sql(2, 2), 'SQL'),
    ],
    [e('client', 'gw'), e('gw', 'rl'), e('rl', 'counter'), e('rl', 'app'), e('app', 'db')],
  ),
  great: design(
    [
      n('client', 'client_web', 1, undefined, 'Web'),
      n('gw', 'api_gateway', 3, gateway(2), 'API Gateway'),
      n('rl', 'rate_limiter', 2, limiter('user'), 'Rate Limiter'),
      n('counter', 'cache_redis', 2, cache(), 'Contador'),
      n('app', 'app_server', 4, undefined, 'App Server'),
      n('db', 'sql_db', 1, sql(2, 2), 'SQL'),
      n('queue', 'message_queue', 1, mq(), 'Fila de extratos'),
      n('worker', 'worker', 2, worker(16, true), 'Worker'),
    ],
    [e('client', 'gw'), e('gw', 'rl'), e('rl', 'counter'), e('rl', 'app'), e('app', 'db'), e('app', 'queue'), e('queue', 'worker')],
  ),
};

export const F2_PROBLEM: ProblemDefinition = {
  id: 'rate-limiter',
  company: 'Cidadela',
  title: 'API que aguenta picos',
  difficulty: 'easy',
  description:
    "A API da Cidadela fica atrás de um portão só. Na abertura da feira a multidão quadruplica em segundos, e parte dela são robôs. Queremos o portão de pé: quem abusa recebe 'volte depois', quem usa direito nem percebe.",
  metrics: { rps: 5_000, readRps: 4_500, writeRps: 500, readWriteRatio: '9:1' },
  constraints: [
    '5.000 req/s de base e picos de 4× em segundos',
    'Parte do tráfego vem de robôs (excedente de poucas chaves)',
    'Verificação do limite com p99 ≤ 10 ms; a API inteira com p99 ≤ 100 ms',
    'Nunca contar em dobro entre servidores',
    'Disponibilidade ≥ 99,9\u00a0% para o tráfego legítimo (429 de excedente não conta como erro)',
    'Custo dentro do teto da missão',
  ],
  tags: ['rate-limiting', 'load-shedding', 'cache', 'queue'],
  suggestedRequirements: {
    functional: [
      'Limitar requisições por chave de API numa janela',
      "Responder 429 com 'Retry-After' acima do limite",
      'Pedidos que podem esperar (relatórios, extratos) entram numa fila',
      'Regras por plano',
    ],
    nonFunctional: [
      '5.000 req/s de base, picos de 4×',
      'Verificação do limite com p99 ≤ 10 ms',
      'Contagem única entre servidores',
      'Disponibilidade ≥ 99,9\u00a0% para o tráfego legítimo',
    ],
  },
  orderInTrack: 2,
  isRecommended: true,
  estimatedMinutes: { study: 25 },
  costBudget: { monthlyUsd: F2_TARGETS.capUsd, enforcement: 'soft', workload: budgetLoad(WORKLOAD) },
  rubric: {
    expectedComponents: ['api_gateway', 'rate_limiter', 'cache_redis', 'app_server'],
    criticalPatterns: [
      'Every path to the app servers goes through the rate limiter',
      'Limiter replicas share one counter per key (atomic increment in a cache)',
      'Excess answered with 429 and Retry-After, not 5xx',
      'Deferrable work goes through a queue to workers',
    ],
    commonMistakes: [
      'Per-server limit instead of a shared one',
      'Read-then-write on the counter (race) instead of atomic increment',
      'No plan for when the counter store is down (fail open vs fail closed)',
      'Fixed window and the burst at the window edge',
      'Answering 500 instead of 429 (clients retry at once)',
      'Retries without backoff or a cap',
    ],
    structuralDepth: 'deep',
    antiPatterns: [
      { code: 'limiter-without-counter', requiredPath: { from: 'rate_limiter', to: 'cache_redis', direct: true }, severity: 'major', messageKey: 'rate_limiter.no_shared_counter' },
      { code: 'limiter-off-path', requiredPath: { from: ['client_web', 'client_mobile'], to: 'app_server', through: 'rate_limiter' }, severity: 'blocker', messageKey: 'rate_limiter.limiter_off_path' },
    ],
    scaleChecklist: {
      en: ['5,000 req/s at base, 20,000 at the ×4 peak: the excess from abusive keys is shed with 429.', '~500 MB of counters (10 million keys × 50 B): memory is easy, one shared number is the hard part.'],
      'pt-BR': ['5.000 req/s de base, 20.000 no pico de 4×: o excedente das chaves abusivas sai com 429.', '~500 MB de contadores (10 milhões de chaves × 50 B): memória é fácil, o difícil é um número só para todos.'],
    },
  },
};

export const F2_MISSION: Mission = {
  id: 'rate-limiter',
  tier: 'F2',
  client: t('Guarda da Cidadela', 'Citadel Guard'),
  kind: t('API que aguenta picos', 'Rate limiter'),
  name: t('Portão da Cidadela', 'Citadel Gate'),
  request: t(
    "A API da Cidadela fica atrás de um portão só. Na abertura da feira a multidão quadruplica em segundos, e parte dela são robôs. Queremos o portão de pé: quem abusa recebe 'volte depois', quem usa direito nem percebe.",
    "The Citadel's API sits behind a single gate. When the fair opens, the crowd quadruples in seconds, and part of it is robots. We want the gate standing: abusers get 'come back later', honest users don't even notice.",
  ),
  teaches: {
    main: t('Descarte de carga: limitar (429) em vez de cair (5xx)', 'Load shedding: limit (429) instead of falling over (5xx)'),
    support: [
      t('Contador compartilhado entre servidores', 'A counter shared across servers'),
      t('Fila que absorve o pico', 'A queue that absorbs the peak'),
      t('SLO e orçamento de erro', 'SLOs and error budgets'),
    ],
  },
  estimate: [
    {
      id: 'peak',
      prompt: t('A base é 5.000 req/s e o pico é 4×. Quanto é o pico?', 'The base is 5,000 req/s and the peak is 4×. What is the peak?'),
      answer: 20_000,
      unit: t('req/s', 'req/s'),
      steps: [t('5.000 × 4 = 20.000 req/s no pico.', '5,000 × 4 = 20,000 req/s at the peak.'), t('A carga da missão é a base; a meta "Segure o pico" testa os 20.000.', 'The mission load is the base; the "Hold the peak" goal tests the 20,000.')],
      feedsWorkload: 'peakMultiplier',
    },
    {
      id: 'replicas',
      prompt: t('Um App Server atende ~2.000 req/s. Quantas réplicas no pico?', 'One App Server handles ~2,000 req/s. How many replicas at the peak?'),
      answer: 10,
      unit: t('réplicas', 'replicas'),
      steps: [
        t('Base: 5.000 ÷ 2.000 ≈ 3 réplicas. Pico: 20.000 ÷ 2.000 = 10.', 'Base: 5,000 ÷ 2,000 ≈ 3 replicas. Peak: 20,000 ÷ 2,000 = 10.'),
        t('Ou você paga 10 réplicas o tempo todo para usar 3, ou limita o abuso e põe na fila o que pode esperar.', 'Either you pay for 10 replicas all the time to use 3, or you limit the abuse and queue what can wait.'),
      ],
      measure: { kind: 'replicas', type: 'app_server' },
    },
    {
      id: 'memory',
      prompt: t('Um contador por chave, ~50 bytes, 10 milhões de chaves. Quanta memória?', 'One counter per key, ~50 bytes, 10 million keys. How much memory?'),
      answer: 500,
      unit: t('MB', 'MB'),
      steps: [
        t('10.000.000 × 50 B = 500 MB.', '10,000,000 × 50 B = 500 MB.'),
        t('Cabe com folga num Cache só; o difícil não é memória, é todo servidor ver o mesmo número.', 'It fits easily in one Cache; the hard part is not memory, it is every server seeing the same number.'),
      ],
      measure: { kind: 'memoryMb', type: 'cache_redis' },
    },
  ],
  workload: WORKLOAD,
  objective: {
    text: t(
      `Na base, 5.000 RPS com p99 ≤ ${F2_TARGETS.p99} ms; no pico de 4×, disponibilidade ≥ 99,9\u00a0% para o legítimo com o App Server abaixo de 100\u00a0%; custo até $${F2_TARGETS.capUsd.toLocaleString('pt-BR')}/mês.`,
      `At base, 5,000 RPS with p99 ≤ ${F2_TARGETS.p99} ms; at the ×4 peak, availability ≥ 99.9% for legitimate traffic with the App Server below 100%; cost up to $${F2_TARGETS.capUsd.toLocaleString('en-US')}/month.`,
    ),
    check: { kind: 'all', of: [withinCap, peakHeld] },
    gauges: [
      { metric: 'capacityFactor', cmp: 'gte', target: 1 },
      { metric: 'p99', cmp: 'lte', target: F2_TARGETS.p99 },
      { metric: 'monthlyCost', cmp: 'lte', target: F2_TARGETS.capUsd },
    ],
  },
  steps: [
    {
      id: 'door',
      title: t('Porta de entrada', 'Front door'),
      howToKnow: t('O cliente fala com um API Gateway.', 'The client talks to an API Gateway.'),
      check: { kind: 'edge', from: CLIENT, to: 'api_gateway' },
      live: { text: t('Clientes ligados a um API Gateway: {value}', 'Clients wired to an API Gateway: {value}') },
      hints: hints(
        t('Por onde a requisição de um mercador entra no seu sistema?', "Where does a merchant's request enter your system?"),
        t('Escola Tráfego: quem fica na borda e confere a chave.', 'The Traffic school: the piece at the edge that checks the key.'),
        t('Cliente → API Gateway; o resto fica atrás dele.', 'Client → API Gateway; everything else sits behind it.'),
        { type: 'api_gateway' },
      ),
    },
    {
      id: 'count',
      title: t('Contar antes de gastar', 'Count before spending'),
      howToKnow: t('Todo caminho até o App Server passa por um Rate Limiter.', 'Every path to the App Server goes through a Rate Limiter.'),
      check: { kind: 'via', from: CLIENT, to: 'app_server', through: 'rate_limiter' },
      live: { text: t('Algum caminho até o App Server pula o Rate Limiter?', 'Does any path to the App Server skip the Rate Limiter?') },
      hints: hints(
        t('Existe algum jeito de chegar ao App Server sem ser contado?', 'Is there any way to reach the App Server without being counted?'),
        t('Procure a seta que liga direto ao App Server sem passar pelo Rate Limiter.', 'Look for the arrow that reaches the App Server without going through the Rate Limiter.'),
        t('Rate Limiter entre o Gateway e o App Server, sem ligação direta por fora.', 'A Rate Limiter between the Gateway and the App Server, with no direct link around it.'),
        { type: 'rate_limiter' },
      ),
    },
    {
      id: 'counter',
      key: true,
      title: t('Contador compartilhado', 'Shared counter'),
      howToKnow: t('Os limitadores (2 ou mais) incrementam o mesmo contador num Cache, por chave.', 'The limiters (2 or more) increment the same counter in a Cache, per key.'),
      check: {
        kind: 'all',
        of: [
          { kind: 'edge', from: 'rate_limiter', to: 'cache_redis' },
          { kind: 'any', of: [{ kind: 'replicas', type: 'rate_limiter', cmp: 'gte', value: 2 }, { kind: 'replicas', type: 'api_gateway', cmp: 'gte', value: 2 }] },
          { kind: 'any', of: [{ kind: 'config', type: 'rate_limiter', field: 'scope', cmp: 'eq', value: 'user' }, { kind: 'config', type: 'rate_limiter', field: 'scope', cmp: 'eq', value: 'ip' }] },
        ],
      },
      live: { text: t('Limitador ligado a um contador e limite por chave?', 'Limiter wired to a counter, with a per-key limit?') },
      hints: hints(
        t('Com dois limitadores, cada um contando sozinho, quantas requisições uma chave consegue fazer?', 'With two limiters, each counting alone, how many requests can one key make?'),
        t('Escola Dados: algo rápido que os dois possam incrementar ao mesmo tempo. E em Configurar, o limite é por quem?', 'The Data school: something fast both can increment at the same time. And in Configure, who is the limit for?'),
        t('Todos os limitadores incrementam o mesmo contador por chave num Cache; o número é um só.', 'Every limiter increments the same per-key counter in a Cache; there is one number.'),
        { type: 'cache_redis' },
      ),
    },
    {
      id: 'peak',
      title: t('Segure o pico', 'Hold the peak'),
      howToKnow: t('No pico de 4×, o excedente dos robôs recebe 429, o App Server fica abaixo de 100\u00a0% e o legítimo tem 99,9\u00a0%.', "At the ×4 peak, the robots' excess gets 429, the App Server stays below 100% and legitimate traffic gets 99.9%."),
      check: peakHeld,
      live: { text: t('Pior uso do App Server na base: {value}', 'App Server peak utilisation at base: {value}'), metric: 'utilization', on: 'app_server' },
      hints: hints(
        t('No pico de 4×, quem passou do limite deveria chegar ao App Server?', 'At the ×4 peak, should whoever went over the limit reach the App Server?'),
        t('Configurar no Rate Limiter: o limite é por chave ou global?', 'Rate Limiter Configure: is the limit per key or global?'),
        t('Com limite por chave, o excesso dos robôs vira 429 antes do App Server; com limite global, o honesto também é recusado.', "With a per-key limit, the robots' excess becomes 429 before the App Server; with a global limit, honest users get refused too."),
        { type: 'rate_limiter' },
      ),
    },
    {
      id: 'queue',
      title: t('O que pode esperar, espera', 'What can wait, waits'),
      howToKnow: t(`Escritas adiáveis vão do App Server a uma fila com Workers, e a fila escoa em até ${F2_TARGETS.queueLagSec} s no pico.`, `Deferrable writes go from the App Server to a queue with Workers, and the queue drains within ${F2_TARGETS.queueLagSec} s at the peak.`),
      check: {
        kind: 'all',
        of: [
          { kind: 'via', from: 'app_server', to: 'worker', through: QUEUE },
          underPeak({ kind: 'metric', metric: 'queueLagSec', on: QUEUE, cmp: 'lte', value: F2_TARGETS.queueLagSec }),
        ],
      },
      live: { text: t('Atraso da fila: {value}', 'Queue lag: {value}'), metric: 'queueLagSec', on: QUEUE },
      hints: hints(
        t('Um extrato pedido agora precisa ficar pronto agora?', 'Does a statement requested now have to be ready now?'),
        t('Escola Mensageria + um Worker.', 'The Messaging school + a Worker.'),
        t('Pedidos que podem esperar vão para uma fila; Workers consomem no ritmo que dá, e o pico vira atraso de segundos, não erro.', 'Requests that can wait go to a queue; Workers consume at the pace they can, and the peak becomes seconds of delay, not errors.'),
        { school: 'messaging' },
      ),
    },
    {
      id: 'budget',
      title: t('Dentro do teto', 'Within the cap'),
      howToKnow: t(`Na base: capacidade de sobra, p99 ≤ ${F2_TARGETS.p99} ms e custo até o teto.`, `At base: spare capacity, p99 ≤ ${F2_TARGETS.p99} ms and cost within the cap.`),
      check: withinCap,
      live: { text: t(`Custo {value} · teto $${F2_TARGETS.capUsd.toLocaleString('pt-BR')}`, `Cost {value} · cap $${F2_TARGETS.capUsd.toLocaleString('en-US')}`), metric: 'monthlyCost' },
      hints: hints(
        t('O que está caro e quase parado na base?', 'What is expensive and nearly idle at base?'),
        t('O Inspetor mostra o uso de cada nó; réplicas abaixo de 30\u00a0% estão sobrando.', 'The Inspector shows each node’s utilisation; replicas below 30% are spare.'),
        t('Dimensione para a base com folga; limite e fila protegem o pico, você não precisa pagar o pico inteiro.', 'Size for the base with headroom; the limit and the queue protect the peak, you do not need to pay for the whole peak.'),
        { nodeFrom: 'bottleneck' },
      ),
    },
  ],
  bonuses: [
    {
      id: 'cheap',
      title: t('Bolsa leve: segura o pico com até 85\u00a0% do teto', 'Light purse: holds the peak at up to 85% of the cap'),
      check: { kind: 'all', of: [peakHeld, { kind: 'metric', metric: 'monthlyCost', cmp: 'lte', value: Math.round(F2_TARGETS.capUsd * 0.85) }] },
    },
    {
      id: 'counter-replica',
      title: t('Contador sem ponto único', 'Counter without a single point of failure'),
      check: { kind: 'all', of: [{ kind: 'has', type: 'cache_redis' }, { kind: 'noFinding', code: 'SPOF', on: 'cache_redis' }] },
    },
    {
      id: 'no-storm',
      title: t('Sem tempestade de retentativas', 'No retry storm'),
      check: {
        kind: 'all',
        of: [
          retryStormGuarded,
          { kind: 'underDisaster', event: 'instance_slow', target: 'app_server', then: { kind: 'metric', metric: 'availability', cmp: 'gte', value: 99.9 } },
        ],
      },
    },
  ],
  references: [
    {
      level: 'bad',
      graphFixture: 'rate-limiter/bad',
      why: t(
        'Aguenta o pico pagando por ele o dia inteiro: 15 App Servers e 7 partições de banco estouram o teto. Robôs são atendidos como clientes, e nada separa abuso de uso honesto.',
        'It holds the peak by paying for it all day: 15 App Servers and 7 database partitions blow the cap. Robots are served like customers, and nothing tells abuse from honest use.',
      ),
      expected: { steps: [], bonuses: [] },
    },
    {
      level: 'ok',
      graphFixture: 'rate-limiter/ok',
      why: t(
        'Conta certo e limita o pico. Mas tudo é síncrono: no pico o extrato disputa o App Server com o pagamento, e o Cache único do contador é ponto único.',
        'It counts right and limits the peak. But everything is synchronous: at the peak a statement fights a payment for the App Server, and the single counter Cache is a single point of failure.',
      ),
      expected: { steps: ['door', 'count', 'counter', 'peak', 'budget'], bonuses: ['cheap'] },
    },
    {
      level: 'great',
      graphFixture: 'rate-limiter/great',
      why: t(
        'No pico, robôs recebem 429, extratos atrasam alguns segundos e o resto passa. Uma réplica do Cache impede que uma queda abra a porteira, e o Gateway tenta no máximo 2 vezes.',
        'At the peak, robots get 429, statements wait a few seconds and everything else goes through. A Cache replica keeps one failure from opening the gate, and the Gateway retries at most twice.',
      ),
      expected: { steps: ['door', 'count', 'counter', 'peak', 'queue', 'budget'], bonuses: ['cheap', 'counter-replica', 'no-storm'] },
    },
  ],
  pitfalls: [
    { text: t('Limite por servidor em vez de global.', 'A per-server limit instead of a shared one.'), trap: { kind: 'all', of: [{ kind: 'has', type: 'rate_limiter' }, { kind: 'not', of: { kind: 'edge', from: 'rate_limiter', to: 'cache_redis' } }] } },
    { text: t('Ler e depois escrever o contador (corrida); o certo é incremento atômico.', 'Reading then writing the counter (a race); the right way is an atomic increment.') },
    { text: t('Não dizer o que fazer quando o Cache cai: falhar aberto deixa o abuso passar, fechado derruba os honestos.', 'Not saying what happens when the Cache is down: failing open lets abuse through, failing closed knocks honest users out.') },
    { text: t('Janela fixa e a rajada na virada do minuto.', 'A fixed window and the burst at the turn of the minute.'), trap: { kind: 'config', type: 'rate_limiter', field: 'algorithm', cmp: 'eq', value: 'fixed_window' } },
    { text: t('Responder 500 em vez de 429: o cliente tenta de novo na hora e piora.', 'Answering 500 instead of 429: the client retries right away and makes it worse.') },
    {
      text: t('Retentativa sem espera nem limite: sem Circuit breaker no Gateway, cada falha vira várias tentativas.', 'Retries with no backoff and no cap: with no Circuit breaker on the Gateway, each failure becomes several attempts.'),
      trap: { kind: 'all', of: [{ kind: 'has', type: 'api_gateway' }, { kind: 'not', of: retryStormGuarded }] },
    },
  ],
  disasters: [
    { event: 'traffic_surge', magnitude: 4, name: t('Abertura da feira', 'The fair opens') },
    { event: 'bot_swarm', magnitude: 4, name: t('Enxame de robôs', 'Robot swarm'), plantInDiagnosis: true },
    { event: 'connection_flap', target: 'cache_redis', name: t('Cofre do contador oscila', 'The counter vault flickers'), plantInDiagnosis: true },
  ],
  followUps: [
    {
      id: 'retry-storm',
      question: t('E se os clientes tentarem de novo na hora?', 'What if clients retry right away?'),
      setup: { event: 'instance_slow', target: 'app_server' },
      check: { kind: 'underDisaster', event: 'instance_slow', target: 'app_server', then: { kind: 'metric', metric: 'availability', cmp: 'gte', value: 99.5 } },
      teaches: t('Espera crescente com variação aleatória e limite de tentativas.', 'Exponential backoff with jitter and a retry cap.'),
    },
    {
      id: 'counter-down',
      question: t('E se o Cache do contador cair de vez?', 'What if the counter Cache goes down for good?'),
      setup: { event: 'instance_crash', target: 'cache_redis' },
      check: { kind: 'underDisaster', event: 'instance_crash', target: 'cache_redis', then: { kind: 'metric', metric: 'availability', cmp: 'gte', value: 99 } },
      teaches: t('Falhar aberto ou fechado: diga nas notas qual e por quê.', 'Fail open or closed: say which in the notes, and why.'),
    },
    {
      id: 'ten-x',
      question: t('E se 10×?', 'What if 10×?'),
      setup: { loadMultiplier: 10 },
      check: { kind: 'atLoad', multiplier: 10, then: underPeak({ kind: 'metric', metric: 'utilization', on: 'app_server', cmp: 'lt', value: 1 }) },
      teaches: t('O limitador escala barato; quem custa é o que está atrás dele.', 'The limiter scales cheaply; what costs money is what sits behind it.'),
    },
  ],
  unlocks: { requires: ['url-shortener'] },
  contract: {
    functional: [{ step: 'counter' }, { step: 'peak' }, { step: 'queue' }, { step: 'count' }],
    nonFunctional: [{ step: 'peak' }, { step: 'counter' }, { step: 'counter' }, { step: 'peak' }],
    decoys: [
      {
        type: 'functional',
        text: t('Fatura mensal de cada cliente por plano', 'Monthly invoice for each customer by plan'),
        why: t(
          'O pedido é segurar o portão. Faturamento é outro produto, com outra carga e outro banco, e não ajuda nenhum pedido a passar.',
          'The ask is keeping the gate standing. Billing is another product, with its own load and database, and it helps no request get through.',
        ),
      },
      {
        type: 'nonFunctional',
        text: t('Guardar o log de cada requisição por 5 anos', 'Keep a log of every request for 5 years'),
        why: t(
          'Ninguém pediu auditoria. 5.000 req/s por 5 anos dá uns 790 bilhões de linhas só para registrar acesso, e a conta passa do teto.',
          'Nobody asked for an audit trail. 5,000 req/s for 5 years is about 790 billion rows just to log access, and the bill blows past the cap.',
        ),
      },
    ],
  },
  problem: F2_PROBLEM,
};

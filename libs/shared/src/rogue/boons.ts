import type { CurseId, RogueAxis } from './curses';
import type { Pred } from './prereq';

export type BoonId =
  | 'coffee' | 'pre_scale' | 'autoscaling' | 'backpressure'
  | 'right_index' | 'warm_cache'
  | 'feature_flag' | 'canary' | 'circuit_breaker_boon'
  | 'rollback' | 'runbook' | 'postmortem'
  | 'pair_programming' | 'staff_oncall' | 'calm_oncall' | 'friday_freeze'
  | 'rubber_duck' | 'accepted_answer'
  | 'spot_instances' | 'cloud_credits';

export type BoonFamily = 'capacity' | 'data' | 'traffic' | 'incident' | 'team' | 'vision' | 'economy';
export type BoonRarity = 'common' | 'rare' | 'legendary';
export type BoonDuration = { kind: 'instant' } | { kind: 'waves'; n: number } | { kind: 'run' } | { kind: 'nextOffer' };
export type BoonUseful = 'wave' | 'delayed' | 'risk' | 'forecast' | 'integrity' | 'offer' | 'rune' | 'purse';

export interface BoonDef {
  id: BoonId;
  family: BoonFamily;
  rarity: BoonRarity;
  minRound: number;
  duration: BoonDuration;
  charges?: number;
  prereq: Pred;
  useful: BoonUseful;
  /** Curses it works against (relevance × 1.5). */
  counters?: readonly CurseId[];
  scope: 'global' | 'targeted';
  /** Capacity or load boon held to the strength cap by the governor; `multiNode` uses the tighter cap. */
  governed?: { multiNode: boolean };
  namePt: string;
  nameEn: string;
  textPt: string;
  textEn: string;
  lessonPt: string;
  lessonEn: string;
  /** What it moves in the system (the card's "mexe em" tag). */
  hits: RogueAxis;
}

const BIG_STRIKES: readonly CurseId[] = ['az_outage', 'region_outage'];
export const ERROR_CURSES: readonly CurseId[] = ['poison_message', 'flaky_link', 'primary_failover', 'disk_corruption'];
const QUEUES = { type: ['message_queue', 'kafka', 'pub_sub'] } as const;
export const SPOT_FLEET = { type: ['app_server', 'microservice'] } as const;

export const BOONS: readonly BoonDef[] = [
  {
    id: 'coffee', family: 'capacity', rarity: 'common', minRound: 3, duration: { kind: 'waves', n: 2 }, useful: 'wave', scope: 'global', governed: { multiNode: true },
    prereq: { has: { role: 'compute' } }, counters: ['noisy_neighbor', 'crash_compute', 'memory_leak'],
    namePt: 'Café', nameEn: 'Coffee',
    textPt: 'Computação rende 15\u00a0% mais por 2 ondas.', textEn: 'Compute nodes do 15% more for 2 waves.',
    lessonPt: 'Capacidade extra ajuda até o gargalo mudar de lugar: depois dele, o resto do sistema decide.', lessonEn: 'Extra capacity helps until the bottleneck moves: after that, the rest of the system decides.',
    hits: 'capacity',
  },
  {
    id: 'pre_scale', family: 'capacity', rarity: 'common', minRound: 3, duration: { kind: 'waves', n: 1 }, useful: 'wave', scope: 'global', governed: { multiNode: true },
    prereq: { all: [{ has: { role: 'compute', replicasMin: 2 } }, { has: { type: 'load_balancer' } }] }, counters: ['traffic_surge', 'bot_swarm'],
    namePt: 'Pré-escala', nameEn: 'Pre-scale',
    textPt: 'Sobe a frota inteira antes do pico: +20\u00a0% em tudo que não é banco por 1 onda, custando 15\u00a0% mais.', textEn: 'Scale the whole fleet before the peak: +20% on everything but the databases for 1 wave, at 15% more cost.',
    lessonPt: 'Escalar antes de um pico conhecido custa dinheiro; escalar depois custa disponibilidade.', lessonEn: 'Scaling before a known peak costs money; scaling after it costs availability.',
    hits: 'capacity',
  },
  {
    id: 'autoscaling', family: 'capacity', rarity: 'rare', minRound: 3, duration: { kind: 'waves', n: 3 }, useful: 'delayed', scope: 'global', governed: { multiNode: true },
    prereq: { all: [{ has: { role: 'compute' } }, { has: { type: 'load_balancer' } }] }, counters: ['noisy_neighbor'],
    namePt: 'Autoscaling', nameEn: 'Autoscaling',
    textPt: 'A frota cresce onde esquenta, mas instância nova leva de 1 a 3 minutos para entrar: nada na primeira onda; nas duas seguintes, +20\u00a0% nos nós de computação acima de 70\u00a0%, pagando por isso.', textEn: 'The fleet grows where it runs hot, but a new instance takes 1 to 3 minutes to come in: nothing on the first wave; on the next two, +20% on compute nodes above 70%, and you pay for it.',
    lessonPt: 'Autoscaling segue carga sustentada com minutos de atraso; pico de 20 segundos passa antes de a instância subir. Para pico, folga ou pré-escala.', lessonEn: 'Autoscaling follows sustained load minutes late; a 20-second spike is over before the instance is up. For spikes, headroom or pre-scaling.',
    hits: 'capacity',
  },
  {
    id: 'backpressure', family: 'capacity', rarity: 'common', minRound: 3, duration: { kind: 'waves', n: 2 }, useful: 'wave', scope: 'global',
    prereq: { downstreamOf: QUEUES, target: { type: 'worker' } }, counters: ['consumer_stall', 'poison_message'],
    namePt: 'Contrapressão', nameEn: 'Backpressure',
    textPt: 'Por 2 ondas as filas ganham limite de profundidade: o que o consumidor não dá conta volta ao produtor como 429 e a fila para de crescer. Ninguém consome mais rápido por isso.', textEn: 'For 2 waves the queues get a depth limit: what the consumer cannot take goes back to the producer as 429 and the queue stops growing. Nobody consumes any faster for it.',
    lessonPt: 'Contrapressão não acelera o consumidor: ela freia o produtor, para a fila não crescer sem fim nem derrubar quem consome.', lessonEn: 'Backpressure does not speed up the consumer: it slows the producer, so the queue neither grows forever nor takes the consumer down.',
    hits: 'limit',
  },
  {
    id: 'right_index', family: 'data', rarity: 'rare', minRound: 3, duration: { kind: 'waves', n: 3 }, useful: 'wave', scope: 'global', governed: { multiNode: false },
    prereq: { has: { type: 'sql_db' } }, counters: ['missing_index', 'iops_ceiling'],
    namePt: 'Índice certeiro', nameEn: 'The right index',
    textPt: 'Consultas do SQL ficam 25\u00a0% mais rápidas por 3 ondas.', textEn: 'SQL queries get 25% faster for 3 waves.',
    lessonPt: 'Um índice certo vale mais que mais hardware, e é o primeiro lugar a olhar quando o banco esquenta.', lessonEn: 'The right index beats more hardware, and it is the first place to look when the database runs hot.',
    hits: 'capacity',
  },
  {
    id: 'warm_cache', family: 'data', rarity: 'common', minRound: 3, duration: { kind: 'waves', n: 2 }, useful: 'wave', scope: 'global', governed: { multiNode: false },
    prereq: { onPath: { type: 'cache_redis', config: { kind: 'cache', hitRateMax: 95 } }, path: 'read' }, counters: ['eviction_storm'],
    namePt: 'Cache quente', nameEn: 'Warm cache',
    textPt: 'O cache erra 25\u00a0% menos por 2 ondas.', textEn: 'The cache misses 25% less for 2 waves.',
    lessonPt: 'Cache quente reduz leitura no banco, mas não salva quem está preso nas escritas, nem um cache que esfriou de vez.', lessonEn: 'A warm cache cuts database reads, but it cannot save a write-bound database or a cache gone cold.',
    hits: 'load',
  },
  {
    id: 'feature_flag', family: 'traffic', rarity: 'common', minRound: 3, duration: { kind: 'waves', n: 2 }, useful: 'wave', scope: 'global', governed: { multiNode: true },
    prereq: { round: { min: 3 } }, counters: ['traffic_surge', 'bot_swarm'],
    namePt: 'Feature flag', nameEn: 'Feature flag',
    textPt: 'Desliga a feature mais pesada: 13\u00a0% menos carga por 2 ondas.', textEn: 'Turns off the heaviest feature: 13% less load for 2 waves.',
    lessonPt: 'Degradar com elegância: perder um recurso secundário é melhor que derrubar o principal.', lessonEn: 'Degrade gracefully: losing a secondary feature beats taking down the main one.',
    hits: 'load',
  },
  {
    id: 'canary', family: 'traffic', rarity: 'rare', minRound: 3, duration: { kind: 'waves', n: 1 }, useful: 'wave', scope: 'global',
    prereq: { all: [{ curseActive: { timing: 'strike', notIds: BIG_STRIKES } }, { has: { type: 'load_balancer' } }] },
    namePt: 'Canary', nameEn: 'Canary',
    textPt: 'O próximo golpe acerta só um quarto do tráfego.', textEn: 'The next strike hits only a quarter of the traffic.',
    lessonPt: 'Liberar para poucos primeiro limita o raio de explosão de qualquer problema.', lessonEn: 'Releasing to a few first limits the blast radius of any problem.',
    hits: 'failure',
  },
  {
    id: 'circuit_breaker_boon', family: 'traffic', rarity: 'common', minRound: 3, duration: { kind: 'waves', n: 2 }, useful: 'wave', scope: 'global',
    prereq: { all: [{ any: [{ has: { type: 'api_gateway', config: { kind: 'api_gateway', retryMaxMin: 2 } } }, { curseActive: { ids: ['retry_storm', 'flaky_link'] } }] }, { relicNot: 'circuit_breaker' }] },
    counters: ['retry_storm', 'flaky_link'],
    namePt: 'Circuit breaker', nameEn: 'Circuit breaker',
    textPt: 'Por 2 ondas o gateway falha rápido em vez de insistir: no máximo 1 retry dentro de 10\u00a0% de orçamento. Falha só vira sucesso onde há cache de fallback na leitura.', textEn: 'For 2 waves the gateway fails fast instead of insisting: at most 1 retry within a 10% budget. A failure only becomes a success where a fallback cache serves the read.',
    lessonPt: 'Disjuntor não conserta a dependência: troca falha lenta por falha rápida e dá folga para ela se recuperar. Sucesso, só com fallback.', lessonEn: 'A breaker does not fix the dependency: it trades slow failure for fast failure and gives it room to recover. Success takes a fallback.',
    hits: 'failure',
  },
  {
    id: 'rollback', family: 'incident', rarity: 'rare', minRound: 3, duration: { kind: 'waves', n: 2 }, charges: 1, useful: 'risk', scope: 'global',
    prereq: { always: true },
    namePt: 'Rollback', nameEn: 'Rollback',
    textPt: 'A próxima onda Ferida tira até 25 a menos de Integridade. Os pontos dela continuam pela metade.', textEn: 'The next Wounded wave takes up to 25 less Integrity. Its points are still halved.',
    lessonPt: 'Poder voltar rápido limita o estrago, mas não apaga o incidente nem o que ele custou.', lessonEn: 'Rolling back fast limits the damage, but it does not erase the incident or its cost.',
    hits: 'integrity',
  },
  {
    id: 'runbook', family: 'incident', rarity: 'common', minRound: 3, duration: { kind: 'waves', n: 1 }, useful: 'wave', scope: 'global',
    prereq: { curseActive: { timing: 'strike', notIds: BIG_STRIKES } },
    namePt: 'Runbook', nameEn: 'Runbook',
    textPt: 'Golpes da próxima onda duram 12 s em vez de 20 s.', textEn: 'Strikes in the next wave last 12 s instead of 20 s.',
    lessonPt: 'Procedimento escrito antes do incidente corta o tempo de mitigação.', lessonEn: 'A procedure written before the incident cuts the time to mitigate.',
    hits: 'failure',
  },
  {
    id: 'postmortem', family: 'incident', rarity: 'legendary', minRound: 5, duration: { kind: 'waves', n: 2 }, useful: 'wave', scope: 'targeted',
    prereq: { curseActive: { notIds: BIG_STRIKES } },
    namePt: 'Post-mortem sem culpa', nameEn: 'Blameless post-mortem',
    textPt: 'A maldição mais forte perde um grau por 2 ondas. O Juramento continua.', textEn: 'The strongest curse drops one tier for 2 waves. The Oath still holds.',
    lessonPt: 'Quem aprende com o incidente sem caçar culpado reduz a chance de ele voltar igual.', lessonEn: 'Learning from an incident without hunting for blame makes it less likely to come back the same way.',
    hits: 'failure',
  },
  {
    id: 'pair_programming', family: 'team', rarity: 'common', minRound: 3, duration: { kind: 'waves', n: 2 }, useful: 'wave', scope: 'global',
    prereq: { curseActive: { effect: 'error' } }, counters: ERROR_CURSES,
    namePt: 'Pair programming', nameEn: 'Pair programming',
    textPt: 'Erros causados por maldições caem um terço por 2 ondas.', textEn: 'Errors caused by curses drop by a third for 2 waves.',
    lessonPt: 'Dois olhos pegam o defeito antes da produção; qualidade também é confiabilidade.', lessonEn: 'Two pairs of eyes catch the bug before production; quality is reliability too.',
    hits: 'failure',
  },
  {
    id: 'staff_oncall', family: 'team', rarity: 'legendary', minRound: 5, duration: { kind: 'waves', n: 2 }, useful: 'wave', scope: 'targeted', governed: { multiNode: false },
    prereq: { always: true },
    namePt: 'Staff de plantão', nameEn: 'Staff engineer on call',
    textPt: 'Alguém experiente ataca o seu gargalo: +40\u00a0% no nó mais carregado por 2 ondas.', textEn: 'Someone senior goes after your bottleneck: +40% on the busiest node for 2 waves.',
    lessonPt: 'Melhorar fora do gargalo não muda nada; o ganho está em achar o nó que limita o sistema.', lessonEn: 'Improving outside the bottleneck changes nothing; the gain is in finding the node that limits the system.',
    hits: 'capacity',
  },
  {
    id: 'calm_oncall', family: 'team', rarity: 'common', minRound: 3, duration: { kind: 'instant' }, useful: 'integrity', scope: 'global',
    prereq: { integrityBelow: 10 },
    namePt: 'Plantão tranquilo', nameEn: 'Quiet on-call',
    textPt: '+15 de Integridade agora.', textEn: '+15 Integrity now.',
    lessonPt: 'Plantão sustentável é parte da confiabilidade: time esgotado erra mais.', lessonEn: 'Sustainable on-call is part of reliability: an exhausted team makes more mistakes.',
    hits: 'integrity',
  },
  {
    id: 'friday_freeze', family: 'team', rarity: 'common', minRound: 3, duration: { kind: 'nextOffer' }, useful: 'offer', scope: 'global',
    prereq: { nextOfferHasDangerMin: 4 },
    namePt: 'Sexta sem deploy', nameEn: 'No-deploy Friday',
    textPt: 'A próxima Encruzilhada não traz catástrofe (perigo 4 ou mais).', textEn: 'The next Crossroads brings no catastrophe (danger 4 or more).',
    lessonPt: 'Congelar mudanças antes de um período crítico troca velocidade por previsibilidade.', lessonEn: 'Freezing changes before a critical period trades speed for predictability.',
    hits: 'offer',
  },
  {
    id: 'rubber_duck', family: 'vision', rarity: 'common', minRound: 3, duration: { kind: 'waves', n: 1 }, useful: 'forecast', scope: 'global',
    prereq: { always: true },
    namePt: 'Pato de borracha', nameEn: 'Rubber duck',
    textPt: 'Mostra qual nó vai ceder na próxima onda, e em que segundo.', textEn: 'Shows which node will give way in the next wave, and at which second.',
    lessonPt: 'Explicar o problema em voz alta faz o gargalo aparecer antes de qualquer correção.', lessonEn: 'Explaining the problem out loud makes the bottleneck show up before any fix.',
    hits: 'forecast',
  },
  {
    id: 'accepted_answer', family: 'vision', rarity: 'rare', minRound: 3, duration: { kind: 'instant' }, useful: 'rune', scope: 'global',
    prereq: { all: [{ lockedTypeForFinding: true }, { curseNot: 'vendor_freeze' }] },
    namePt: 'Resposta aceita', nameEn: 'Accepted answer',
    textPt: 'Alguém já resolveu isso: ganha a Runa do tipo que resolve o seu achado.', textEn: 'Someone already solved this: you get the Rune for the type that fixes your finding.',
    lessonPt: 'Problemas clássicos têm solução conhecida; reconhecer o padrão poupa reinventar.', lessonEn: 'Classic problems have known solutions; recognizing the pattern saves reinventing it.',
    hits: 'grimoire',
  },
  {
    id: 'spot_instances', family: 'economy', rarity: 'common', minRound: 3, duration: { kind: 'run' }, useful: 'purse', scope: 'global',
    prereq: { all: [{ purseUseMin: 0.6 }, { has: { ...SPOT_FLEET, replicasMin: 2 } }] },
    namePt: 'Instâncias spot', nameEn: 'Spot instances',
    textPt: 'Até o fim da corrida, App Servers e Microsserviços com 2 ou mais réplicas custam 60\u00a0% menos, e a nuvem toma de volta uma instância de cada um por vez: a capacidade deles fica em (n − 1)/n.', textEn: 'Until the end of the run, App Servers and Microservices with 2 or more replicas cost 60% less, and the cloud takes back one instance of each at a time: their capacity stays at (n − 1)/n.',
    lessonPt: 'Spot é barato porque pode ser tomado com dois minutos de aviso: serve para carga sem estado com folga para perder uma instância.', lessonEn: 'Spot is cheap because it can be reclaimed on two minutes of notice: it suits stateless load with headroom to lose an instance.',
    hits: 'cost',
  },
  {
    id: 'cloud_credits', family: 'economy', rarity: 'common', minRound: 3, duration: { kind: 'waves', n: 2 }, useful: 'purse', scope: 'global',
    prereq: { purseUseMin: 0.8 }, counters: ['cfo_audit'],
    namePt: 'Créditos de nuvem', nameEn: 'Cloud credits',
    textPt: 'O teto de custo sobe 12\u00a0% por 2 ondas.', textEn: 'The cost ceiling rises 12% for 2 waves.',
    lessonPt: 'Crédito promocional compra tempo para otimizar, não substitui otimizar.', lessonEn: 'Promo credits buy time to optimize; they do not replace optimizing.',
    hits: 'cost',
  },
];

const BY_ID = new Map(BOONS.map((b) => [b.id, b]));

export function getBoon(id: string): BoonDef | undefined {
  return BY_ID.get(id as BoonId);
}

/** Boons with a duration that count toward the two-at-once limit (Vision only shows information). */
export function countsAsTimed(def: BoonDef): boolean {
  return (def.duration.kind === 'waves' || def.duration.kind === 'run') && def.family !== 'vision';
}

import type { NodeFilter, Pred } from './prereq';

export type CurseId =
  | 'crash_compute' | 'noisy_neighbor' | 'zombie_instance' | 'memory_leak' | 'cold_start' | 'reconnect_storm'
  | 'replica_lag' | 'primary_failover' | 'hot_key' | 'iops_ceiling' | 'write_burst' | 'missing_index' | 'disk_corruption'
  | 'cache_stampede' | 'eviction_storm' | 'cdn_purge' | 'cache_node_loss'
  | 'traffic_surge' | 'bot_swarm' | 'bad_peering' | 'flaky_link' | 'healthcheck_off' | 'retry_storm' | 'az_outage' | 'region_outage'
  | 'consumer_stall' | 'poison_message' | 'broker_amnesia'
  | 'cfo_audit' | 'sla_contract' | 'latency_slo' | 'vendor_freeze';

export type CurseFamily = 'compute' | 'data' | 'cache_edge' | 'network' | 'messaging' | 'business';
export type Rarity = 'common' | 'magic' | 'rare' | 'unique';
export type CurseTiming = 'persistent' | 'strike' | 'progressive';
export type Tier = 1 | 2 | 3;

export interface CursePrereq {
  /** Held by the Juramento: while the curse is active, the sealed drawing must keep satisfying it. */
  anchor: Pred;
  /** Run conditions to be offered (round, purse, Grimório); never held by the Juramento. */
  when?: Pred;
  /** Fixable gap: once it stops holding, the effect falls to its mitigation and the curse is not offered. */
  gap?: Pred;
  /** Nodes the curse may hit, a subset of the anchor. */
  targetSel?: NodeFilter & { path?: 'read' | 'write' };
}

export interface CurseDef {
  id: CurseId;
  family: CurseFamily;
  rarity: Rarity;
  danger: 1 | 2 | 3 | 4 | 5;
  timing: CurseTiming;
  /** Strike length per tier, in simulated seconds. */
  strikeSeconds?: readonly [number, number, number];
  maxTier: Tier;
  /** First round whose end may offer it. */
  minRound: number;
  prereq: CursePrereq;
  /** Adds failures (errors) at a node: what Pair programming softens. */
  errorEffect?: boolean;
  /** Leaves on its own after this many rounds (Fornecedor exclusivo: one cycle). */
  expiresAfterRounds?: number;
  namePt: string;
  nameEn: string;
  effectPt: string;
  effectEn: string;
  counterPt: string;
  counterEn: string;
}

const COMPUTE: NodeFilter = { type: ['app_server', 'microservice', 'auth_service', 'websocket_gateway'] };
const STORE: NodeFilter = { type: ['sql_db', 'nosql_db', 'object_storage', 'search_engine'] };
const DATABASE: NodeFilter = { type: ['sql_db', 'nosql_db'] };
const SIZED_COMPUTE: NodeFilter = { type: ['app_server', 'microservice'] };
const SQL_REPLICATED: NodeFilter = { type: 'sql_db', config: { kind: 'sql_db', replicationFactorMin: 2 } };
const WORKER_AFTER_QUEUE: Pred = { downstreamOf: { type: ['message_queue', 'kafka', 'pub_sub'] }, target: { type: 'worker' } };
const ALWAYS: Pred = { always: true };

/** A zone outage always takes the same share of a fleet spread over 3 zones; a worse one only lasts longer. */
export const AZ_OUTAGE_SECONDS: readonly [number, number, number] = [10, 20, 40];

export const UNIVERSAL_CURSES: readonly CurseId[] = ['traffic_surge', 'bad_peering', 'latency_slo', 'cfo_audit'];

export const CURSES: readonly CurseDef[] = [
  {
    id: 'crash_compute', family: 'compute', rarity: 'common', danger: 1, timing: 'strike', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: COMPUTE }, targetSel: COMPUTE },
    namePt: 'Queda de instância', nameEn: 'Instance crash',
    effectPt: 'Uma instância do alvo cai por 20 s (grau II: duas; grau III: três).', effectEn: 'One instance of the target dies for 20 s (tier II: two; tier III: three).',
    counterPt: '3 ou mais réplicas e Load Balancer com health check.', counterEn: '3+ replicas and a Load Balancer with health check.',
  },
  {
    id: 'noisy_neighbor', family: 'compute', rarity: 'common', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: COMPUTE }, targetSel: COMPUTE },
    namePt: 'Vizinho barulhento', nameEn: 'Noisy neighbor',
    effectPt: 'O alvo perde CPU: grau I 75 % da capacidade e serviço 1,5×; grau II 50 % e 2×.', effectEn: 'The target loses CPU: tier I 75% capacity and 1.5× service time; tier II 50% and 2×.',
    counterPt: 'Folga de réplicas (headroom ≥ 1,5).', counterEn: 'Replica headroom (≥ 1.5).',
  },
  {
    id: 'zombie_instance', family: 'compute', rarity: 'magic', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: { all: [{ has: { ...COMPUTE, replicasMin: 2 } }, { has: { type: 'load_balancer' } }] }, targetSel: { ...COMPUTE, replicasMin: 2 } },
    namePt: 'Instância zumbi', nameEn: 'Zombie instance',
    effectPt: 'Uma instância do alvo responde devagar e continua recebendo tráfego.', effectEn: 'One instance of the target answers slowly and keeps getting traffic.',
    counterPt: 'Load Balancer com least_conn e mais réplicas.', counterEn: 'Load Balancer with least_conn and more replicas.',
  },
  {
    id: 'memory_leak', family: 'compute', rarity: 'magic', danger: 2, timing: 'progressive', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: SIZED_COMPUTE }, gap: { has: { ...SIZED_COMPUTE, config: { kind: 'compute', oomGuard: false } } }, targetSel: SIZED_COMPUTE },
    namePt: 'Vazamento de memória', nameEn: 'Memory leak',
    effectPt: 'A memória do alvo sobe em serra até o OOM: no 2º terço da onda o GC deixa tudo 1,5× / 2× / 2,5× mais lento; no 3º, o kernel mata 2 / 3 / 4 instâncias e ninguém as traz de volta. Com limite de memória e liveness, reinicia uma por vez: perde 1/n por 20 s.', effectEn: 'Target memory climbs in a sawtooth up to the OOM: in the 2nd third of the wave GC makes it 1.5× / 2× / 2.5× slower; in the 3rd, the kernel kills 2 / 3 / 4 instances and nothing brings them back. With a memory limit and a liveness probe it restarts one at a time: 1/n lost for 20 s.',
    counterPt: 'Limite de memória + liveness probe + réplicas (fecha a lacuna). Ser sem estado não segura vazamento.', counterEn: 'Memory limit + liveness probe + replicas (closes the gap). Being stateless does not stop a leak.',
  },
  {
    id: 'cold_start', family: 'compute', rarity: 'common', danger: 1, timing: 'strike', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: { type: 'serverless' } }, targetSel: { type: 'serverless' } },
    namePt: 'Partida a frio', nameEn: 'Cold start',
    effectPt: 'O serverless alvo fica 4× mais lento por 20 s.', effectEn: 'The target serverless gets 4× slower for 20 s.',
    counterPt: 'Fila ou cache na frente; relíquia Pool aquecido.', counterEn: 'A queue or cache in front; Warm pool relic.',
  },
  {
    id: 'reconnect_storm', family: 'compute', rarity: 'magic', danger: 2, timing: 'strike', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: { type: 'websocket_gateway' } }, gap: { has: { type: 'websocket_gateway', config: { kind: 'ws', reconnectBackoff: false } } }, targetSel: { type: 'websocket_gateway' } },
    namePt: 'Tempestade de reconexões', nameEn: 'Reconnect storm',
    effectPt: 'Todos os clientes reconectam juntos: os handshakes derrubam o gateway alvo para 40 % da capacidade por 20 s (grau II). Com backoff e limite de handshakes, só para 90 %.', effectEn: 'Every client reconnects at once: handshakes drop the target gateway to 40% capacity for 20 s (tier II). With backoff and a handshake limit, only to 90%.',
    counterPt: 'Backoff exponencial com jitter no cliente + limite de handshakes por segundo (fecha a lacuna); réplicas.', counterEn: 'Exponential backoff with jitter on the client + a handshakes-per-second limit (closes the gap); replicas.',
  },
  {
    id: 'replica_lag', family: 'data', rarity: 'magic', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: SQL_REPLICATED }, gap: { has: { type: 'sql_db', config: { kind: 'sql_db', replicationFactorMin: 2, readYourWrites: false } } }, targetSel: SQL_REPLICATED },
    namePt: 'Réplica atrasada', nameEn: 'Replica lag',
    effectPt: 'As réplicas do alvo ficam para trás: 10 % / 25 % / 50 % das leituras nelas devolvem dado velho. É consistência, não erro: a disponibilidade não cai, mas leitura velha acima de 1 % fere a onda.', effectEn: 'The target replicas fall behind: 10% / 25% / 50% of the reads on them return old data. That is consistency, not an error: availability does not drop, but stale reads above 1% wound the wave.',
    counterPt: 'Read-your-writes: quem acabou de escrever lê do primário (fecha a lacuna, e o primário recebe mais leitura).', counterEn: 'Read-your-writes: whoever just wrote reads from the primary (closes the gap, and the primary takes more reads).',
  },
  {
    id: 'primary_failover', family: 'data', rarity: 'rare', danger: 3, timing: 'strike', strikeSeconds: [10, 20, 40], maxTier: 3, minRound: 2, errorEffect: true,
    prereq: { anchor: { has: SQL_REPLICATED }, targetSel: SQL_REPLICATED },
    namePt: 'Failover do primário', nameEn: 'Primary failover',
    effectPt: 'Eleição de primário: escritas falham por 10 / 20 / 40 s; leituras seguem.', effectEn: 'Primary election: writes fail for 10 / 20 / 40 s; reads keep going.',
    counterPt: 'Fila no caminho de escrita.', counterEn: 'A queue on the write path.',
  },
  {
    id: 'hot_key', family: 'data', rarity: 'magic', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: { type: ['sql_db', 'nosql_db'], config: { kind: 'shards', min: 2 } } }, targetSel: { type: ['sql_db', 'nosql_db'], config: { kind: 'shards', min: 2 } } },
    namePt: 'Chave quente', nameEn: 'Hot key',
    effectPt: 'Uma chave concentra o tráfego: skew +20 / +40 / +60 no alvo.', effectEn: 'One key draws the traffic: skew +20 / +40 / +60 on the target.',
    counterPt: 'Cache na frente; chave de partição melhor.', counterEn: 'A cache in front; a better partition key.',
  },
  {
    id: 'iops_ceiling', family: 'data', rarity: 'rare', danger: 3, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: STORE }, targetSel: STORE },
    namePt: 'Teto de IOPS', nameEn: 'IOPS ceiling',
    effectPt: 'O disco do alvo satura: menos capacidade e serviço mais lento.', effectEn: 'The target disk saturates: less capacity and slower service.',
    counterPt: 'Mais shards ou réplicas; cache.', counterEn: 'More shards or replicas; a cache.',
  },
  {
    id: 'write_burst', family: 'data', rarity: 'magic', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: { onPath: STORE, path: 'write' }, when: { workload: { writeShareMin: 0.1 } } },
    namePt: 'Rajada de escrita', nameEn: 'Write burst',
    effectPt: 'A parte de escritas sobe 10 / 20 / 30 pontos percentuais.', effectEn: 'The write share rises 10 / 20 / 30 percentage points.',
    counterPt: 'Fila com workers; shards.', counterEn: 'A queue with workers; shards.',
  },
  {
    id: 'missing_index', family: 'data', rarity: 'common', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: { type: 'sql_db' } }, targetSel: { type: 'sql_db' } },
    namePt: 'Índice esquecido', nameEn: 'Missing index',
    effectPt: 'Consultas do SQL alvo ficam 2× / 3× / 4× mais caras (na vida real é pior).', effectEn: 'Queries on the target SQL cost 2× / 3× / 4× (worse in real life).',
    counterPt: 'Cache; réplicas de leitura.', counterEn: 'A cache; read replicas.',
  },
  {
    id: 'disk_corruption', family: 'data', rarity: 'magic', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2, errorEffect: true,
    prereq: {
      anchor: { has: DATABASE },
      gap: { has: { ...DATABASE, config: { kind: 'store', backupPitr: false } } },
      targetSel: DATABASE,
    },
    namePt: 'Corrupção silenciosa', nameEn: 'Silent corruption',
    effectPt: 'Páginas corrompidas no alvo: 4 % / 8 % / 12 % das requisições falham, e as réplicas copiam o estrago. Com checksums e backup/PITR, 0,1 %.', effectEn: 'Corrupted pages at the target: 4% / 8% / 12% of requests fail, and the replicas copy the damage. With checksums and backup/PITR, 0.1%.',
    counterPt: 'Checksums + backup com PITR (fecha a lacuna). Replicação não ajuda: ela propaga a corrupção.', counterEn: 'Checksums + backups with PITR (closes the gap). Replication does not help: it spreads the corruption.',
  },
  {
    id: 'cache_stampede', family: 'cache_edge', rarity: 'rare', danger: 3, timing: 'strike', maxTier: 3, minRound: 2,
    prereq: { anchor: { onPath: { type: 'cache_redis' }, path: 'read' }, targetSel: { type: 'cache_redis', path: 'read' } },
    namePt: 'Avalanche no cache', nameEn: 'Cache stampede',
    effectPt: 'O cache alvo esvazia por 20 s e as leituras caem no banco.', effectEn: 'The target cache empties for 20 s and reads fall on the database.',
    counterPt: 'Folga no banco; relíquia Coalescência.', counterEn: 'Database headroom; Request coalescing relic.',
  },
  {
    id: 'eviction_storm', family: 'cache_edge', rarity: 'common', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: { type: 'cache_redis' } }, targetSel: { type: 'cache_redis' } },
    namePt: 'Tempestade de eviction', nameEn: 'Eviction storm',
    effectPt: 'O hit rate do cache alvo cai para 85 % / 70 % / 50 % do que era.', effectEn: 'The target cache hit rate drops to 85% / 70% / 50% of what it was.',
    counterPt: 'Mais memória no cache; folga no banco.', counterEn: 'More cache memory; database headroom.',
  },
  {
    id: 'cdn_purge', family: 'cache_edge', rarity: 'magic', danger: 2, timing: 'strike', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: { type: 'cdn' } }, targetSel: { type: 'cdn' } },
    namePt: 'Purge global do CDN', nameEn: 'Global CDN purge',
    effectPt: 'O CDN alvo esvazia por 20 s.', effectEn: 'The target CDN empties for 20 s.',
    counterPt: 'Origem com folga; cache na origem.', counterEn: 'Origin headroom; a cache at the origin.',
  },
  {
    id: 'cache_node_loss', family: 'cache_edge', rarity: 'rare', danger: 3, timing: 'strike', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: { type: 'cache_redis' } }, targetSel: { type: 'cache_redis' } },
    namePt: 'Nó de cache perdido', nameEn: 'Cache node lost',
    effectPt: 'Uma instância do cache alvo cai por 20 s; com uma só, as leituras vão ao banco.', effectEn: 'One instance of the target cache dies for 20 s; with only one, reads go to the database.',
    counterPt: 'Cache com 2 ou mais réplicas.', counterEn: 'A cache with 2+ replicas.',
  },
  {
    id: 'traffic_surge', family: 'network', rarity: 'common', danger: 2, timing: 'strike', maxTier: 3, minRound: 2,
    prereq: { anchor: ALWAYS },
    namePt: 'Viralizou', nameEn: 'Gone viral',
    effectPt: 'A carga sobe 1,5× / 2× / 3× por 20 s.', effectEn: 'Load rises 1.5× / 2× / 3× for 20 s.',
    counterPt: 'Folga de capacidade; rate limiter.', counterEn: 'Capacity headroom; a rate limiter.',
  },
  {
    id: 'bot_swarm', family: 'network', rarity: 'magic', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: {
      anchor: { has: { role: 'source' } },
      gap: { not: { any: [{ has: { type: 'rate_limiter' } }, { has: { type: 'waf' } }] } },
    },
    namePt: 'Enxame de bots', nameEn: 'Bot swarm',
    effectPt: 'Bots somam 50 % de carga abusiva; com rate limiter ou WAF, só 10 %.', effectEn: 'Bots add 50% abusive load; with a rate limiter or WAF, only 10%.',
    counterPt: 'Rate limiter por chave ou WAF (fecha a lacuna).', counterEn: 'A per-key rate limiter or WAF (closes the gap).',
  },
  {
    id: 'bad_peering', family: 'network', rarity: 'common', danger: 1, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: ALWAYS },
    namePt: 'Peering ruim', nameEn: 'Bad peering',
    effectPt: '+80 / +200 / +320 ms em cada ida e volta.', effectEn: '+80 / +200 / +320 ms on every round trip.',
    counterPt: 'CDN na borda.', counterEn: 'A CDN at the edge.',
  },
  {
    id: 'flaky_link', family: 'network', rarity: 'common', danger: 2, timing: 'strike', maxTier: 3, minRound: 2, errorEffect: true,
    prereq: { anchor: { incoming: { role: 'compute' } }, targetSel: { role: 'compute' } },
    namePt: 'Conexão instável', nameEn: 'Flaky link',
    effectPt: 'A conexão do alvo oscila: 10 % / 20 % / 30 % de erro por 20 s.', effectEn: 'The target link flaps: 10% / 20% / 30% errors for 20 s.',
    counterPt: 'Retries no gateway, dentro do orçamento; relíquia Disjuntor com cache de fallback no alvo.', counterEn: 'Gateway retries, within the budget; Circuit breaker relic with a fallback cache at the target.',
  },
  {
    id: 'healthcheck_off', family: 'network', rarity: 'common', danger: 1, timing: 'persistent', maxTier: 1, minRound: 2,
    prereq: { anchor: { has: { type: 'load_balancer', config: { kind: 'lb', healthCheck: true } } } },
    namePt: 'Health check desligado', nameEn: 'Health check off',
    effectPt: 'O balanceador para de tirar instâncias mortas: cada queda erra 1/n.', effectEn: 'The balancer stops removing dead instances: each crash fails 1/n.',
    counterPt: 'Mais réplicas; não combine com Queda de instância.', counterEn: 'More replicas; avoid pairing it with Instance crash.',
  },
  {
    id: 'retry_storm', family: 'network', rarity: 'magic', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: { type: 'api_gateway' } } },
    namePt: 'Tempestade de retries', nameEn: 'Retry storm',
    effectPt: 'O gateway repete até 2 / 3 / 5 vezes o que falha abaixo dele, sem orçamento de retry: a carga multiplica e nenhuma requisição a mais é servida.', effectEn: 'The gateway retries up to 2 / 3 / 5 times whatever fails below it, with no retry budget: load multiplies and not one more request gets served.',
    counterPt: 'Folga abaixo do gateway; relíquia Disjuntor (devolve o orçamento de retry).', counterEn: 'Headroom below the gateway; Circuit breaker relic (brings the retry budget back).',
  },
  {
    id: 'az_outage', family: 'network', rarity: 'rare', danger: 4, timing: 'strike', strikeSeconds: AZ_OUTAGE_SECONDS, maxTier: 3, minRound: 5,
    prereq: { anchor: { any: [{ has: { category: 'compute', replicasMin: 3 } }, { has: { type: 'sql_db', config: { kind: 'sql_db', replicationFactorMin: 3 } } }] } },
    namePt: 'Zona fora do ar', nameEn: 'Zone outage',
    effectPt: 'Uma das 3 zonas cai por 10 / 20 / 40 s e leva um terço de cada frota; o grau muda o tempo, nunca a fração. Quem tem 1 réplica perde tudo.', effectEn: 'One of the 3 zones goes down for 10 / 20 / 40 s and takes a third of every fleet; the tier changes how long, never how much. A single replica loses everything.',
    counterPt: '3 ou mais réplicas em tudo que tem estado; serviços gerenciados.', counterEn: '3+ replicas on everything stateful; managed services.',
  },
  {
    id: 'region_outage', family: 'network', rarity: 'unique', danger: 5, timing: 'strike', strikeSeconds: [10, 10, 10], maxTier: 1, minRound: 8,
    prereq: { anchor: { has: { type: 'cdn' } } },
    namePt: 'Região inteira caiu', nameEn: 'Whole region down',
    effectPt: 'A região cai por 10 s: só a borda responde.', effectEn: 'The region goes down for 10 s: only the edge answers.',
    counterPt: 'Só o que está na borda responde; recompensa máxima.', counterEn: 'Only what lives at the edge answers; top reward.',
  },
  {
    id: 'consumer_stall', family: 'messaging', rarity: 'magic', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: WORKER_AFTER_QUEUE, targetSel: { type: 'worker' } },
    namePt: 'Consumidores travados', nameEn: 'Stalled consumers',
    effectPt: 'O worker alvo consome na metade do ritmo (grau II).', effectEn: 'The target worker consumes at half speed (tier II).',
    counterPt: 'Mais workers ou concorrência.', counterEn: 'More workers or concurrency.',
  },
  {
    id: 'poison_message', family: 'messaging', rarity: 'common', danger: 1, timing: 'persistent', maxTier: 3, minRound: 2, errorEffect: true,
    prereq: { anchor: { has: { type: 'worker' } }, gap: { has: { type: 'worker', config: { kind: 'worker', dlq: false } } }, targetSel: { type: 'worker' } },
    namePt: 'Mensagem envenenada', nameEn: 'Poison message',
    effectPt: 'O worker alvo erra 10 % e perde 30 % do ritmo; com DLQ, erra 0,5 %.', effectEn: 'The target worker fails 10% and loses 30% speed; with a DLQ, it fails 0.5%.',
    counterPt: 'Ligar a DLQ (fecha a lacuna).', counterEn: 'Turn on the DLQ (closes the gap).',
  },
  {
    id: 'broker_amnesia', family: 'messaging', rarity: 'rare', danger: 3, timing: 'strike', strikeSeconds: [10, 10, 10], maxTier: 3, minRound: 2,
    prereq: {
      anchor: { has: { type: ['message_queue', 'kafka'] } },
      gap: { has: { type: ['message_queue', 'kafka'], config: { kind: 'queue', durability: 'memory' } } },
      targetSel: { type: ['message_queue', 'kafka'] },
    },
    namePt: 'Broker sem disco', nameEn: 'Diskless broker',
    effectPt: 'A fila em memória reinicia e para por 10 s.', effectEn: 'The in-memory queue restarts and stops for 10 s.',
    counterPt: 'Durabilidade em disco (fecha a lacuna).', counterEn: 'Disk durability (closes the gap).',
  },
  {
    id: 'cfo_audit', family: 'business', rarity: 'common', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: ALWAYS, when: { purseUseMin: 0.7 } },
    namePt: 'Auditoria de custos', nameEn: 'Cost audit',
    effectPt: 'O teto de custo cai para 92 % / 85 % / 78 %.', effectEn: 'The cost ceiling drops to 92% / 85% / 78%.',
    counterPt: 'Cortar a sobra (achado de excesso de capacidade).', counterEn: 'Trim the slack (overprovision finding).',
  },
  {
    id: 'sla_contract', family: 'business', rarity: 'rare', danger: 3, timing: 'persistent', maxTier: 3, minRound: 3,
    prereq: { anchor: ALWAYS },
    namePt: 'Contrato de SLA', nameEn: 'SLA contract',
    effectPt: 'O SLO de disponibilidade sobe para 99,9 % / 99,95 % / 99,99 %.', effectEn: 'The availability SLO rises to 99.9% / 99.95% / 99.99%.',
    counterPt: 'Redundância em todo o caminho.', counterEn: 'Redundancy along the whole path.',
  },
  {
    id: 'latency_slo', family: 'business', rarity: 'common', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: ALWAYS },
    namePt: 'SLO de latência', nameEn: 'Latency SLO',
    effectPt: 'O p99 permitido cai para 200 / 150 / 100 ms.', effectEn: 'The allowed p99 drops to 200 / 150 / 100 ms.',
    counterPt: 'Cache, CDN, menos saltos.', counterEn: 'Cache, CDN, fewer hops.',
  },
  {
    id: 'vendor_freeze', family: 'business', rarity: 'magic', danger: 2, timing: 'persistent', maxTier: 1, minRound: 2, expiresAfterRounds: 2,
    prereq: { anchor: ALWAYS, when: { unlockedMin: 8 } },
    namePt: 'Fornecedor exclusivo', nameEn: 'Vendor lock-in',
    effectPt: 'Por um ciclo, nenhum tipo novo entra no desenho (réplicas e configs liberadas).', effectEn: 'For one cycle, no new component type enters the design (replicas and configs are free).',
    counterPt: 'Planejar antes.', counterEn: 'Plan ahead.',
  },
];

const BY_ID = new Map(CURSES.map((c) => [c.id, c]));

export function getCurse(id: string): CurseDef | undefined {
  return BY_ID.get(id as CurseId);
}

export const RARITY_RANK: Readonly<Record<Rarity, number>> = { common: 0, magic: 1, rare: 2, unique: 3 };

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
/** What a curse or Bênção moves in the system: load, failures, capacity, latency, SLO limits, cost, Integridade, forecast, the next offer or the Grimório. */
export type RogueAxis = 'load' | 'failure' | 'capacity' | 'latency' | 'limit' | 'cost' | 'integrity' | 'forecast' | 'offer' | 'grimoire';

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
  /** Why it happens in real systems: one line the card teaches. */
  realPt: string;
  realEn: string;
  /** What it moves in the system (the card's "mexe em" tag). */
  hits: RogueAxis;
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
    realPt: 'Máquina cai o tempo todo na nuvem: hardware, deploy, kernel. Por isso ninguém roda produção com uma instância só.', realEn: 'Machines die all the time in the cloud: hardware, deploys, kernel panics. That\'s why nobody runs production on a single instance.', hits: 'failure',
  },
  {
    id: 'noisy_neighbor', family: 'compute', rarity: 'common', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: COMPUTE }, targetSel: COMPUTE },
    namePt: 'Vizinho barulhento', nameEn: 'Noisy neighbor',
    effectPt: 'O alvo perde CPU: grau I 75\u00a0% da capacidade e serviço 1,5×; grau II 50\u00a0% e 2×.', effectEn: 'The target loses CPU: tier I 75% capacity and 1.5× service time; tier II 50% and 2×.',
    counterPt: 'Folga de réplicas (headroom ≥ 1,5).', counterEn: 'Replica headroom (≥ 1.5).',
    realPt: 'Na nuvem você divide a máquina física com outros clientes. Quando um deles pesa, a sua CPU rende menos.', realEn: 'In the cloud you share the physical machine with other tenants. When one of them gets busy, your CPU does less.', hits: 'capacity',
  },
  {
    id: 'zombie_instance', family: 'compute', rarity: 'magic', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: { all: [{ has: { ...COMPUTE, replicasMin: 2 } }, { has: { type: 'load_balancer' } }] }, targetSel: { ...COMPUTE, replicasMin: 2 } },
    namePt: 'Instância zumbi', nameEn: 'Zombie instance',
    effectPt: 'Uma instância do alvo responde devagar e continua recebendo tráfego.', effectEn: 'One instance of the target answers slowly and keeps getting traffic.',
    counterPt: 'Load Balancer com least_conn e mais réplicas.', counterEn: 'Load Balancer with least_conn and more replicas.',
    realPt: 'Processo travado que ainda passa no health check continua recebendo gente e segura cada pedido até o timeout.', realEn: 'A stuck process that still passes the health check keeps getting traffic and holds every request until it times out.', hits: 'latency',
  },
  {
    id: 'memory_leak', family: 'compute', rarity: 'magic', danger: 2, timing: 'progressive', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: SIZED_COMPUTE }, gap: { has: { ...SIZED_COMPUTE, config: { kind: 'compute', oomGuard: false } } }, targetSel: SIZED_COMPUTE },
    namePt: 'Vazamento de memória', nameEn: 'Memory leak',
    effectPt: 'A memória do alvo sobe em serra até o OOM: no 2º terço da onda o GC deixa tudo 1,5× / 2× / 2,5× mais lento; no 3º, o kernel mata 2 / 3 / 4 instâncias e ninguém as traz de volta. Com limite de memória e liveness, reinicia uma por vez: perde 1/n por 20 s.', effectEn: 'Target memory climbs in a sawtooth up to the OOM: in the 2nd third of the wave GC makes it 1.5× / 2× / 2.5× slower; in the 3rd, the kernel kills 2 / 3 / 4 instances and nothing brings them back. With a memory limit and a liveness probe it restarts one at a time: 1/n lost for 20 s.',
    counterPt: 'Limite de memória + liveness probe + réplicas (fecha a lacuna). Ser sem estado não segura vazamento.', counterEn: 'Memory limit + liveness probe + replicas (closes the gap). Being stateless does not stop a leak.',
    realPt: 'Memória que nunca é liberada deixa o processo mais lento a cada hora, até o sistema operacional matar ele.', realEn: 'Memory that is never freed makes the process slower every hour, until the OS kills it.', hits: 'capacity',
  },
  {
    id: 'cold_start', family: 'compute', rarity: 'common', danger: 1, timing: 'strike', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: { type: 'serverless' } }, targetSel: { type: 'serverless' } },
    namePt: 'Partida a frio', nameEn: 'Cold start',
    effectPt: 'O serverless alvo fica 4× mais lento por 20 s.', effectEn: 'The target serverless gets 4× slower for 20 s.',
    counterPt: 'Fila ou cache na frente; relíquia Pool aquecido.', counterEn: 'A queue or cache in front; Warm pool relic.',
    realPt: 'Função serverless parada precisa subir o runtime antes de atender. Quem chega primeiro paga essa espera.', realEn: 'An idle serverless function has to boot its runtime before serving. Whoever arrives first pays for that wait.', hits: 'latency',
  },
  {
    id: 'reconnect_storm', family: 'compute', rarity: 'magic', danger: 2, timing: 'strike', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: { type: 'websocket_gateway' } }, gap: { has: { type: 'websocket_gateway', config: { kind: 'ws', reconnectBackoff: false } } }, targetSel: { type: 'websocket_gateway' } },
    namePt: 'Tempestade de reconexões', nameEn: 'Reconnect storm',
    effectPt: 'Todos os clientes reconectam juntos: os handshakes derrubam o gateway alvo para 40\u00a0% da capacidade por 20 s (grau II). Com backoff e limite de handshakes, só para 90\u00a0%.', effectEn: 'Every client reconnects at once: handshakes drop the target gateway to 40% capacity for 20 s (tier II). With backoff and a handshake limit, only to 90%.',
    counterPt: 'Backoff exponencial com jitter no cliente + limite de handshakes por segundo (fecha a lacuna); réplicas.', counterEn: 'Exponential backoff with jitter on the client + a handshakes-per-second limit (closes the gap); replicas.',
    realPt: 'Quando o gateway reinicia, milhares de clientes reconectam no mesmo segundo e só o handshake TLS já come a CPU.', realEn: 'When a gateway restarts, thousands of clients reconnect in the same second and the TLS handshakes alone eat the CPU.', hits: 'load',
  },
  {
    id: 'replica_lag', family: 'data', rarity: 'magic', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: SQL_REPLICATED }, gap: { has: { type: 'sql_db', config: { kind: 'sql_db', replicationFactorMin: 2, readYourWrites: false } } }, targetSel: SQL_REPLICATED },
    namePt: 'Réplica atrasada', nameEn: 'Replica lag',
    effectPt: 'As réplicas do alvo ficam para trás: 10\u00a0% / 25\u00a0% / 50\u00a0% das leituras nelas devolvem dado velho. É consistência, não erro: a disponibilidade não cai, mas leitura velha acima de 1\u00a0% fere a onda.', effectEn: 'The target replicas fall behind: 10% / 25% / 50% of the reads on them return old data. That is consistency, not an error: availability does not drop, but stale reads above 1% wound the wave.',
    counterPt: 'Read-your-writes: quem acabou de escrever lê do primário (fecha a lacuna, e o primário recebe mais leitura).', counterEn: 'Read-your-writes: whoever just wrote reads from the primary (closes the gap, and the primary takes more reads).',
    realPt: 'A réplica copia o primário sem esperar. Com muita escrita ela fica segundos atrás e devolve dado velho.', realEn: 'Replicas copy the primary without waiting. Under heavy writes they fall seconds behind and serve stale data.', hits: 'integrity',
  },
  {
    id: 'primary_failover', family: 'data', rarity: 'rare', danger: 3, timing: 'strike', strikeSeconds: [10, 20, 40], maxTier: 3, minRound: 2, errorEffect: true,
    prereq: { anchor: { has: SQL_REPLICATED }, targetSel: SQL_REPLICATED },
    namePt: 'Failover do primário', nameEn: 'Primary failover',
    effectPt: 'Eleição de primário: escritas falham por 10 / 20 / 40 s; leituras seguem.', effectEn: 'Primary election: writes fail for 10 / 20 / 40 s; reads keep going.',
    counterPt: 'Fila no caminho de escrita.', counterEn: 'A queue on the write path.',
    realPt: 'Quando o primário morre, as réplicas elegem outro. Até a eleição acabar, ninguém aceita escrita.', realEn: 'When the primary dies, the replicas elect a new one. Until the vote is over, nobody accepts writes.', hits: 'failure',
  },
  {
    id: 'hot_key', family: 'data', rarity: 'magic', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: { type: ['sql_db', 'nosql_db'], config: { kind: 'shards', min: 2 } } }, targetSel: { type: ['sql_db', 'nosql_db'], config: { kind: 'shards', min: 2 } } },
    namePt: 'Chave quente', nameEn: 'Hot key',
    effectPt: 'Uma chave concentra o tráfego: skew +20 / +40 / +60 no alvo.', effectEn: 'One key draws the traffic: skew +20 / +40 / +60 on the target.',
    counterPt: 'Cache na frente; chave de partição melhor.', counterEn: 'A cache in front; a better partition key.',
    realPt: 'Um post viral ou um produto em promoção concentra o acesso numa chave só, e essa chave mora num shard só.', realEn: 'A viral post or a product on sale piles traffic onto one key, and that key lives on one shard.', hits: 'load',
  },
  {
    id: 'iops_ceiling', family: 'data', rarity: 'rare', danger: 3, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: STORE }, targetSel: STORE },
    namePt: 'Teto de IOPS', nameEn: 'IOPS ceiling',
    effectPt: 'O disco do alvo satura: menos capacidade e serviço mais lento.', effectEn: 'The target disk saturates: less capacity and slower service.',
    counterPt: 'Mais shards ou réplicas; cache.', counterEn: 'More shards or replicas; a cache.',
    realPt: 'Disco na nuvem tem cota de operações por segundo. Passou dela, cada leitura e escrita entra na fila.', realEn: 'Cloud disks have an operations-per-second quota. Go past it and every read and write waits in line.', hits: 'capacity',
  },
  {
    id: 'write_burst', family: 'data', rarity: 'magic', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: { onPath: STORE, path: 'write' }, when: { workload: { writeShareMin: 0.1 } } },
    namePt: 'Rajada de escrita', nameEn: 'Write burst',
    effectPt: 'A parte de escritas sobe 10 / 20 / 30 pontos percentuais.', effectEn: 'The write share rises 10 / 20 / 30 percentage points.',
    counterPt: 'Fila com workers; shards.', counterEn: 'A queue with workers; shards.',
    realPt: 'Importação em lote, fechamento do mês, campanha: de repente todo mundo escreve, e escrita custa bem mais que leitura.', realEn: 'Batch imports, month-end close, a campaign: suddenly everyone writes, and writes cost a lot more than reads.', hits: 'load',
  },
  {
    id: 'missing_index', family: 'data', rarity: 'common', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: { type: 'sql_db' } }, targetSel: { type: 'sql_db' } },
    namePt: 'Índice esquecido', nameEn: 'Missing index',
    effectPt: 'Consultas do SQL alvo ficam 2× / 3× / 4× mais caras (na vida real é pior).', effectEn: 'Queries on the target SQL cost 2× / 3× / 4× (worse in real life).',
    counterPt: 'Cache; réplicas de leitura.', counterEn: 'A cache; read replicas.',
    realPt: 'Sem índice, o banco lê a tabela inteira pra achar uma linha. Com milhões de linhas, a consulta leva segundos.', realEn: 'Without an index the database reads the whole table to find one row. With millions of rows, the query takes seconds.', hits: 'capacity',
  },
  {
    id: 'disk_corruption', family: 'data', rarity: 'magic', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2, errorEffect: true,
    prereq: {
      anchor: { has: DATABASE },
      gap: { has: { ...DATABASE, config: { kind: 'store', backupPitr: false } } },
      targetSel: DATABASE,
    },
    namePt: 'Corrupção silenciosa', nameEn: 'Silent corruption',
    effectPt: 'Páginas corrompidas no alvo: 4\u00a0% / 8\u00a0% / 12\u00a0% das requisições falham, e as réplicas copiam o estrago. Com checksums e backup/PITR, 0,1\u00a0%.', effectEn: 'Corrupted pages at the target: 4% / 8% / 12% of requests fail, and the replicas copy the damage. With checksums and backup/PITR, 0.1%.',
    counterPt: 'Checksums + backup com PITR (fecha a lacuna). Replicação não ajuda: ela propaga a corrupção.', counterEn: 'Checksums + backups with PITR (closes the gap). Replication does not help: it spreads the corruption.',
    realPt: 'Um bug, um disco ou uma controladora grava lixo sem avisar. A réplica copia o lixo junto; só checksum percebe e só backup com PITR volta ao minuto antes do estrago.', realEn: 'A bug, a disk or a controller writes garbage without a word. The replica copies the garbage too; only checksums notice and only a PITR backup takes you back to the minute before the damage.', hits: 'failure',
  },
  {
    id: 'cache_stampede', family: 'cache_edge', rarity: 'rare', danger: 3, timing: 'strike', maxTier: 3, minRound: 2,
    prereq: { anchor: { onPath: { type: 'cache_redis' }, path: 'read' }, targetSel: { type: 'cache_redis', path: 'read' } },
    namePt: 'Avalanche no cache', nameEn: 'Cache stampede',
    effectPt: 'O cache alvo esvazia por 20 s e as leituras caem no banco.', effectEn: 'The target cache empties for 20 s and reads fall on the database.',
    counterPt: 'Folga no banco; relíquia Coalescência.', counterEn: 'Database headroom; Request coalescing relic.',
    realPt: 'Quando uma chave popular expira, todo mundo erra o cache junto e bate no banco no mesmo instante.', realEn: 'When a popular key expires, everyone misses the cache together and hits the database at the same instant.', hits: 'load',
  },
  {
    id: 'eviction_storm', family: 'cache_edge', rarity: 'common', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: { type: 'cache_redis' } }, targetSel: { type: 'cache_redis' } },
    namePt: 'Tempestade de eviction', nameEn: 'Eviction storm',
    effectPt: 'O hit rate do cache alvo cai para 85\u00a0% / 70\u00a0% / 50\u00a0% do que era.', effectEn: 'The target cache hit rate drops to 85% / 70% / 50% of what it was.',
    counterPt: 'Mais memória no cache; folga no banco.', counterEn: 'More cache memory; database headroom.',
    realPt: 'Cache cheio expulsa chave pra caber outra. Com pouca memória, ele joga fora justo o que ia ser lido.', realEn: 'A full cache evicts keys to make room. With too little memory it throws out exactly what was about to be read.', hits: 'load',
  },
  {
    id: 'cdn_purge', family: 'cache_edge', rarity: 'magic', danger: 2, timing: 'strike', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: { type: 'cdn' } }, targetSel: { type: 'cdn' } },
    namePt: 'Purge global do CDN', nameEn: 'Global CDN purge',
    effectPt: 'O CDN alvo esvazia por 20 s.', effectEn: 'The target CDN empties for 20 s.',
    counterPt: 'Origem com folga; cache na origem.', counterEn: 'Origin headroom; a cache at the origin.',
    realPt: 'Limpar o CDN inteiro de uma vez manda todo o tráfego de volta pra origem até o cache encher de novo.', realEn: 'Purging the whole CDN at once sends every request back to the origin until the cache fills up again.', hits: 'load',
  },
  {
    id: 'cache_node_loss', family: 'cache_edge', rarity: 'rare', danger: 3, timing: 'strike', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: { type: 'cache_redis' } }, targetSel: { type: 'cache_redis' } },
    namePt: 'Nó de cache perdido', nameEn: 'Cache node lost',
    effectPt: 'Uma instância do cache alvo cai por 20 s; com uma só, as leituras vão ao banco.', effectEn: 'One instance of the target cache dies for 20 s; with only one, reads go to the database.',
    counterPt: 'Cache com 2 ou mais réplicas.', counterEn: 'A cache with 2+ replicas.',
    realPt: 'Cache costuma ser tratado como descartável. Quando um nó cai, quem paga é o banco atrás dele.', realEn: 'Caches get treated as disposable. When a node dies, the database behind it pays.', hits: 'load',
  },
  {
    id: 'traffic_surge', family: 'network', rarity: 'common', danger: 2, timing: 'strike', maxTier: 3, minRound: 2,
    prereq: { anchor: ALWAYS },
    namePt: 'Viralizou', nameEn: 'Gone viral',
    effectPt: 'A carga sobe 1,5× / 2× / 3× por 20 s.', effectEn: 'Load rises 1.5× / 2× / 3× for 20 s.',
    counterPt: 'Folga de capacidade; rate limiter.', counterEn: 'Capacity headroom; a rate limiter.',
    realPt: 'Uma menção na TV ou um post que viraliza multiplica o acesso em minutos, sem aviso.', realEn: 'A TV mention or a post going viral multiplies traffic in minutes, with no warning.', hits: 'load',
  },
  {
    id: 'bot_swarm', family: 'network', rarity: 'magic', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: {
      anchor: { has: { role: 'source' } },
      gap: { not: { any: [{ has: { type: 'rate_limiter' } }, { has: { type: 'waf' } }] } },
    },
    namePt: 'Enxame de bots', nameEn: 'Bot swarm',
    effectPt: 'Bots somam 50\u00a0% de carga abusiva; com rate limiter ou WAF, só 10\u00a0%.', effectEn: 'Bots add 50% abusive load; with a rate limiter or WAF, only 10%.',
    counterPt: 'Rate limiter por chave ou WAF (fecha a lacuna).', counterEn: 'A per-key rate limiter or WAF (closes the gap).',
    realPt: 'Scraper, força bruta de senha, robô de ingresso: não é gente, mas gasta servidor igual.', realEn: 'Scrapers, password brute force, ticket bots: not people, but they burn servers all the same.', hits: 'load',
  },
  {
    id: 'bad_peering', family: 'network', rarity: 'common', danger: 1, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: ALWAYS },
    namePt: 'Peering ruim', nameEn: 'Bad peering',
    effectPt: '+80 / +200 / +320 ms em cada ida e volta.', effectEn: '+80 / +200 / +320 ms on every round trip.',
    counterPt: 'CDN na borda.', counterEn: 'A CDN at the edge.',
    realPt: 'Entre o usuário e você passam redes de outras empresas. Uma rota ruim no meio soma milissegundos em cada ida e volta.', realEn: 'Other companies\' networks sit between your users and you. One bad route in the middle adds milliseconds to every round trip.', hits: 'latency',
  },
  {
    id: 'flaky_link', family: 'network', rarity: 'common', danger: 2, timing: 'strike', maxTier: 3, minRound: 2, errorEffect: true,
    prereq: { anchor: { incoming: { role: 'compute' } }, targetSel: { role: 'compute' } },
    namePt: 'Conexão instável', nameEn: 'Flaky link',
    effectPt: 'A conexão do alvo oscila: 10\u00a0% / 20\u00a0% / 30\u00a0% de erro por 20 s.', effectEn: 'The target link flaps: 10% / 20% / 30% errors for 20 s.',
    counterPt: 'Retries no gateway, dentro do orçamento; relíquia Disjuntor com cache de fallback no alvo.', counterEn: 'Gateway retries, within the budget; Circuit breaker relic with a fallback cache at the target.',
    realPt: 'Cabo, switch ou placa de rede com defeito perdem pacote de vez em quando. Dá erro intermitente, o pior de depurar.', realEn: 'A faulty cable, switch or network card drops packets now and then. You get intermittent errors, the worst kind to debug.', hits: 'failure',
  },
  {
    id: 'healthcheck_off', family: 'network', rarity: 'common', danger: 1, timing: 'persistent', maxTier: 1, minRound: 2,
    prereq: { anchor: { has: { type: 'load_balancer', config: { kind: 'lb', healthCheck: true } } } },
    namePt: 'Health check desligado', nameEn: 'Health check off',
    effectPt: 'O balanceador para de tirar instâncias mortas: cada queda erra 1/n.', effectEn: 'The balancer stops removing dead instances: each crash fails 1/n.',
    counterPt: 'Mais réplicas; não combine com Queda de instância.', counterEn: 'More replicas; avoid pairing it with Instance crash.',
    realPt: 'Sem health check o balanceador não sabe que a instância morreu e continua mandando gente pra ela.', realEn: 'Without a health check the balancer has no idea an instance died and keeps sending people to it.', hits: 'failure',
  },
  {
    id: 'retry_storm', family: 'network', rarity: 'magic', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: { has: { type: 'api_gateway' } } },
    namePt: 'Tempestade de retries', nameEn: 'Retry storm',
    effectPt: 'O gateway repete até 2 / 3 / 5 vezes o que falha abaixo dele, sem orçamento de retry: a carga multiplica e nenhuma requisição a mais é servida.', effectEn: 'The gateway retries up to 2 / 3 / 5 times whatever fails below it, with no retry budget: load multiplies and not one more request gets served.',
    counterPt: 'Folga abaixo do gateway; relíquia Disjuntor (devolve o orçamento de retry).', counterEn: 'Headroom below the gateway; Circuit breaker relic (brings the retry budget back).',
    realPt: 'Cada camada que repete o que falhou multiplica a carga em quem já está sofrendo. É assim que lentidão vira queda.', realEn: 'Every layer that retries a failure multiplies the load on whoever is already struggling. That\'s how slowness turns into an outage.', hits: 'load',
  },
  {
    id: 'az_outage', family: 'network', rarity: 'rare', danger: 4, timing: 'strike', strikeSeconds: AZ_OUTAGE_SECONDS, maxTier: 3, minRound: 5,
    prereq: { anchor: { any: [{ has: { category: 'compute', replicasMin: 3 } }, { has: { type: 'sql_db', config: { kind: 'sql_db', replicationFactorMin: 3 } } }] } },
    namePt: 'Zona fora do ar', nameEn: 'Zone outage',
    effectPt: 'Uma das 3 zonas cai por 10 / 20 / 40 s e leva um terço de cada frota; o grau muda o tempo, nunca a fração. Quem tem 1 réplica perde tudo.', effectEn: 'One of the 3 zones goes down for 10 / 20 / 40 s and takes a third of every fleet; the tier changes how long, never how much. A single replica loses everything.',
    counterPt: '3 ou mais réplicas em tudo que tem estado; serviços gerenciados.', counterEn: '3+ replicas on everything stateful; managed services.',
    realPt: 'Zona de disponibilidade é um datacenter. Falta luz, refrigeração ou rede, e tudo que estava só ali cai junto.', realEn: 'An availability zone is a datacenter. Power, cooling or network fails, and everything that lived only there goes down with it.', hits: 'failure',
  },
  {
    id: 'region_outage', family: 'network', rarity: 'unique', danger: 5, timing: 'strike', strikeSeconds: [10, 10, 10], maxTier: 1, minRound: 8,
    prereq: { anchor: { has: { type: 'cdn' } } },
    namePt: 'Região inteira caiu', nameEn: 'Whole region down',
    effectPt: 'A região cai por 10 s: só a borda responde.', effectEn: 'The region goes down for 10 s: only the edge answers.',
    counterPt: 'Só o que está na borda responde; recompensa máxima.', counterEn: 'Only what lives at the edge answers; top reward.',
    realPt: 'É raro, mas região inteira de nuvem já ficou horas fora. Só aguenta quem serve alguma coisa de fora dela.', realEn: 'It\'s rare, but whole cloud regions have been down for hours. Only what serves from outside the region holds up.', hits: 'failure',
  },
  {
    id: 'consumer_stall', family: 'messaging', rarity: 'magic', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: WORKER_AFTER_QUEUE, targetSel: { type: 'worker' } },
    namePt: 'Consumidores travados', nameEn: 'Stalled consumers',
    effectPt: 'O worker alvo consome na metade do ritmo (grau II).', effectEn: 'The target worker consumes at half speed (tier II).',
    counterPt: 'Mais workers ou concorrência.', counterEn: 'More workers or concurrency.',
    realPt: 'Worker preso numa dependência lenta processa menos mensagens, e a fila cresce sem ninguém perceber.', realEn: 'A worker stuck on a slow dependency handles fewer messages, and the queue grows without anyone noticing.', hits: 'capacity',
  },
  {
    id: 'poison_message', family: 'messaging', rarity: 'common', danger: 1, timing: 'persistent', maxTier: 3, minRound: 2, errorEffect: true,
    prereq: { anchor: { has: { type: 'worker' } }, gap: { has: { type: 'worker', config: { kind: 'worker', dlq: false } } }, targetSel: { type: 'worker' } },
    namePt: 'Mensagem envenenada', nameEn: 'Poison message',
    effectPt: 'O worker alvo erra 10\u00a0% e perde 30\u00a0% do ritmo; com DLQ, erra 0,5\u00a0%.', effectEn: 'The target worker fails 10% and loses 30% speed; with a DLQ, it fails 0.5%.',
    counterPt: 'Ligar a DLQ (fecha a lacuna).', counterEn: 'Turn on the DLQ (closes the gap).',
    realPt: 'Mensagem malformada derruba o consumidor, volta pra fila e derruba de novo. Sem DLQ, isso não para.', realEn: 'A malformed message crashes the consumer, goes back to the queue and crashes it again. Without a DLQ it never stops.', hits: 'failure',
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
    realPt: 'Fila só em memória perde tudo quando o processo reinicia. Mensagem que não foi pro disco não existe.', realEn: 'An in-memory queue loses everything when the process restarts. A message that never reached disk doesn\'t exist.', hits: 'failure',
  },
  {
    id: 'cfo_audit', family: 'business', rarity: 'common', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: ALWAYS, when: { purseUseMin: 0.7 } },
    namePt: 'Auditoria de custos', nameEn: 'Cost audit',
    effectPt: 'O teto de custo cai para 92\u00a0% / 85\u00a0% / 78\u00a0%.', effectEn: 'The cost ceiling drops to 92% / 85% / 78%.',
    counterPt: 'Cortar a sobra (achado de excesso de capacidade).', counterEn: 'Trim the slack (overprovision finding).',
    realPt: 'Conta de nuvem é uma das maiores despesas de empresa de software. Uma hora alguém pede corte.', realEn: 'The cloud bill is one of a software company\'s biggest expenses. Sooner or later someone asks for cuts.', hits: 'cost',
  },
  {
    id: 'sla_contract', family: 'business', rarity: 'rare', danger: 3, timing: 'persistent', maxTier: 3, minRound: 3,
    prereq: { anchor: ALWAYS },
    namePt: 'Contrato de SLA', nameEn: 'SLA contract',
    effectPt: 'O SLO de disponibilidade sobe para 99,9\u00a0% / 99,95\u00a0% / 99,99\u00a0%.', effectEn: 'The availability SLO rises to 99.9% / 99.95% / 99.99%.',
    counterPt: 'Redundância em todo o caminho.', counterEn: 'Redundancy along the whole path.',
    realPt: 'Cliente grande assina contrato com multa por queda. Cada nove a mais pede redundância no caminho inteiro.', realEn: 'Big customers sign contracts with penalties for downtime. Every extra nine needs redundancy along the whole path.', hits: 'limit',
  },
  {
    id: 'latency_slo', family: 'business', rarity: 'common', danger: 2, timing: 'persistent', maxTier: 3, minRound: 2,
    prereq: { anchor: ALWAYS },
    namePt: 'SLO de latência', nameEn: 'Latency SLO',
    effectPt: 'O p99 permitido cai para 200 / 150 / 100 ms.', effectEn: 'The allowed p99 drops to 200 / 150 / 100 ms.',
    counterPt: 'Cache, CDN, menos saltos.', counterEn: 'Cache, CDN, fewer hops.',
    realPt: 'Página lenta perde usuário, então o produto fixa um teto pro p99 e cobra.', realEn: 'Slow pages lose users, so product sets a ceiling on p99 and holds you to it.', hits: 'limit',
  },
  {
    id: 'vendor_freeze', family: 'business', rarity: 'magic', danger: 2, timing: 'persistent', maxTier: 1, minRound: 2, expiresAfterRounds: 2,
    prereq: { anchor: ALWAYS, when: { unlockedMin: 8 } },
    namePt: 'Fornecedor exclusivo', nameEn: 'Vendor lock-in',
    effectPt: 'Por um ciclo, nenhum tipo novo entra no desenho (réplicas e configs liberadas).', effectEn: 'For one cycle, no new component type enters the design (replicas and configs are free).',
    counterPt: 'Planejar antes.', counterEn: 'Plan ahead.',
    realPt: 'Contrato com fornecedor único ou compra travada impede tecnologia nova por um tempo. O jeito é tirar mais do que já tem.', realEn: 'A single-vendor contract or a purchasing freeze blocks new tech for a while. You squeeze more out of what you already have.', hits: 'grimoire',
  },
];

const BY_ID = new Map(CURSES.map((c) => [c.id, c]));

export function getCurse(id: string): CurseDef | undefined {
  return BY_ID.get(id as CurseId);
}

export const RARITY_RANK: Readonly<Record<Rarity, number>> = { common: 0, magic: 1, rare: 2, unique: 3 };

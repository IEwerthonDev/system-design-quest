export type ChaosEventGroup = 'quick' | 'infra' | 'network';
export type ChaosEventScope = 'global' | 'targeted';

export type ChaosEventId =
  | 'cpu_spike'
  | 'network_partition'
  | 'high_latency'
  | 'connection_flap'
  | 'instance_crash'
  | 'cache_stampede'
  | 'traffic_surge'
  | 'az_failure'
  | 'dc_failure'
  | 'instance_slow'
  | 'disk_failure'
  | 'disk_corruption'
  | 'storage_iops'
  | 'filesystem'
  | 'vm_cpu'
  | 'host_hardware'
  | 'cross_region_loss'
  | 'packet_loss';

export interface ChaosEventDef {
  id: ChaosEventId;
  group: ChaosEventGroup;
  scope: ChaosEventScope;
  labelEn: string;
  labelPt: string;
  descriptionEn: string;
  descriptionPt: string;
}

export const QUICK_CHAOS_IDS: readonly ChaosEventId[] = [
  'cpu_spike',
  'network_partition',
  'high_latency',
  'connection_flap',
  'instance_crash',
  'cache_stampede',
  'traffic_surge',
] as const;

const CATALOG: readonly ChaosEventDef[] = [
  {
    id: 'cpu_spike',
    group: 'quick',
    scope: 'targeted',
    labelEn: 'CPU Spike',
    labelPt: 'Pico de CPU',
    descriptionEn:
      "A noisy neighbour or runaway loop pins the target's CPU: each request takes twice as long and the node serves half as much.",
    descriptionPt:
      'Um vizinho barulhento ou um loop descontrolado prende a CPU do alvo: cada request demora o dobro e o nó atende metade.',
  },
  {
    id: 'network_partition',
    group: 'quick',
    scope: 'targeted',
    labelEn: 'Network Partition',
    labelPt: 'Partição de rede',
    descriptionEn:
      'The target can no longer be reached by its callers. Anything that depended on that single box loses it.',
    descriptionPt:
      'O alvo deixa de ser alcançável por quem chama. Tudo que dependia daquela caixa única perde ela.',
  },
  {
    id: 'high_latency',
    group: 'quick',
    scope: 'global',
    labelEn: 'High Latency',
    labelPt: 'Alta latência',
    descriptionEn:
      'Every round trip between users and your origin gets 200 ms slower (bad peering, distant users).',
    descriptionPt:
      'Toda ida e volta entre usuários e a sua origem fica 200 ms mais lenta (peering ruim, usuários distantes).',
  },
  {
    id: 'connection_flap',
    group: 'quick',
    scope: 'targeted',
    labelEn: 'Connection Flap',
    labelPt: 'Conexão instável',
    descriptionEn:
      'Connections to the target drop intermittently: 1 in 5 requests fails on the first try.',
    descriptionPt:
      'As conexões com o alvo caem de forma intermitente: 1 em cada 5 requests falha na primeira tentativa.',
  },
  {
    id: 'instance_crash',
    group: 'quick',
    scope: 'targeted',
    labelEn: 'Instance Crash',
    labelPt: 'Queda de instância',
    descriptionEn:
      'One instance of the target dies. What happens next depends on whether anything else can take its traffic.',
    descriptionPt:
      'Uma instância do alvo morre. O que acontece depois depende de existir quem assuma o tráfego dela.',
  },
  {
    id: 'cache_stampede',
    group: 'quick',
    scope: 'global',
    labelEn: 'Cache Stampede',
    labelPt: 'Avalanche no cache',
    descriptionEn:
      'The cache goes cold (deploy, eviction storm): every read misses at once and goes to the origin.',
    descriptionPt:
      'O cache esfria (deploy, tempestade de eviction): toda leitura erra ao mesmo tempo e vai pra origem.',
  },
  {
    id: 'traffic_surge',
    group: 'quick',
    scope: 'global',
    labelEn: 'Traffic Surge',
    labelPt: 'Pico de tráfego',
    descriptionEn:
      'A launch or viral moment multiplies incoming traffic by 5x.',
    descriptionPt:
      'Um lançamento ou viral multiplica o tráfego de entrada por 5x.',
  },
  {
    id: 'az_failure',
    group: 'infra',
    scope: 'global',
    labelEn: 'Availability Zone',
    labelPt: 'Zona de disponibilidade',
    descriptionEn:
      'One of three availability zones goes dark. Whatever ran only there is gone; fleets spread across zones lose a third.',
    descriptionPt:
      'Uma das três availability zones apaga. O que rodava só nela some; frotas espalhadas entre zonas perdem um terço.',
  },
  {
    id: 'dc_failure',
    group: 'infra',
    scope: 'global',
    labelEn: 'Data Center',
    labelPt: 'Data center',
    descriptionEn:
      'The whole region is offline. Only globally distributed edge services keep answering.',
    descriptionPt:
      'A região inteira sai do ar. Só serviços de borda distribuídos globalmente continuam respondendo.',
  },
  {
    id: 'instance_slow',
    group: 'infra',
    scope: 'targeted',
    labelEn: 'Instance Slow',
    labelPt: 'Instância lenta',
    descriptionEn:
      'One instance of the target degrades and answers five times slower while still accepting requests.',
    descriptionPt:
      'Uma instância do alvo degrada e responde cinco vezes mais devagar, mas continua aceitando requests.',
  },
  {
    id: 'disk_failure',
    group: 'infra',
    scope: 'targeted',
    labelEn: 'Disk Failure',
    labelPt: 'Falha de disco',
    descriptionEn:
      "The target's disk fails. Data that lived on one disk only is unreachable.",
    descriptionPt:
      'O disco do alvo falha. Dado que vivia num disco só fica inacessível.',
  },
  {
    id: 'disk_corruption',
    group: 'infra',
    scope: 'targeted',
    labelEn: 'Disk Corruption',
    labelPt: 'Disco corrompido',
    descriptionEn:
      'Silent corruption on the target returns bad reads for a slice of the keyspace.',
    descriptionPt:
      'Corrupção silenciosa no alvo devolve leituras ruins para uma fatia das chaves.',
  },
  {
    id: 'storage_iops',
    group: 'infra',
    scope: 'targeted',
    labelEn: 'Storage IOPS',
    labelPt: 'Limite de IOPS',
    descriptionEn:
      'The target hits its IOPS ceiling: storage operations queue up, three times slower, a third of the throughput.',
    descriptionPt:
      'O alvo bate no teto de IOPS: operações de storage enfileiram, três vezes mais lentas, um terço do throughput.',
  },
  {
    id: 'filesystem',
    group: 'infra',
    scope: 'targeted',
    labelEn: 'File System',
    labelPt: 'Sistema de arquivos',
    descriptionEn:
      'Filesystem trouble on the target (full disk, inode exhaustion) slows it down and fails some writes.',
    descriptionPt:
      'Problema de filesystem no alvo (disco cheio, inodes esgotados) deixa ele lento e falha algumas escritas.',
  },
  {
    id: 'vm_cpu',
    group: 'infra',
    scope: 'targeted',
    labelEn: 'VM CPU',
    labelPt: 'CPU da VM',
    descriptionEn:
      "CPU steal on the target's VM halves its throughput and doubles its service time.",
    descriptionPt:
      'CPU steal na VM do alvo corta o throughput pela metade e dobra o tempo de serviço.',
  },
  {
    id: 'host_hardware',
    group: 'infra',
    scope: 'targeted',
    labelEn: 'Host Hardware',
    labelPt: 'Hardware do host',
    descriptionEn:
      'The physical host under one instance of the target fails.',
    descriptionPt:
      'O host físico de uma instância do alvo falha.',
  },
  {
    id: 'cross_region_loss',
    group: 'network',
    scope: 'global',
    labelEn: 'Cross-Region Loss',
    labelPt: 'Perda entre regiões',
    descriptionEn:
      'The link between regions degrades: +120 ms and 2% packet loss on every long hop.',
    descriptionPt:
      'O link entre regiões degrada: +120 ms e 2% de perda de pacotes em todo salto longo.',
  },
  {
    id: 'packet_loss',
    group: 'network',
    scope: 'global',
    labelEn: 'Packet Loss',
    labelPt: 'Perda de pacotes',
    descriptionEn:
      '3% of packets are lost on every hop; TCP retransmits after at least 200 ms.',
    descriptionPt:
      '3% dos pacotes se perdem em cada salto; o TCP retransmite depois de pelo menos 200 ms.',
  },
];

const BY_ID = new Map(CATALOG.map((e) => [e.id, e]));

export function listChaosEvents(group?: ChaosEventGroup): ChaosEventDef[] {
  if (!group) {
    return [...CATALOG];
  }
  return CATALOG.filter((e) => e.group === group);
}

export function getChaosEvent(id: ChaosEventId | string): ChaosEventDef | undefined {
  return BY_ID.get(id as ChaosEventId);
}

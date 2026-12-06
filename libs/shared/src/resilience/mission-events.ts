import type { ChaosEventId, ChaosEventScope } from './failure-catalog';

/** Events that exist only inside missions (MISSOES-V2 §4), next to the chaos catalog. */
export type MissionEventId = 'celebrity_post' | 'bot_swarm' | 'primary_failover';
export type DisasterId = ChaosEventId | MissionEventId;

export interface MissionEventDef {
  id: MissionEventId;
  scope: ChaosEventScope;
  labelEn: string;
  labelPt: string;
  descriptionEn: string;
  descriptionPt: string;
  /** Default strength: messages of the post, surge multiplier, or seconds without writes. */
  defaultMagnitude: number;
}

/** One post of a very large account, spread over this window (simulated seconds). */
export const CELEBRITY_WINDOW_SECONDS = 5;
/** Share of the keys the robot swarm comes from: only a per-key limit tells them apart. */
export const BOT_SWARM_KEY_SHARE = 0.01;
/** Seconds without writes per curse grade (BALANCEAMENTO §10 item 11). */
export const PRIMARY_FAILOVER_SECONDS: readonly number[] = [10, 20, 40];

const EVENTS: readonly MissionEventDef[] = [
  {
    id: 'celebrity_post',
    scope: 'global',
    labelEn: 'Giant account posts',
    labelPt: 'Publicação de conta gigante',
    descriptionEn:
      'An account with 10 million followers posts: the fan-out connection has to deliver 10 million timeline writes within 5 seconds (2 million per second). Accounts read on a separate path stay out of it.',
    descriptionPt:
      'Uma conta com 10 milhões de seguidores publica: a conexão de fan-out precisa entregar 10 milhões de escritas de timeline em 5 segundos (2 milhões por segundo). Contas lidas por um caminho à parte ficam de fora.',
    defaultMagnitude: 10_000_000,
  },
  {
    id: 'bot_swarm',
    scope: 'global',
    labelEn: 'Robot swarm',
    labelPt: 'Enxame de robôs',
    descriptionEn:
      'Traffic quadruples, and everything above normal comes from 1% of the API keys. Only a limit per key turns them away without touching honest users.',
    descriptionPt:
      'O tráfego quadruplica e tudo acima do normal vem de 1% das chaves de API. Só um limite por chave recusa esses robôs sem atingir quem usa direito.',
    defaultMagnitude: 4,
  },
  {
    id: 'primary_failover',
    scope: 'targeted',
    labelEn: 'Primary failover',
    labelPt: 'Failover do primário',
    descriptionEn:
      'The primary database fails over: writes to it fail for 10 to 40 seconds while reads on replicas carry on. A queue on the write path absorbs it.',
    descriptionPt:
      'O banco primário troca de máquina: as escritas nele falham por 10 a 40 segundos, e as leituras nas réplicas seguem. Uma fila no caminho de escrita absorve.',
    defaultMagnitude: 20,
  },
];

const BY_ID = new Map(EVENTS.map((e) => [e.id, e]));

export function listMissionEvents(): MissionEventDef[] {
  return [...EVENTS];
}

export function getMissionEvent(id: string): MissionEventDef | undefined {
  return BY_ID.get(id as MissionEventId);
}

export function isMissionEvent(id: string): id is MissionEventId {
  return BY_ID.has(id as MissionEventId);
}

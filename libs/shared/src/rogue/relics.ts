import type { CurseId, Rarity } from './curses';

export type RelicId =
  | 'health_ward' | 'autoscaler' | 'coalescing' | 'reserved' | 'warm_pool' | 'circuit_breaker' | 'replica_scroll' | 'edge_amulet'
  | 'dlq_talisman' | 'budget_flask' | 'stone_heart' | 'multi_az_sigil' | 'astrolabe' | 'fate_die' | 'veto_seal' | 'merchant_purse';

export interface RelicDef {
  id: RelicId;
  rarity: Rarity;
  /** Curses the generator never offers to the owner. */
  immuneTo?: readonly CurseId[];
  /** Uses; null = permanent. */
  charges: number | null;
  namePt: string;
  nameEn: string;
  effectPt: string;
  effectEn: string;
}

export const RELICS: readonly RelicDef[] = [
  { id: 'health_ward', rarity: 'common', immuneTo: ['healthcheck_off'], charges: null, namePt: 'Sentinela de saúde', nameEn: 'Health ward', effectPt: 'Imune a Health check desligado; quedas atrás de balanceador erram metade.', effectEn: 'Immune to Health check off; crashes behind a balancer fail half as much.' },
  { id: 'autoscaler', rarity: 'rare', charges: null, namePt: 'Anel de autoscaling', nameEn: 'Autoscaling ring', effectPt: 'Computação com +20\u00a0% de capacidade.', effectEn: 'Compute nodes get +20% capacity.' },
  { id: 'coalescing', rarity: 'magic', charges: null, namePt: 'Coalescência de requests', nameEn: 'Request coalescing', effectPt: 'Avalanche e purge deixam o hit rate em 50\u00a0% em vez de 0.', effectEn: 'Stampede and purge leave the hit rate at 50% instead of 0.' },
  { id: 'reserved', rarity: 'magic', charges: null, namePt: 'Instâncias reservadas', nameEn: 'Reserved instances', effectPt: 'Custo fixo de computação × 0,7.', effectEn: 'Fixed compute cost × 0.7.' },
  { id: 'warm_pool', rarity: 'common', immuneTo: ['cold_start'], charges: null, namePt: 'Pool aquecido', nameEn: 'Warm pool', effectPt: 'Imune a Partida a frio; serverless 20\u00a0% mais rápido.', effectEn: 'Immune to Cold start; serverless 20% faster.' },
  { id: 'circuit_breaker', rarity: 'rare', charges: null, namePt: 'Disjuntor', nameEn: 'Circuit breaker', effectPt: 'O gateway falha rápido: no máximo 1 retry dentro de 10\u00a0% de orçamento. Em Conexão instável, só as leituras que o cache do alvo tem viram sucesso.', effectEn: 'The gateway fails fast: at most 1 retry within a 10% budget. In Flaky link, only the reads the target\'s cache holds become successes.' },
  { id: 'replica_scroll', rarity: 'magic', charges: null, namePt: 'Pergaminho da réplica', nameEn: 'Replica scroll', effectPt: 'A primeira réplica extra de cada SQL não custa.', effectEn: 'The first extra replica of each SQL is free.' },
  { id: 'edge_amulet', rarity: 'magic', charges: null, namePt: 'Amuleto da borda', nameEn: 'Edge amulet', effectPt: 'CDN com +5 pp de hit rate; com CDN, o atraso extra de rede cai pela metade.', effectEn: 'CDN gets +5 pp hit rate; with a CDN, extra network delay is halved.' },
  { id: 'dlq_talisman', rarity: 'common', charges: null, namePt: 'Talismã da DLQ', nameEn: 'DLQ talisman', effectPt: 'Workers se comportam como se tivessem DLQ.', effectEn: 'Workers behave as if they had a DLQ.' },
  { id: 'budget_flask', rarity: 'rare', charges: null, namePt: 'Frasco de error budget', nameEn: 'Error budget flask', effectPt: 'Error budget da onda × 1,5.', effectEn: 'Wave error budget × 1.5.' },
  { id: 'stone_heart', rarity: 'common', charges: null, namePt: 'Coração de pedra', nameEn: 'Stone heart', effectPt: 'Integridade máxima +25 (e cura 25).', effectEn: 'Max Integrity +25 (and heals 25).' },
  { id: 'multi_az_sigil', rarity: 'rare', charges: null, namePt: 'Selo multi-AZ', nameEn: 'Multi-AZ sigil', effectPt: 'Em Zona fora do ar, nós com 2 réplicas perdem 1/3 como se tivessem 3.', effectEn: 'In Zone outage, nodes with 2 replicas lose 1/3 as if they had 3.' },
  { id: 'astrolabe', rarity: 'magic', charges: null, namePt: 'Astrolábio', nameEn: 'Astrolabe', effectPt: 'As cartas mostram os números previstos (disponibilidade mínima, p99 máximo).', effectEn: 'Cards show the forecast numbers (minimum availability, maximum p99).' },
  { id: 'fate_die', rarity: 'magic', charges: null, namePt: 'Dado do destino', nameEn: 'Fate die', effectPt: 'Uma troca de mão por ciclo.', effectEn: 'One hand reroll per cycle.' },
  { id: 'veto_seal', rarity: 'unique', charges: 1, namePt: 'Selo do veto', nameEn: 'Veto seal', effectPt: 'Remove uma maldição ativa (uma vez).', effectEn: 'Removes one active curse (once).' },
  { id: 'merchant_purse', rarity: 'common', charges: null, namePt: 'Bolsa do mercador', nameEn: "Merchant's purse", effectPt: '+10\u00a0% em toda recompensa de Tesouro.', effectEn: '+10% on every Treasure reward.' },
];

const BY_ID = new Map(RELICS.map((r) => [r.id, r]));

export function getRelic(id: string): RelicDef | undefined {
  return BY_ID.get(id as RelicId);
}

import type { ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import type { ComponentType } from '../schema/component-types';
import type { ReqCoverageItem } from '../schema/judge';
import type { Locale } from '../schema/problem';
import { percentText } from '../i18n/percent';
import { normalizeGraph, resolveIngressRps } from '../schema/normalize-graph';
import type { MissionWorkload } from '../missions/types';
import { withMissionWorkload } from '../missions/mission-load';
import { evaluateSimulation, type SimulationEvaluation } from '../simulation/evaluate-simulation';
import { findHeadroom, type Headroom } from '../simulation/headroom';

/** Capability a declared requirement asks the architecture to provide (AD-036). */
export type RequirementCapability =
  | 'write_path'
  | 'read_path'
  | 'uniqueness'
  | 'latency'
  | 'throughput'
  | 'availability'
  | 'consistency'
  | 'async_processing'
  | 'realtime'
  | 'search'
  | 'media'
  | 'auth'
  | 'rate_limit'
  | 'observability'
  | 'geo';

export interface RequirementCoverageInput {
  requirements: { functional: string[]; nonFunctional: string[] };
  graph: ArchitectureGraph;
  locale: Locale;
  /** The mission load (AD-069): latency, availability and throughput are measured there. Without it, the graph's own load. */
  workload?: MissionWorkload;
}

type Status = ReqCoverageItem['status'];

const STATUS_RANK: Record<Status, number> = { missing: 0, partial: 1, covered: 2 };

/** Canonical order — decides which capability explains a tie in worst-status aggregation. */
const CAPABILITY_ORDER: RequirementCapability[] = [
  'write_path',
  'read_path',
  'uniqueness',
  'consistency',
  'latency',
  'throughput',
  'availability',
  'async_processing',
  'realtime',
  'search',
  'media',
  'auth',
  'rate_limit',
  'observability',
  'geo',
];

/** Keyword fragments (accent-free, lowercase) that map free-text requirements to capabilities. */
const CAPABILITY_KEYWORDS: Record<RequirementCapability, string[]> = {
  write_path: [
    'encurtar',
    'criar',
    'gerar',
    'generate',
    'cadastr',
    'postar',
    'publicar',
    'enviar',
    'salvar',
    'registrar',
    'escrit',
    'escrever',
    'gravar',
    'shorten',
    'create',
    'write',
    'submit',
    'post ',
    'save',
    'register',
    'insert',
  ],
  read_path: [
    'redirec',
    'acessar',
    'consultar',
    'visualizar',
    'ler ',
    'leitura',
    'listar',
    'feed',
    'assistir',
    'redirect',
    'read',
    'view',
    'fetch',
    'browse',
    'watch',
    'stream',
    'list ',
  ],
  uniqueness: [
    'colisao',
    'unico',
    'unica',
    'duplicad',
    'idempot',
    'collision',
    'unique',
    'duplicate',
  ],
  latency: [
    ' ms',
    'latenc',
    'percentil',
    'percentile',
    'p99',
    'p95',
    'tempo de resposta',
    'response time',
  ],
  throughput: [
    'rps',
    'qps',
    'por segundo',
    'per second',
    '/s ',
    'pico',
    'peak',
    'throughput',
    'vazao',
    'simultane',
    'concurrent',
    'escala',
    'scale',
  ],
  availability: [
    'disponibilidade',
    'availability',
    'uptime',
    '99,9',
    '99.9',
    '99,99',
    '99.99',
    'failover',
    'tolerancia a falha',
    'fault toleran',
    'resilien',
    'sem downtime',
  ],
  consistency: ['consistenc', 'consistency', 'transaca', 'transaction', 'acid', 'integridade'],
  async_processing: [
    'assincron',
    'async',
    'fila',
    'queue',
    'background',
    'batch',
    'processamento em segundo plano',
    'worker',
  ],
  realtime: ['tempo real', 'real time', 'realtime', 'websocket', 'push', 'ao vivo', 'live'],
  search: ['busca', 'buscar por', 'pesquis', 'search', 'full-text', 'full text', 'indexa'],
  media: [
    'upload',
    'video',
    'imagem',
    'foto',
    'arquivo',
    'midia',
    'media',
    'image',
    'file',
    'thumbnail',
  ],
  auth: ['login', 'autentic', 'authentic', 'auth', 'senha', 'password', 'oauth', 'permiss'],
  rate_limit: ['rate limit', 'limite de taxa', 'throttl', 'abuso', 'abuse', 'quota', 'spam'],
  observability: [
    'monitor',
    'metrica',
    'metric',
    'log',
    'observabilidade',
    'observability',
    'alerta',
    'alert',
    'trace',
  ],
  geo: ['geografic', 'geographic', 'multi-regia', 'multi regia', 'multi-region', 'global', 'regio'],
};

const CLIENT_TYPES: ReadonlySet<ComponentType> = new Set(['client_web', 'client_mobile']);
const STORE_TYPES: ReadonlySet<ComponentType> = new Set(['sql_db', 'nosql_db', 'object_storage']);
const APP_TYPES: ReadonlySet<ComponentType> = new Set([
  'app_server',
  'serverless',
  'microservice',
]);
const CACHE_TYPES: ReadonlySet<ComponentType> = new Set(['cache_redis', 'cdn']);
const QUEUE_TYPES: ReadonlySet<ComponentType> = new Set(['message_queue', 'kafka', 'pub_sub']);

const CODE_STRATEGY_PATTERN =
  /base62|base 62|hash|uuid|snowflake|kgs|key generation|unique|unico|unica|colisao/i;

/** Lowercase + strip diacritics so "colisão" and "COLISAO" match the same keywords. */
function normalizeRequirementText(text: string): string {
  return ` ${text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9,./%]+/g, ' ')
    .trim()} `;
}

/** Map a free-text requirement to the capabilities it demands (may be several, may be none). */
export function classifyRequirement(text: string): RequirementCapability[] {
  const haystack = normalizeRequirementText(text);
  const matched: RequirementCapability[] = [];
  for (const capability of CAPABILITY_ORDER) {
    if (CAPABILITY_KEYWORDS[capability].some((keyword) => haystack.includes(keyword))) {
      matched.push(capability);
    }
  }
  return matched;
}

interface GraphFacts {
  hasClient: boolean;
  hasStore: boolean;
  hasApp: boolean;
  hasCache: boolean;
  hasCdn: boolean;
  hasGateway: boolean;
  storeReachable: boolean;
  storeViaApp: boolean;
  storeWithCache: boolean;
  uniquenessSignal: boolean;
  strongConsistency: boolean;
  hasQueue: boolean;
  hasWorker: boolean;
  hasRealtime: boolean;
  hasSearch: boolean;
  hasObjectStorage: boolean;
  hasAuth: boolean;
  gatewayAuthRequired: boolean;
  hasRateLimiter: boolean;
  hasMonitoring: boolean;
  hasLogging: boolean;
  multiRegionStorage: boolean;
}

function nodesOfSet(nodes: ComponentNode[], types: ReadonlySet<ComponentType>): ComponentNode[] {
  return nodes.filter((node) => types.has(node.type));
}

function buildAdjacency(graph: ArchitectureGraph): Map<string, string[]> {
  const adjacency = new Map<string, string[]>();
  for (const node of graph.nodes) {
    adjacency.set(node.id, []);
  }
  for (const edge of graph.edges) {
    adjacency.get(edge.from)?.push(edge.to);
    if (edge.direction === 'bidirectional') {
      adjacency.get(edge.to)?.push(edge.from);
    }
  }
  return adjacency;
}

function hasUniquenessSignal(stores: ComponentNode[]): boolean {
  return stores.some((store) => {
    if (store.config?.kind === 'sql_db' && store.config.partitionKey) {
      return true;
    }
    const notes = `${store.implementationNotes ?? store.note ?? ''} ${store.label}`;
    return CODE_STRATEGY_PATTERN.test(notes);
  });
}

function hasStrongConsistency(stores: ComponentNode[]): boolean {
  return stores.some((store) => {
    if (store.config?.kind === 'sql_db') {
      return store.config.consistency === 'strong';
    }
    if (store.config?.kind === 'nosql_db') {
      return store.config.consistency === 'quorum' || store.config.consistency === 'all';
    }
    return false;
  });
}

/** Walk client → … → store paths, tracking whether an app tier and a cache were crossed. */
function collectPathFacts(graph: ArchitectureGraph): {
  storeReachable: boolean;
  storeViaApp: boolean;
  storeWithCache: boolean;
} {
  const typeById = new Map(graph.nodes.map((node) => [node.id, node.type]));
  const adjacency = buildAdjacency(graph);
  const clients = graph.nodes.filter((node) => CLIENT_TYPES.has(node.type)).map((node) => node.id);

  let storeReachable = false;
  let storeViaApp = false;
  let storeWithCache = false;

  type State = { id: string; seenApp: boolean; seenCache: boolean };
  const queue: State[] = clients.map((id) => ({ id, seenApp: false, seenCache: false }));
  const visited = new Set<string>();

  while (queue.length > 0) {
    const state = queue.shift()!;
    const key = `${state.id}:${state.seenApp ? 1 : 0}:${state.seenCache ? 1 : 0}`;
    if (visited.has(key)) {
      continue;
    }
    visited.add(key);

    const type = typeById.get(state.id);
    if (!type) {
      continue;
    }
    const seenApp = state.seenApp || APP_TYPES.has(type);
    const seenCache = state.seenCache || CACHE_TYPES.has(type);

    if (STORE_TYPES.has(type)) {
      storeReachable = true;
      if (seenApp) {
        storeViaApp = true;
      }
      if (seenCache) {
        storeWithCache = true;
      }
    }

    for (const next of adjacency.get(state.id) ?? []) {
      queue.push({ id: next, seenApp, seenCache });
    }
  }

  return { storeReachable, storeViaApp, storeWithCache };
}

function collectGraphFacts(normalized: ArchitectureGraph): GraphFacts {
  const nodes = normalized.nodes;
  const stores = nodesOfSet(nodes, STORE_TYPES);
  const apps = nodesOfSet(nodes, APP_TYPES);
  const caches = nodesOfSet(nodes, CACHE_TYPES);
  const paths = collectPathFacts(normalized);
  const gateways = nodes.filter((node) => node.type === 'api_gateway');
  const objectStores = nodes.filter((node) => node.type === 'object_storage');

  return {
    hasClient: nodes.some((node) => CLIENT_TYPES.has(node.type)),
    hasStore: stores.length > 0,
    hasApp: apps.length > 0,
    hasCache: caches.length > 0,
    hasCdn: nodes.some((node) => node.type === 'cdn'),
    hasGateway: gateways.length > 0,
    storeReachable: paths.storeReachable,
    storeViaApp: paths.storeViaApp,
    storeWithCache: paths.storeWithCache,
    uniquenessSignal: hasUniquenessSignal(stores),
    strongConsistency: hasStrongConsistency(stores),
    hasQueue: nodes.some((node) => QUEUE_TYPES.has(node.type)),
    hasWorker: nodes.some((node) => node.type === 'worker'),
    hasRealtime: nodes.some(
      (node) => node.type === 'websocket_gateway' || node.type === 'pub_sub',
    ),
    hasSearch: nodes.some((node) => node.type === 'search_engine'),
    hasObjectStorage: objectStores.length > 0,
    hasAuth: nodes.some((node) => node.type === 'auth_service'),
    gatewayAuthRequired: gateways.some(
      (node) => node.config?.kind === 'api_gateway' && node.config.authRequired,
    ),
    hasRateLimiter: nodes.some((node) => node.type === 'rate_limiter'),
    hasMonitoring: nodes.some((node) => node.type === 'monitoring'),
    hasLogging: nodes.some((node) => node.type === 'logging'),
    multiRegionStorage: objectStores.some(
      (node) => node.config?.kind === 'object_storage' && node.config.replication === 'multi_region',
    ),
  };
}

function rank(covered: boolean, partial: boolean): Status {
  if (covered) {
    return 'covered';
  }
  return partial ? 'partial' : 'missing';
}

/**
 * Capabilities proven by the simulation at the load, never by the drawing's shape (VEREDITO, Juiz). When a
 * requirement names one, only the measured ones decide: "redirect in 100 ms" is about the p99, not about a cache.
 */
const MEASURED: ReadonlySet<RequirementCapability> = new Set(['latency', 'availability', 'throughput']);

export const DEFAULT_LATENCY_TARGET_MS = 200;
export const DEFAULT_AVAILABILITY_TARGET = 99.9;
/** Within this factor of the promise the clause is partial: close, not delivered. */
const LATENCY_PARTIAL_FACTOR = 2;
const AVAILABILITY_PARTIAL_FACTOR = 10;
const THROUGHPUT_PARTIAL_SHARE = 0.5;

/** Lazily runs the engine once per graph, and the capacity search only when a throughput clause asks. */
class MeasuredLoad {
  private evaluation?: SimulationEvaluation;
  private headroom?: Headroom | null;

  constructor(
    readonly graph: ArchitectureGraph,
    readonly atMissionLoad: boolean,
    readonly runnable: boolean,
  ) {}

  sim(): SimulationEvaluation {
    return (this.evaluation ??= evaluateSimulation(this.graph));
  }

  capacity(): Headroom | null {
    if (this.headroom === undefined) this.headroom = findHeadroom(this.graph);
    return this.headroom;
  }

  loadRps(): number {
    return this.graph.simulation ? resolveIngressRps(this.graph.simulation) : 0;
  }
}

function parseNumber(raw: string): number {
  const thousands = /^\d{1,3}([.,\s]\d{3})+$/.test(raw);
  return Number(thousands ? raw.replace(/[.,\s]/g, '') : raw.replace(',', '.'));
}

/** The p99 target in ms a requirement states ("100 ms", "1 s"), if any. */
export function latencyTargetMs(text: string): number | null {
  const ms = text.match(/(\d+(?:[.,]\d+)?)\s*ms\b/i);
  if (ms) return parseNumber(ms[1]!);
  const sec = text.match(/(\d+(?:[.,]\d+)?)\s*(?:s|seg|segundos?|seconds?)\b(?!\s*\/)/i);
  return sec ? parseNumber(sec[1]!) * 1000 : null;
}

/** The availability percentage a requirement states ("99,9%"), if any. */
export function availabilityTarget(text: string): number | null {
  const m = text.match(/(\d{2}(?:[.,]\d+)?)\s*%/);
  return m ? parseNumber(m[1]!) : null;
}

const SCALE: Record<string, number> = { k: 1e3, mil: 1e3, m: 1e6, mi: 1e6, milhao: 1e6, milhoes: 1e6, million: 1e6, millions: 1e6 };

/** Sum of the rates a requirement states ("1.000 escritas/s e 100.000 leituras/s" = 101.000), if any. */
export function throughputTarget(text: string): number | null {
  const plain = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const re = /(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(k|mil|milhoes|milhao|millions?|mi|m)?\b\s*(?:de\s+)?(?:[a-z]+\s*)?(?:rps|qps|req\/s|\/s\b|por segundo|per second)/g;
  let total = 0;
  for (const m of plain.matchAll(re)) total += parseNumber(m[1]!) * (m[2] ? SCALE[m[2]] ?? 1 : 1);
  return total > 0 ? total : null;
}

interface Verdict {
  status: Status;
  /** The measured number behind the verdict, shown to the player (AD-068). */
  explanation?: string;
}

function fmt(value: number, locale: Locale, digits = 0): string {
  return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: digits }).format(value);
}

function where(load: MeasuredLoad, locale: Locale): string {
  if (locale === 'en') return load.atMissionLoad ? 'at the mission load' : 'at the simulated load';
  return load.atMissionLoad ? 'na carga da missão' : 'na carga simulada';
}

function notRunnable(locale: Locale): Verdict {
  return {
    status: 'missing',
    explanation:
      locale === 'en'
        ? 'Nothing to measure: no client sends traffic into the drawing, so the engine has no p99, availability or capacity.'
        : 'Nada pra medir: nenhum cliente manda tráfego pro desenho, então o motor não tem p99, disponibilidade nem capacidade.',
  };
}

function pickP99(text: string, sim: SimulationEvaluation): number {
  const caps = classifyRequirement(text);
  const read = caps.includes('read_path');
  const write = caps.includes('write_path');
  if (read && !write && sim.readLatency.p99 > 0) return sim.readLatency.p99;
  if (write && !read && sim.writeLatency.p99 > 0) return sim.writeLatency.p99;
  return sim.p99LatencyMs;
}

function measure(capability: RequirementCapability, text: string, load: MeasuredLoad, locale: Locale): Verdict {
  if (!load.runnable) return notRunnable(locale);
  const at = where(load, locale);
  const en = locale === 'en';
  switch (capability) {
    case 'latency': {
      const stated = latencyTargetMs(text);
      const target = stated ?? DEFAULT_LATENCY_TARGET_MS;
      const p99 = pickP99(text, load.sim());
      const ok = p99 <= target;
      const status = rank(ok, p99 <= target * LATENCY_PARTIAL_FACTOR);
      const fallback = stated == null ? (en ? ` (no number in the requirement: target ${fmt(target, locale)} ms)` : ` (sem número no requisito: meta de ${fmt(target, locale)} ms)`) : '';
      return {
        status,
        explanation: en
          ? `Simulated p99 ${fmt(p99, locale)} ms ${ok ? '≤' : '>'} ${fmt(target, locale)} ms ${at}${fallback}.`
          : `p99 simulado ${fmt(p99, locale)} ms ${ok ? '≤' : '>'} ${fmt(target, locale)} ms ${at}${fallback}.`,
      };
    }
    case 'availability': {
      const stated = availabilityTarget(text);
      const target = stated ?? load.graph.simulation?.targetAvailability ?? DEFAULT_AVAILABILITY_TARGET;
      const availability = load.sim().availability;
      const ok = availability >= target;
      const budget = Math.max(1e-6, 100 - target);
      const status = rank(ok, 100 - availability <= budget * AVAILABILITY_PARTIAL_FACTOR);
      return {
        status,
        explanation: en
          ? `Simulated availability ${fmt(availability, locale, 3)}% ${ok ? '≥' : '<'} ${fmt(target, locale, 3)}% ${at}.`
          : `Disponibilidade simulada ${percentText(fmt(availability, locale, 3), locale)} ${ok ? '≥' : '<'} ${percentText(fmt(target, locale, 3), locale)} ${at}.`,
      };
    }
    case 'throughput': {
      const target = throughputTarget(text) ?? load.loadRps();
      const headroom = load.capacity();
      if (!headroom || target <= 0) return notRunnable(locale);
      const ok = headroom.maxRps >= target;
      const status = rank(ok, headroom.maxRps >= target * THROUGHPUT_PARTIAL_SHARE);
      const neck = headroom.bottleneckLabel ? (en ? `, bottleneck: ${headroom.bottleneckLabel}` : `, gargalo: ${headroom.bottleneckLabel}`) : '';
      return {
        status,
        explanation: en
          ? `Simulated capacity ${fmt(headroom.maxRps, locale)} RPS${neck} ${ok ? '≥' : '<'} ${fmt(target, locale)} RPS.`
          : `Capacidade simulada ${fmt(headroom.maxRps, locale)} RPS${neck} ${ok ? '≥' : '<'} ${fmt(target, locale)} RPS.`,
      };
    }
    default:
      return { status: 'missing' };
  }
}

function evaluateCapability(capability: RequirementCapability, facts: GraphFacts): Status {
  switch (capability) {
    case 'write_path':
      if (!facts.hasClient) {
        return rank(facts.hasStore && facts.hasApp, facts.hasStore);
      }
      return rank(facts.storeViaApp, facts.storeReachable);
    case 'read_path':
      if (!facts.hasClient) {
        return rank(facts.hasStore && facts.hasCache, facts.hasStore);
      }
      return rank(facts.storeWithCache, facts.storeReachable);
    case 'uniqueness':
      return rank(facts.hasStore && facts.uniquenessSignal, facts.hasStore);
    case 'consistency':
      return rank(facts.hasStore && facts.strongConsistency, facts.hasStore);
    case 'async_processing':
      return rank(facts.hasQueue && facts.hasWorker, facts.hasQueue || facts.hasWorker);
    case 'realtime':
      return rank(facts.hasRealtime, false);
    case 'search':
      return rank(facts.hasSearch, false);
    case 'media':
      return rank(facts.hasObjectStorage && facts.hasCdn, facts.hasObjectStorage);
    case 'auth':
      return rank(facts.hasAuth || facts.gatewayAuthRequired, facts.hasGateway);
    case 'rate_limit':
      return rank(facts.hasRateLimiter, facts.hasGateway);
    case 'observability':
      return rank(
        facts.hasMonitoring && facts.hasLogging,
        facts.hasMonitoring || facts.hasLogging,
      );
    case 'geo':
      return rank(facts.hasCdn && facts.multiRegionStorage, facts.hasCdn);
    default:
      return 'missing';
  }
}

const CAPABILITY_DETAIL: Record<RequirementCapability, Record<Locale, string>> = {
  write_path: {
    'pt-BR': 'Caminho de escrita cliente → app → armazenamento',
    en: 'Write path client → app tier → store',
  },
  read_path: {
    'pt-BR': 'Caminho de leitura com cache/CDN antes do banco',
    en: 'Read path with cache/CDN before the database',
  },
  uniqueness: {
    'pt-BR': 'Estratégia de chave única no armazenamento (partition key ou nota de geração de código)',
    en: 'Unique key strategy in the store (partition key or code-generation note)',
  },
  consistency: {
    'pt-BR': 'Consistência forte / quórum no armazenamento',
    en: 'Strong / quorum consistency in the store',
  },
  latency: {
    'pt-BR': 'p99 simulado dentro da meta',
    en: 'Simulated p99 within the target',
  },
  throughput: {
    'pt-BR': 'Capacidade simulada acima da vazão pedida',
    en: 'Simulated capacity above the requested throughput',
  },
  availability: {
    'pt-BR': 'Disponibilidade simulada dentro da meta',
    en: 'Simulated availability within the target',
  },
  async_processing: {
    'pt-BR': 'Fila/stream com worker consumindo',
    en: 'Queue/stream with a consuming worker',
  },
  realtime: {
    'pt-BR': 'Gateway WebSocket ou pub/sub para entrega em tempo real',
    en: 'WebSocket gateway or pub/sub for realtime delivery',
  },
  search: {
    'pt-BR': 'Search engine dedicado para consultas',
    en: 'Dedicated search engine for queries',
  },
  media: {
    'pt-BR': 'Object storage para mídia com CDN na borda',
    en: 'Object storage for media with a CDN at the edge',
  },
  auth: {
    'pt-BR': 'Serviço de autenticação ou gateway exigindo auth',
    en: 'Auth service or gateway enforcing authentication',
  },
  rate_limit: {
    'pt-BR': 'Rate limiter protegendo a entrada',
    en: 'Rate limiter protecting ingress',
  },
  observability: {
    'pt-BR': 'Monitoring e logging instrumentando o sistema',
    en: 'Monitoring and logging instrumenting the system',
  },
  geo: {
    'pt-BR': 'CDN e armazenamento multi-região',
    en: 'CDN plus multi-region storage',
  },
};

const STATUS_SUFFIX: Record<Status, Record<Locale, string>> = {
  covered: {
    'pt-BR': 'está presente no grafo enviado.',
    en: 'is present in the submitted graph.',
  },
  partial: {
    'pt-BR': 'aparece só em parte — reforce os componentes ou o caminho que faltam.',
    en: 'is only partly there — reinforce the missing components or path.',
  },
  missing: {
    'pt-BR': 'não foi encontrado no grafo enviado.',
    en: 'was not found in the submitted graph.',
  },
};

const UNVERIFIABLE_EXPLANATION: Record<Locale, string> = {
  'pt-BR':
    'Requisito genérico: não foi possível verificar automaticamente pelo grafo — use o feedback textual do juiz.',
  en: 'Generic requirement: not automatically verifiable from the graph — rely on the judge narrative.',
};

function explain(capability: RequirementCapability, status: Status, locale: Locale): string {
  return `${CAPABILITY_DETAIL[capability][locale]} ${STATUS_SUFFIX[status][locale]}`;
}

function coverRequirement(
  requirement: string,
  type: ReqCoverageItem['type'],
  facts: GraphFacts,
  load: MeasuredLoad,
  locale: Locale,
): ReqCoverageItem {
  const capabilities = classifyRequirement(requirement);
  if (capabilities.length === 0) {
    return {
      requirement,
      type,
      status: 'partial',
      explanation: UNVERIFIABLE_EXPLANATION[locale],
    };
  }

  const measured = capabilities.filter((capability) => MEASURED.has(capability));
  let worst: { capability: RequirementCapability; verdict: Verdict } | null = null;
  for (const capability of measured.length > 0 ? measured : capabilities) {
    const verdict = MEASURED.has(capability)
      ? measure(capability, requirement, load, locale)
      : { status: evaluateCapability(capability, facts) };
    if (!worst || STATUS_RANK[verdict.status] < STATUS_RANK[worst.verdict.status]) {
      worst = { capability, verdict };
    }
  }

  return {
    requirement,
    type,
    status: worst!.verdict.status,
    explanation: worst!.verdict.explanation ?? explain(worst!.capability, worst!.verdict.status, locale),
  };
}

/**
 * Requirement coverage (AD-036, AD-070 emenda): shape capabilities (paths, queue, search…) from the drawing;
 * latency, availability and throughput from the engine at the mission load against the requirement's number.
 * One entry per declared requirement, in declaration order (functional first).
 */
export function analyzeRequirementCoverage(input: RequirementCoverageInput): ReqCoverageItem[] {
  const graph = input.workload ? withMissionWorkload(input.graph, input.workload) : normalizeGraph(input.graph);
  const facts = collectGraphFacts(graph);
  const runnable = facts.hasClient && graph.edges.length > 0;
  const load = new MeasuredLoad(graph, input.workload != null, runnable);
  const items: ReqCoverageItem[] = [];

  for (const requirement of input.requirements.functional) {
    items.push(coverRequirement(requirement, 'functional', facts, load, input.locale));
  }
  for (const requirement of input.requirements.nonFunctional) {
    items.push(coverRequirement(requirement, 'nonFunctional', facts, load, input.locale));
  }

  return items;
}

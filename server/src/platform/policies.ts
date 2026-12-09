import type { ApiPolicy } from './request-guard';
import type { RateWindow } from './rate-limit';

const KB = 1024;
const minute = (max: number, global = false): RateWindow => ({ windowSec: 60, max, global });
const hour = (max: number, global = true): RateWindow => ({ windowSec: 3600, max, global });
const day = (max: number): RateWindow => ({ windowSec: 86_400, max, global: true });

/** Links curtos publicados por IP e dia (AD-125). */
export const SHARE_PUBLISHES_PER_DAY = 20;

/** Envios de corrida do Ultimato por usuário e hora (AD-058). */
export const ROGUE_SUBMITS_PER_HOUR = 10;

/**
 * Limites por rota. Janela `global` conta no KV (1 comando do Upstash por requisição e por sujeito);
 * as outras ficam na memória da instância. Por isso o KV entra onde o abuso custa (IA, escrita, login)
 * e as leituras ficam só na memória e no cache da CDN.
 */
export const API_POLICIES = {
  judge: {
    name: 'judge',
    methods: ['POST'],
    maxBodyBytes: 256 * KB,
    ipLimits: [minute(6), hour(40)],
    userLimits: [minute(4), hour(30)],
  },
  mentor: {
    name: 'mentor',
    methods: ['POST'],
    maxBodyBytes: 256 * KB,
    ipLimits: [minute(10), hour(80)],
    userLimits: [minute(8), hour(60)],
  },
  auth: {
    name: 'auth',
    methods: ['GET', 'POST'],
    maxBodyBytes: 1024 * KB,
    ipLimits: [minute(40), hour(300)],
  },
  sessions: {
    name: 'sessions',
    methods: ['GET', 'PUT'],
    maxBodyBytes: 512 * KB,
    ipLimits: [minute(60)],
    userLimits: [minute(40), hour(600)],
  },
  progress: {
    name: 'progress',
    methods: ['GET', 'PUT'],
    maxBodyBytes: 128 * KB,
    ipLimits: [minute(30)],
    userLimits: [minute(20), hour(300)],
  },
  rogueSubmit: { ...aiRoute('rogue', 1024 * KB), userLimits: [minute(4), hour(ROGUE_SUBMITS_PER_HOUR)] },
  rogueRead: readRoute('rogue-read'),
  sharePublish: {
    name: 'share',
    methods: ['POST'],
    maxBodyBytes: 64 * KB,
    ipLimits: [minute(5), day(SHARE_PUBLISHES_PER_DAY)],
  },
  shareRead: { ...readRoute('share-read', 300), ipLimits: [minute(120)] },
  cron: {
    name: 'cron',
    methods: ['GET', 'POST'],
    maxBodyBytes: 4 * KB,
    ipLimits: [minute(5)],
  },
  health: {
    name: 'health',
    methods: ['GET', 'HEAD'],
    maxBodyBytes: 1 * KB,
    ipLimits: [minute(30)],
    publicCache: { sMaxAgeSec: 15, staleWhileRevalidateSec: 60 },
  },
} as const satisfies Record<string, ApiPolicy>;

/**
 * Pontos de partida para rotas novas: `aiRoute` para quem chama IA (rígido, global), `writeRoute`
 * para escrita com usuário, `readRoute` para leitura pública com cache na CDN.
 */
export function aiRoute(name: string, maxBodyBytes = 256 * KB): ApiPolicy {
  return { name, methods: ['POST'], maxBodyBytes, ipLimits: [minute(6), hour(40)], userLimits: [minute(4), hour(30)] };
}

export function writeRoute(name: string, methods: readonly string[], maxBodyBytes = 128 * KB): ApiPolicy {
  return { name, methods, maxBodyBytes, ipLimits: [minute(30)], userLimits: [minute(20), hour(300)] };
}

export function readRoute(name: string, sMaxAgeSec = 30): ApiPolicy {
  return {
    name,
    methods: ['GET', 'HEAD'],
    maxBodyBytes: 1 * KB,
    ipLimits: [minute(60)],
    publicCache: { sMaxAgeSec, staleWhileRevalidateSec: sMaxAgeSec * 10 },
  };
}

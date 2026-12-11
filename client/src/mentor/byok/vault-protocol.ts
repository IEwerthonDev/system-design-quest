import type { ProviderId } from './providers';

export const VAULT_CHANNEL = 'sdq-vault-v1';

export type ToVault =
  | { channel: typeof VAULT_CHANNEL; type: 'init'; locale: 'en' | 'pt-BR'; sealed: string | null }
  | { channel: typeof VAULT_CHANNEL; type: 'ask'; id: string; prompt: string }
  /** Paleta da página (AD-144): o quadro isolado não lê o localStorage do jogo. */
  | { channel: typeof VAULT_CHANNEL; type: 'theme'; palette: string | null; states: string | null };

export type FromVault =
  | { channel: typeof VAULT_CHANNEL; type: 'ready' }
  | { channel: typeof VAULT_CHANNEL; type: 'state'; active: boolean; locked: boolean; provider: ProviderId | null; model: string | null }
  | { channel: typeof VAULT_CHANNEL; type: 'store'; sealed: string | null }
  | { channel: typeof VAULT_CHANNEL; type: 'resize'; height: number }
  | { channel: typeof VAULT_CHANNEL; type: 'answer'; id: string; ok: true; text: string }
  | { channel: typeof VAULT_CHANNEL; type: 'answer'; id: string; ok: false; error: string };

export type Body<T> = T extends unknown ? Omit<T, 'channel'> : never;

export const MAX_PROMPT_CHARS = 60_000;

export function isVaultMessage(data: unknown): data is { channel: string; type: string } {
  return typeof data === 'object' && data !== null && (data as { channel?: unknown }).channel === VAULT_CHANNEL && typeof (data as { type?: unknown }).type === 'string';
}

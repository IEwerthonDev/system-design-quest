import type { ProviderId } from './providers';
import { PALETTE_CHANGE_EVENT } from '../../theme/palette-preference';
import { isVaultMessage, VAULT_CHANNEL, type Body, type FromVault, type ToVault } from './vault-protocol';

const SEALED_STORAGE_KEY = 'sdq-vault-sealed';
const ASK_TIMEOUT_MS = 70_000;

export interface VaultState {
  active: boolean;
  locked: boolean;
  provider: ProviderId | null;
  model: string | null;
}

export interface VaultClient {
  frame: HTMLIFrameElement;
  state(): VaultState;
  onState(listener: (state: VaultState) => void): void;
  setLocale(locale: 'en' | 'pt-BR'): void;
  ask(prompt: string): Promise<string>;
  destroy(): void;
}

export interface VaultClientOptions {
  src?: string;
  locale: 'en' | 'pt-BR';
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
}

function safeStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Parent side of the key vault. It never holds the API key: it shows the sandboxed frame,
 * keeps the passphrase-encrypted blob for it, and sends prompts through postMessage.
 */
export function mountVault(container: HTMLElement, options: VaultClientOptions): VaultClient {
  const storage = options.storage ?? safeStorage();
  const frame = document.createElement('iframe');
  frame.title = 'API key vault';
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.setAttribute('data-testid', 'mentor-vault-frame');
  frame.style.cssText = 'width:100%;border:0;display:block;height:420px;background:transparent;overflow:hidden';
  frame.src = options.src ?? '/vault.html';

  let current: VaultState = { active: false, locked: false, provider: null, model: null };
  let locale = options.locale;
  let ready = false;
  const listeners: Array<(state: VaultState) => void> = [];
  const pending = new Map<string, { resolve: (text: string) => void; reject: (err: Error) => void; timer: ReturnType<typeof setTimeout> }>();

  const post = (message: Body<ToVault>): void => {
    frame.contentWindow?.postMessage({ channel: VAULT_CHANNEL, ...message }, '*');
  };
  const init = (): void => post({ type: 'init', locale, sealed: storage?.getItem(SEALED_STORAGE_KEY) ?? null });
  const sendTheme = (): void => {
    const html = document.documentElement;
    frame.style.colorScheme = getComputedStyle(html).colorScheme || 'dark';
    if (ready) post({ type: 'theme', palette: html.dataset.palette ?? null, states: html.dataset.states ?? null });
  };

  const onMessage = (event: MessageEvent): void => {
    if (event.source !== frame.contentWindow || !isVaultMessage(event.data)) return;
    const message = event.data as FromVault;
    switch (message.type) {
      case 'ready':
        ready = true;
        init();
        sendTheme();
        break;
      case 'state':
        current = { active: message.active === true, locked: message.locked === true, provider: message.provider, model: message.model };
        listeners.forEach((l) => l(current));
        break;
      case 'store':
        if (typeof message.sealed === 'string' && message.sealed.length <= 20_000) storage?.setItem(SEALED_STORAGE_KEY, message.sealed);
        else storage?.removeItem(SEALED_STORAGE_KEY);
        break;
      case 'resize':
        if (Number.isFinite(message.height)) frame.style.height = `${Math.min(1600, Math.max(120, message.height))}px`;
        break;
      case 'answer': {
        const waiting = pending.get(message.id);
        if (!waiting) break;
        pending.delete(message.id);
        clearTimeout(waiting.timer);
        if (message.ok) waiting.resolve(String(message.text));
        else waiting.reject(new Error(String(message.error)));
        break;
      }
      default:
        break;
    }
  };
  window.addEventListener('message', onMessage);
  window.addEventListener(PALETTE_CHANGE_EVENT, sendTheme);
  sendTheme();
  container.append(frame);

  return {
    frame,
    state: () => current,
    onState(listener) {
      listeners.push(listener);
    },
    setLocale(next) {
      locale = next;
      if (ready) init();
    },
    ask(prompt) {
      if (!current.active) return Promise.reject(new Error('no_key'));
      const id = crypto.randomUUID();
      return new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error('timeout'));
        }, ASK_TIMEOUT_MS);
        pending.set(id, { resolve, reject, timer });
        post({ type: 'ask', id, prompt });
      });
    },
    destroy() {
      window.removeEventListener('message', onMessage);
      window.removeEventListener(PALETTE_CHANGE_EVENT, sendTheme);
      pending.forEach((p) => clearTimeout(p.timer));
      pending.clear();
      frame.remove();
    },
  };
}

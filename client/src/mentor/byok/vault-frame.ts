import './vault.css';
import { complete, PROVIDERS, ProviderError, validateConfig, type ByokConfig, type ProviderId } from './providers';
import { isPaletteId } from '../../theme/palettes';
import { parseSealed, seal, unseal, WrongPassphrase } from './vault-crypto';
import { isVaultMessage, MAX_PROMPT_CHARS, VAULT_CHANNEL, type Body, type FromVault, type ToVault } from './vault-protocol';

/**
 * Runs inside a sandboxed iframe with an opaque origin. The API key exists only in this
 * frame's memory: the game page cannot read it, and this page can only reach the hosts in its CSP.
 */
const PARENT_ORIGIN = new URL(import.meta.url).origin;
const MIN_PASSPHRASE = 10;
const ASK_TIMEOUT_MS = 60_000;

type Locale = 'en' | 'pt-BR';
const TEXT = {
  'pt-BR': {
    modelHint: 'Já vem um modelo padrão; troque se quiser. Lista em',
    provider: 'Provedor', model: 'Modelo', port: 'Porta do servidor local', key: 'Chave da API', remember: 'Lembrar neste navegador, protegida por senha',
    pass: 'Senha do cofre (mínimo de 10 caracteres)', save: 'Usar esta chave', remove: 'Remover chave', unlock: 'Destravar', unlockPass: 'Senha do cofre',
    active: 'Usando a sua IA', inactive: 'Nenhuma chave em uso', locked: 'Existe uma chave guardada. Digite a senha do cofre pra usar.',
    missing_key: 'Falta a chave da API.', missing_model: 'Falta o nome do modelo.', invalid_port: 'Porta inválida.', unknown_provider: 'Provedor desconhecido.',
    short_pass: 'A senha do cofre precisa de pelo menos 10 caracteres.', wrong_pass: 'Senha do cofre incorreta.', forget: 'Esquecer chave guardada',
    how: 'Como a sua chave é protegida',
    points: [
      'Este formulário roda num quadro isolado do resto do jogo (iframe com sandbox e origem própria). O código do jogo não consegue ler o que você digita aqui, nem a memória deste quadro.',
      'O quadro só consegue falar com os provedores de IA da lista. O navegador bloqueia qualquer outro destino (Content-Security-Policy), então a chave não tem pra onde vazar.',
      'A chave vai direto do seu navegador pro provedor, por HTTPS. Ela nunca passa pelo servidor do Systems Grimoire e nunca é gravada em log.',
      'Sem "lembrar", a chave fica só na memória e some quando você fecha a aba.',
      'Com "lembrar", ela é cifrada com AES-256-GCM usando uma chave derivada da sua senha (PBKDF2-SHA-256, 600 mil iterações). O jogo guarda só o texto cifrado; sem a senha ninguém abre, nem a gente.',
      'O que nenhum site consegue impedir: vírus ou extensão maliciosa no seu computador. Por isso, crie uma chave só pra cá, com limite de gasto, e revogue no painel do provedor quando quiser.',
    ],
  },
  en: {
    modelHint: 'A default model is filled in; change it if you like. List at',
    provider: 'Provider', model: 'Model', port: 'Local server port', key: 'API key', remember: 'Remember in this browser, protected by a passphrase',
    pass: 'Vault passphrase (at least 10 characters)', save: 'Use this key', remove: 'Remove key', unlock: 'Unlock', unlockPass: 'Vault passphrase',
    active: 'Using your AI', inactive: 'No key in use', locked: 'A key is stored. Type the vault passphrase to use it.',
    missing_key: 'The API key is missing.', missing_model: 'The model name is missing.', invalid_port: 'Invalid port.', unknown_provider: 'Unknown provider.',
    short_pass: 'The vault passphrase needs at least 10 characters.', wrong_pass: 'Wrong vault passphrase.', forget: 'Forget stored key',
    how: 'How your key is protected',
    points: [
      'This form runs in a frame isolated from the rest of the game (a sandboxed iframe with its own origin). The game code cannot read what you type here or this frame\'s memory.',
      'The frame can only talk to the AI providers on the list. The browser blocks every other destination (Content-Security-Policy), so the key has nowhere to leak to.',
      'The key goes straight from your browser to the provider over HTTPS. It never passes through the Systems Grimoire server and is never logged.',
      'Without "remember", the key lives only in memory and is gone when you close the tab.',
      'With "remember", it is encrypted with AES-256-GCM under a key derived from your passphrase (PBKDF2-SHA-256, 600k iterations). The game stores only the ciphertext; without the passphrase nobody can open it, including us.',
      'What no website can prevent: malware or a malicious extension on your computer. So create a key just for this, with a spending limit, and revoke it in the provider dashboard whenever you want.',
    ],
  },
} as const;

let locale: Locale = 'pt-BR';
let config: ByokConfig | null = null;
let sealedRaw: string | null = null;

const root = document.getElementById('vault')!;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.assign(node, props);
  return node;
}

const providerSelect = el('select');
for (const p of PROVIDERS) providerSelect.append(el('option', { value: p.id, textContent: p.label }));
const modelInput = el('input', { spellcheck: false, autocomplete: 'off' });
const portInput = el('input', { type: 'number', min: '1', max: '65535', value: '11434' });
const keyInput = el('input', { type: 'password', spellcheck: false, autocomplete: 'off' });
const rememberInput = el('input', { type: 'checkbox' });
const passInput = el('input', { type: 'password', autocomplete: 'new-password' });
const unlockInput = el('input', { type: 'password', autocomplete: 'current-password' });
const saveBtn = el('button', { type: 'button' });
const removeBtn = el('button', { type: 'button', className: 'quiet' });
const unlockBtn = el('button', { type: 'button' });
const forgetBtn = el('button', { type: 'button', className: 'quiet' });
const status = el('p', { className: 'status' });
status.setAttribute('role', 'status');
const how = el('details');
const howSummary = el('summary');
const howList = el('ul');
how.append(howSummary, howList);

const field = (control: HTMLElement): HTMLLabelElement => {
  const wrap = el('label');
  wrap.append(el('span'), control);
  return wrap;
};
const providerField = field(providerSelect);
const modelField = field(modelInput);
const modelHint = el('p', { className: 'hint' });
modelField.append(modelHint);
const portField = field(portInput);
const keyField = field(keyInput);
const rememberField = el('label', { className: 'check' });
const rememberText = el('span');
rememberField.append(rememberInput, rememberText);
const passField = field(passInput);
const unlockField = field(unlockInput);
const formRow = el('div', { className: 'row' });
formRow.append(saveBtn, removeBtn);
const unlockRow = el('div', { className: 'row' });
unlockRow.append(unlockBtn, forgetBtn);
const formBox = el('div', { className: 'box' });
formBox.append(providerField, modelField, portField, keyField, rememberField, passField, formRow);
const unlockBox = el('div', { className: 'box' });
unlockBox.append(unlockField, unlockRow);
root.append(unlockBox, formBox, status, how);

function send(message: Body<FromVault>): void {
  window.parent.postMessage({ channel: VAULT_CHANNEL, ...message }, PARENT_ORIGIN);
}

function meta() {
  return PROVIDERS.find((p) => p.id === providerSelect.value) ?? PROVIDERS[0]!;
}

function setStatus(text: string, tone: 'ok' | 'bad' | '' = ''): void {
  status.textContent = text;
  status.dataset.tone = tone;
}

function render(): void {
  const t = TEXT[locale];
  const locked = !config && sealedRaw !== null;
  [providerField, modelField, portField, keyField, passField, unlockField].forEach((f, i) => {
    f.firstElementChild!.textContent = [t.provider, t.model, t.port, t.key, t.pass, t.unlockPass][i]!;
  });
  rememberText.textContent = t.remember;
  saveBtn.textContent = t.save;
  removeBtn.textContent = t.remove;
  unlockBtn.textContent = t.unlock;
  forgetBtn.textContent = t.forget;
  howSummary.textContent = t.how;
  howList.replaceChildren(...t.points.map((point) => el('li', { textContent: point })));
  unlockBox.hidden = !locked;
  formBox.hidden = locked;
  portField.hidden = meta().id !== 'local';
  keyField.hidden = !meta().needsKey;
  passField.hidden = !rememberInput.checked;
  removeBtn.hidden = !config;
  keyInput.placeholder = meta().keyHint;
  modelInput.placeholder = meta().defaultModel;
  modelHint.textContent = meta().modelHint ? `${t.modelHint} ${meta().modelHint}` : '';
  modelHint.hidden = !meta().modelHint;
  if (!status.dataset.tone) {
    setStatus(config ? `${t.active}: ${meta().label} · ${config.model}` : locked ? t.locked : t.inactive, config ? 'ok' : '');
  }
  send({ type: 'state', active: !!config, locked, provider: config?.provider ?? null, model: config?.model ?? null });
  sendHeight();
}

/** Content height (not the viewport's): lets the parent size the iframe so nothing scrolls inside it. */
function sendHeight(): void {
  send({ type: 'resize', height: Math.ceil(root.getBoundingClientRect().height) + 4 });
}

function refresh(): void {
  status.dataset.tone = '';
  render();
}

providerSelect.addEventListener('change', () => {
  modelInput.value = meta().defaultModel;
  refresh();
});
rememberInput.addEventListener('change', refresh);
how.addEventListener('toggle', sendHeight);
if (typeof ResizeObserver === 'function') new ResizeObserver(sendHeight).observe(root);

saveBtn.addEventListener('click', () => {
  void (async () => {
    const t = TEXT[locale];
    const next: ByokConfig = {
      provider: providerSelect.value as ProviderId,
      model: modelInput.value.trim(),
      apiKey: keyInput.value.trim(),
      localPort: meta().id === 'local' ? Number(portInput.value) : undefined,
    };
    const problem = validateConfig(next);
    if (problem) {
      setStatus(t[problem], 'bad');
      return;
    }
    if (rememberInput.checked) {
      if (passInput.value.length < MIN_PASSPHRASE) {
        setStatus(t.short_pass, 'bad');
        return;
      }
      sealedRaw = JSON.stringify(await seal(JSON.stringify(next), passInput.value));
      send({ type: 'store', sealed: sealedRaw });
    } else {
      sealedRaw = null;
      send({ type: 'store', sealed: null });
    }
    config = next;
    keyInput.value = '';
    passInput.value = '';
    refresh();
  })();
});

removeBtn.addEventListener('click', () => {
  config = null;
  sealedRaw = null;
  keyInput.value = '';
  send({ type: 'store', sealed: null });
  refresh();
});

forgetBtn.addEventListener('click', () => {
  sealedRaw = null;
  unlockInput.value = '';
  send({ type: 'store', sealed: null });
  refresh();
});

unlockBtn.addEventListener('click', () => {
  void (async () => {
    const sealed = parseSealed(sealedRaw);
    if (!sealed) {
      sealedRaw = null;
      refresh();
      return;
    }
    try {
      const opened = JSON.parse(await unseal(sealed, unlockInput.value)) as ByokConfig;
      if (validateConfig(opened)) throw new WrongPassphrase();
      config = opened;
      providerSelect.value = opened.provider;
      modelInput.value = opened.model;
      rememberInput.checked = true;
      unlockInput.value = '';
      refresh();
    } catch {
      unlockInput.value = '';
      setStatus(TEXT[locale].wrong_pass, 'bad');
      render();
    }
  })();
});

async function answer(id: string, prompt: string): Promise<void> {
  if (!config) {
    send({ type: 'answer', id, ok: false, error: 'no_key' });
    return;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ASK_TIMEOUT_MS);
  try {
    const text = await complete(config, prompt, fetch, controller.signal);
    send({ type: 'answer', id, ok: true, text });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'request_failed';
    const status = err instanceof ProviderError && err.status ? `HTTP ${err.status}: ` : '';
    send({ type: 'answer', id, ok: false, error: `${status}${message}` });
  } finally {
    clearTimeout(timer);
  }
}

window.addEventListener('message', (event: MessageEvent) => {
  if (event.source !== window.parent || event.origin !== PARENT_ORIGIN || !isVaultMessage(event.data)) return;
  const message = event.data as ToVault;
  if (message.type === 'init') {
    locale = message.locale === 'en' ? 'en' : 'pt-BR';
    document.documentElement.lang = locale;
    if (!config) sealedRaw = parseSealed(message.sealed) ? message.sealed : null;
    refresh();
  } else if (message.type === 'theme') {
    const html = document.documentElement;
    if (isPaletteId(message.palette)) html.dataset.palette = message.palette;
    else delete html.dataset.palette;
    if (message.states === 'cvd') html.dataset.states = 'cvd';
    else delete html.dataset.states;
  } else if (message.type === 'ask' && typeof message.id === 'string' && typeof message.prompt === 'string') {
    void answer(message.id.slice(0, 64), message.prompt.slice(0, MAX_PROMPT_CHARS));
  }
});

modelInput.value = meta().defaultModel;
render();
send({ type: 'ready' });

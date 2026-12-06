import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyProgress, formatUsd, getProblem, legacyDifficulty, listArchivedProblems, listProblems, questXp, type ProgressState } from '@sdq/shared';
import { mountProblemLibrary } from './problem-library';
import { loadProgressState, resetProgress, saveProgressState } from '../storage/progress';
import { sealVersion } from '../storage/versions';
import { ARCHIVE_BRAND_PATTERN } from './mission-board-model';

class MemoryStorage implements Storage {
  private store = new Map<string, string>();

  get length(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }

  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.store.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
}

/** Seeds a judged quest record: XP from its verdict and score, sealed when the PASS reaches the seal score. */
function recordCompletion(id: string, verdict: 'PASS' | 'PARTIAL', score: number, storage: Storage): void {
  const state = loadProgressState(storage);
  const difficulty = getProblem(id)?.difficulty ?? legacyDifficulty(id)!;
  const at = '2026-12-01T00:00:00.000Z';
  state.quests[id] = {
    problemId: id,
    bestScore: score,
    bestVerdict: verdict,
    bestXp: questXp({ problem: { difficulty }, verdict, score }).xp,
    updatedAt: at,
    modes: ['study'],
    locales: ['pt-BR'],
    ...(verdict === 'PASS' ? { firstPassAt: at } : {}),
    sealed: verdict === 'PASS' && score >= 80,
  };
  saveProgressState(state, storage);
}

const TRACK = ['url-shortener', 'rate-limiter', 'chat-system', 'news-feed', 'delivery-app'];

function seedQuest(storage: Storage, id: string, patch: Partial<ProgressState['quests'][string]> = {}): void {
  const state = emptyProgress();
  state.quests[id] = {
    problemId: id,
    bestScore: 90,
    bestVerdict: 'PASS',
    bestXp: 100,
    updatedAt: '2026-12-01T00:00:00.000Z',
    firstPassAt: '2026-12-01T00:00:00.000Z',
    modes: ['study'],
    locales: ['pt-BR'],
    sealed: true,
    ...patch,
  };
  saveProgressState(state, storage);
}

describe('problem library UI', () => {
  let container: HTMLDivElement;
  let storage: MemoryStorage;

  const q = <T extends Element = HTMLElement>(sel: string): T | null => container.querySelector<T>(sel);
  const card = (id: string) => q(`[data-testid="problem-card-${id}"]`)!;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    storage = new MemoryStorage();
    resetProgress(storage);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ authenticated: false }),
      }),
    );
  });

  afterEach(() => {
    container.remove();
    document.getElementById('sdq-library-styles')?.remove();
    document.getElementById('sdq-auth-styles')?.remove();
    document.querySelectorAll('.sdq-auth-modal, .sdq-auth__toast').forEach((el) => el.remove());
    vi.unstubAllGlobals();
  });

  it('M-17: the track lists the 5 missions in order, real type in bold before the fantasy name', () => {
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    const cards = [...container.querySelectorAll<HTMLElement>('[data-testid^="problem-card-"]')];
    expect(cards.map((c) => c.dataset.testid!.replace('problem-card-', ''))).toEqual(TRACK);
    expect(cards.map((c) => c.dataset.difficulty)).toEqual(['easy', 'easy', 'medium', 'medium', 'hard']);
    const name = card('rate-limiter').querySelector('h2')!;
    expect([...name.children].map((el) => el.textContent)).toEqual(['API que aguenta picos', 'Portão da Cidadela']);
    expect(name.firstElementChild!.classList.contains('sdq-library__kind')).toBe(true);
    expect(q('[data-testid="problem-card-netflix-streaming"]')).toBeNull();
  });

  it('MISSOES-V2 §6.2 item 8: rascunho de missão arquivada leva a etiqueta Arquivo', () => {
    const draft = (problemId: string) => () => ({ problemId, mode: 'study' as const, phase: 'canvas' as const, savedAt: 1 });
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true, getLocalDraft: draft('ticketmaster') as never, onResumeDraft: () => undefined }, storage);
    expect(q('[data-testid="resume-draft"]')?.textContent).toMatch(/· Arquivo$/);
    container.replaceChildren();
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true, getLocalDraft: draft('url-shortener') as never, onResumeDraft: () => undefined }, storage);
    expect(q('[data-testid="resume-draft"]')?.textContent).not.toContain('Arquivo');
  });

  it('M-17: a new player has only F1 open; each locked mission says which one to seal', () => {
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    expect(card('url-shortener').dataset.open).toBe('true');
    expect(card('url-shortener').getAttribute('aria-current')).toBe('step');
    for (const id of TRACK.slice(1)) {
      expect(card(id).dataset.open).toBe('false');
      expect(q(`[data-testid="problem-study-${id}"]`)).toBeNull();
      expect(q(`[data-testid="problem-interview-${id}"]`)).toBeNull();
    }
    const lock = q('[data-testid="problem-lock-rate-limiter"]')!;
    expect(lock.textContent).toBe('Sele o Encurtador de links para liberar.');
    expect(lock.querySelector('b.sdq-library__kind')!.textContent).toBe('Encurtador de links');
    expect(q('[data-testid="problem-lock-delivery-app"]')!.textContent).toBe('Sele o Feed de publicações para liberar.');
  });

  it('M-17: sealing F1 opens F2, moves "up next" and shows the seal score', () => {
    recordCompletion('url-shortener', 'PASS', 88, storage);
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    expect(card('rate-limiter').dataset.open).toBe('true');
    expect(card('rate-limiter').getAttribute('aria-current')).toBe('step');
    expect(card('url-shortener').hasAttribute('aria-current')).toBe(false);
    expect(q('[data-testid="problem-seal-url-shortener"]')!.textContent).toContain('88');
    expect(q('[data-testid="problem-lock-chat-system"]')!.textContent).toBe('Sele a API que aguenta picos para liberar.');
    expect(q('[data-testid="problem-unlocks-rate-limiter"]')!.textContent).toBe('Selar esta libera o Chat em tempo real.');
  });

  it('M-17: stars earned per mission and the board total', () => {
    seedQuest(storage, 'url-shortener', { stars: ['cheap', 'no-spof'] });
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    const stars = q('[data-testid="problem-stars-url-shortener"]')!;
    expect(stars.dataset.earned).toBe('2');
    expect(stars.getAttribute('aria-label')).toBe('2 de 3 estrelas');
    expect(stars.querySelectorAll('.sdq-library__star--off')).toHaveLength(1);
    expect(q('[data-testid="library-total-progress"]')!.textContent).toBe('1 de 5 seladas · 2 de 15 estrelas');
  });

  it('M-17: a pre-v2 seal opens F2 as veteran, without F1', () => {
    recordCompletion('pastebin', 'PASS', 90, storage);
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    expect(card('rate-limiter').dataset.open).toBe('true');
    expect(q('[data-testid="problem-veteran-rate-limiter"]')!.textContent).toBe('Veterano');
  });

  it('starts the guided tutorial on the first visit; practice without the guide is the other button', () => {
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true }, storage);
    const tutorial = q<HTMLButtonElement>('[data-testid="problem-tutorial-url-shortener"]')!;
    expect(tutorial.classList.contains('sdq-btn--primary')).toBe(true);
    tutorial.click();
    expect(onSelect).toHaveBeenLastCalledWith({ problemId: 'url-shortener', mode: 'study', guided: true });
    q<HTMLButtonElement>('[data-testid="problem-study-url-shortener"]')!.click();
    expect(onSelect).toHaveBeenLastCalledWith({ problemId: 'url-shortener', mode: 'study' });
    expect(container.querySelectorAll('[data-testid^="problem-tutorial-"]')).toHaveLength(1);
  });

  it('opens a mission in practice and in the 45-minute interview mode once it is open (AD-066)', () => {
    recordCompletion('url-shortener', 'PASS', 88, storage);
    recordCompletion('rate-limiter', 'PASS', 88, storage);
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true }, storage);
    q<HTMLButtonElement>('[data-testid="problem-study-chat-system"]')!.click();
    expect(onSelect).toHaveBeenLastCalledWith({ problemId: 'chat-system', mode: 'study' });
    const interview = q<HTMLButtonElement>('[data-testid="problem-interview-chat-system"]')!;
    expect(interview.textContent).toBe('Entrevista · 45 min');
    interview.click();
    expect(onSelect).toHaveBeenLastCalledWith({ problemId: 'chat-system', mode: 'interview' });
  });

  it('shows the cost cap on missions that have one', () => {
    recordCompletion('url-shortener', 'PASS', 88, storage);
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    const cap = q('[data-testid="problem-budget-rate-limiter"]');
    expect(cap?.textContent).toContain(formatUsd(getProblem('rate-limiter')!.costBudget!.monthlyUsd, 'pt-BR'));
    expect(listProblems().filter((p) => p.costBudget).length).toBeGreaterThan(0);
  });

  it('M-17: the Archive lists the 23 old missions read-only, with the XP each player kept', () => {
    recordCompletion('youtube', 'PASS', 90, storage);
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    const archive = q<HTMLDetailsElement>('[data-testid="library-archive"]')!;
    expect(archive.open).toBe(false);
    expect(archive.querySelector('summary')!.textContent).toContain('23 missões da versão anterior');
    expect(container.querySelectorAll('[data-testid^="archive-row-"]')).toHaveLength(listArchivedProblems().length);
    expect(q('[data-testid="archive-record-youtube"]')!.textContent).toBe('Médio · Nota 90 · 180 XP');
    expect(q('[data-testid="archive-record-pastebin"]')!.textContent).toBe('Fácil · Sem registro');
    expect(container.querySelector('[data-testid^="archive-row-"] [data-testid^="problem-study-"]')).toBeNull();
  });

  it('M-17: reading an archived mission shows it can not be submitted; opening it goes to the free lab', () => {
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true }, storage);
    q<HTMLButtonElement>('[data-testid="archive-read-ticketmaster"]')!.click();
    const dialog = q('[data-testid="archive-dialog"]')!;
    expect(dialog.hidden).toBe(false);
    expect(q('[data-testid="archive-dialog-readonly"]')!.textContent).toContain('não dá para submeter');
    q<HTMLButtonElement>('[data-testid="archive-dialog-lab"]')!.click();
    expect(dialog.hidden).toBe(true);
    expect(onSelect).toHaveBeenLastCalledWith({
      problemId: '__sandbox__',
      mode: 'sandbox',
      notice: 'Esta missão foi para o Arquivo; o desenho abriu no Laboratório.',
    });
    expect(onSelect.mock.calls.every(([sel]) => sel.problemId !== 'ticketmaster')).toBe(true);
  });

  it('M-17: the lab opens the last version saved for an archived mission', () => {
    const graph = {
      nodes: [{ id: 'a', type: 'app_server' as const, label: 'App', position: { x: 0, y: 0 } }],
      edges: [],
    };
    sealVersion('pastebin', graph as never, { name: 'v1', storage });
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true }, storage);
    q<HTMLButtonElement>('[data-testid="archive-lab-pastebin"]')!.click();
    const sel = onSelect.mock.calls[0]![0];
    expect(sel.mode).toBe('sandbox');
    expect(sel.graph.nodes.map((n: { id: string }) => n.id)).toEqual(['a']);
  });

  it('M-17: no real brand anywhere in the Archive, in either language', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      storage.setItem('sdq-locale', locale);
      container.replaceChildren();
      mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
      const archive = q('[data-testid="library-archive"]')!;
      expect(archive.textContent).not.toMatch(ARCHIVE_BRAND_PATTERN);
      for (const p of listArchivedProblems()) {
        q<HTMLButtonElement>(`[data-testid="archive-read-${p.id}"]`)!.click();
        expect(q('[data-testid="archive-dialog"]')!.textContent).not.toMatch(ARCHIVE_BRAND_PATTERN);
        expect(q('[data-testid="archive-dialog"]')!.textContent).not.toContain(p.company);
        q<HTMLButtonElement>('[data-testid="archive-dialog-close"]')!.click();
      }
    }
  });

  it('M-18: the daily diagnosis is locked until F1 is sealed and says why', () => {
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true, now: () => new Date('2026-12-05T12:00:00Z') }, storage);
    expect(q('[data-testid="library-diagnosis"]')!.dataset.open).toBe('false');
    expect(q('[data-testid="library-diagnosis-lock"]')!.textContent).toBe('Sele o Encurtador de links para liberar.');
    expect(q('[data-testid="library-diagnosis-cta"]')).toBeNull();
    expect(q('[data-testid="problem-unlocks-url-shortener"]')!.textContent).toBe('Selar esta libera a API que aguenta picos e o Diagnóstico do dia.');
  });

  it('M-18: with F1 sealed the diagnosis opens today\'s broken drawing of a sealed mission in the lab', () => {
    recordCompletion('url-shortener', 'PASS', 88, storage);
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true, now: () => new Date('2026-12-05T12:00:00Z') }, storage);
    const today = q('[data-testid="library-diagnosis-today"]')!;
    expect(today.dataset.mission).toBe('url-shortener');
    expect(today.textContent).toContain('5 de dezembro · do Encurtador de links');
    q<HTMLButtonElement>('[data-testid="library-diagnosis-cta"]')!.click();
    const sel = onSelect.mock.calls[0]![0];
    expect(sel).toMatchObject({ problemId: '__sandbox__', mode: 'sandbox' });
    expect(sel.graph.nodes.length).toBeGreaterThan(0);
    expect(sel.notice).toContain('Encurtador de links');
  });

  it('AD-067: with the flag off the Ultimato card says "Em breve" and its button is off, same weight as Missões', () => {
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true, ultimatumEnabled: false }, storage);
    expect(q('[data-testid="library-ultimatum"]')!.dataset.status).toBe('soon');
    expect(q('[data-testid="library-ultimatum-soon"]')!.textContent).toBe('Em breve');
    expect(q<HTMLButtonElement>('[data-testid="library-ultimatum-soon-cta"]')!.disabled).toBe(true);
    expect(q('[data-testid="library-ultimatum-daily"]')).toBeNull();
  });

  it('AD-067: Missões and Ultimato sit side by side above the track, same card and same primary button', () => {
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true, ultimatumEnabled: true, now: () => new Date('2026-12-06T10:00:00Z') }, storage);
    const modes = q('[data-testid="library-modes"]')!;
    const cards = [...modes.children] as HTMLElement[];
    expect(cards.map((c) => c.dataset.testid)).toEqual(['library-mode-missions', 'library-ultimatum']);
    expect(cards[0]!.className).toBe(cards[1]!.className);
    expect(modes.nextElementSibling).toBe(q('[data-testid="library-trail"]'));
    expect(modes.getAttribute('aria-label')).toBe('Modos de jogo');
    const missionsCta = q<HTMLButtonElement>('[data-testid="library-mode-missions-cta"]')!;
    const daily = q<HTMLButtonElement>('[data-testid="library-ultimatum-daily"]')!;
    expect(missionsCta.className).toBe(daily.className);
    expect(daily.className).toContain('sdq-btn--primary');
    expect(missionsCta.textContent).toBe('Começar pelo tutorial');
    missionsCta.click();
    expect(onSelect).toHaveBeenLastCalledWith({ problemId: 'url-shortener', mode: 'study', guided: true });
  });

  it('AD-067: the Ultimato is open from the start, with nothing sealed; F2 no longer says it unlocks it', () => {
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true, ultimatumEnabled: true, now: () => new Date('2026-12-06T10:00:00Z') }, storage);
    expect(q('[data-testid="library-ultimatum"]')!.dataset.status).toBe('open');
    expect(q('[data-testid="library-ultimatum-lock"]')).toBeNull();
    q<HTMLButtonElement>('[data-testid="library-ultimatum-daily"]')!.click();
    expect(onSelect).toHaveBeenLastCalledWith({ problemId: '__sandbox__', mode: 'rogue', rogue: { kind: 'daily', date: '2026-12-06' } });
    container.replaceChildren();
    recordCompletion('url-shortener', 'PASS', 88, storage);
    mountProblemLibrary(container, { onSelect, skipAuthUi: true, ultimatumEnabled: true }, storage);
    expect(q('[data-testid="problem-unlocks-rate-limiter"]')!.textContent).toBe('Selar esta libera o Chat em tempo real.');
    expect(q('[data-testid="library-mode-missions-next"]')!.textContent).toBe('Próxima: API que aguenta picos');
    q<HTMLButtonElement>('[data-testid="library-mode-missions-cta"]')!.click();
    expect(onSelect).toHaveBeenLastCalledWith({ problemId: 'rate-limiter', mode: 'study' });
  });

  it('AD-067: a PASS with goals open (recorded after the rule) does not seal the mission on the board', () => {
    seedQuest(storage, 'url-shortener', { sealed: false });
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    expect(card('url-shortener').dataset.sealed).toBe('false');
    expect(card('rate-limiter').dataset.open).toBe('false');
  });

  it('RG-01.1: the open Ultimato card has "Jogar o do dia", "Semente livre" and the "Modo novo" tag', () => {
    recordCompletion('rate-limiter', 'PASS', 85, storage);
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true, ultimatumEnabled: true }, storage);
    expect(q('[data-testid="library-ultimatum-new"]')!.textContent).toBe('Modo novo');
    expect(q('[data-testid="library-ultimatum-daily"]')!.textContent).toBe('Jogar o do dia');
    expect(q('[data-testid="library-ultimatum-free"]')!.textContent).toBe('Semente livre');
    const field = q<HTMLInputElement>('[data-testid="library-ultimatum-seed"]')!;
    field.value = '123';
    q<HTMLButtonElement>('[data-testid="library-ultimatum-free"]')!.click();
    expect(onSelect).toHaveBeenLastCalledWith({ problemId: '__sandbox__', mode: 'rogue', rogue: { kind: 'free', seed: 123 } });
    field.value = '';
    q<HTMLButtonElement>('[data-testid="library-ultimatum-free"]')!.click();
    const random = onSelect.mock.calls.at(-1)![0].rogue;
    expect(random.kind).toBe('free');
    expect(Number.isInteger(random.seed) && random.seed >= 0 && random.seed <= 0xffffffff).toBe(true);
  });

  it('RG-01.3: an invalid free seed shows an error and opens nothing', () => {
    recordCompletion('rate-limiter', 'PASS', 85, storage);
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true, ultimatumEnabled: true }, storage);
    q<HTMLInputElement>('[data-testid="library-ultimatum-seed"]')!.value = '-4';
    q<HTMLButtonElement>('[data-testid="library-ultimatum-free"]')!.click();
    expect(onSelect).not.toHaveBeenCalled();
    const error = q('[data-testid="library-ultimatum-seed-error"]')!;
    expect(error.hidden).toBe(false);
    expect(error.textContent).toContain('Semente inválida');
    expect(q('[data-testid="library-ultimatum-seed"]')!.getAttribute('aria-invalid')).toBe('true');
  });

  it('a saved run in progress shows "Continuar corrida" with its round', () => {
    recordCompletion('rate-limiter', 'PASS', 85, storage);
    storage.setItem('sdq-rogue-run', JSON.stringify({ v: 1, rules: 'v2', seed: 9, mode: 'free', dailyDate: null, commands: [], draft: null }));
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true, ultimatumEnabled: true }, storage);
    const resume = q<HTMLButtonElement>('[data-testid="library-ultimatum-resume"]')!;
    expect(resume.textContent).toBe('Continuar corrida · rodada 1');
    resume.click();
    expect(onSelect).toHaveBeenLastCalledWith({ problemId: '__sandbox__', mode: 'rogue', rogue: { kind: 'resume' } });
  });

  it('F3: the crest shows level and XP from local progress and opens the profile', () => {
    recordCompletion('url-shortener', 'PASS', 88, storage);
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    const crest = q<HTMLButtonElement>('[data-testid="library-crest"]')!;
    expect(crest.querySelector('[data-testid="library-crest-xp"]')!.textContent).toBe('113 / 200 XP');
    expect(crest.getAttribute('aria-label')).toContain('Aprendiz');
    crest.click();
    const panel = document.querySelector('[data-testid="profile-panel"]')!;
    expect(panel.querySelector('[data-testid="profile-ach-first_seal"]')!.getAttribute('data-locked')).toBe('false');
    expect(panel.querySelector('[data-testid="profile-ach-rogue_victory"]')!.getAttribute('data-locked')).toBe('true');
    expect(panel.querySelectorAll('[data-testid^="profile-ach-"]')).toHaveLength(24);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.querySelector('[data-testid="profile-panel"]')).toBeNull();
  });

  it('opens the free lab from the board', () => {
    const onSelect = vi.fn();
    mountProblemLibrary(container, { onSelect, skipAuthUi: true }, storage);
    q<HTMLButtonElement>('[data-testid="library-sandbox-cta"]')!.click();
    expect(onSelect).toHaveBeenCalledWith({ problemId: '__sandbox__', mode: 'sandbox' });
  });

  it('AD-066: no time ranking anywhere on the Board, neither on missions nor in the Archive', () => {
    recordCompletion('url-shortener', 'PASS', 88, storage);
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    expect(container.querySelector('[data-testid^="problem-ranking-"]')).toBeNull();
    expect(container.querySelector('[data-testid^="archive-ranking-"]')).toBeNull();
    expect(container.querySelector('[data-testid^="problem-speedrun-"]')).toBeNull();
    expect(container.querySelector('[data-testid="leaderboard-panel"]')).toBeNull();
    expect(container.textContent).not.toMatch(/speedrun/i);
  });

  it('renders EN and PT-BR locale buttons with pt-BR active by default', () => {
    mountProblemLibrary(container, { onSelect: () => undefined }, storage);
    expect(q('[data-testid="locale-pt-BR"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(q('[data-testid="locale-en"]')!.getAttribute('aria-pressed')).toBe('false');
    expect(q('.sdq-library__title')?.textContent).toBe('Quadro de missões');
    expect(q('[data-testid="problem-kind-url-shortener"]')?.textContent).toBe('Encurtador de links');
  });

  it('switches the sign-in button language with the locale buttons', () => {
    mountProblemLibrary(container, { onSelect: () => undefined }, storage);
    const signIn = () => q('[data-testid="auth-sign-in"]')?.textContent;
    expect(signIn()).toBe('Entrar com Google');
    q<HTMLButtonElement>('[data-testid="locale-en"]')?.click();
    expect(signIn()).toBe('Sign in with Google');
    expect(document.documentElement.lang).toBe('en');
    q<HTMLButtonElement>('[data-testid="locale-pt-BR"]')?.click();
    expect(signIn()).toBe('Entrar com Google');
  });

  it('clicking EN switches kinds, fantasy names and lock reasons; PT-BR restores', () => {
    mountProblemLibrary(container, { onSelect: () => undefined, skipAuthUi: true }, storage);
    q<HTMLButtonElement>('[data-testid="locale-en"]')?.click();
    expect(q('[data-testid="locale-en"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(q('.sdq-library__title')?.textContent).toBe('Quest board');
    expect(q('[data-testid="library-open-sessions"]')?.textContent).toBe('My sessions');
    expect(q('[data-testid="problem-kind-url-shortener"]')?.textContent).toBe('URL shortener');
    expect(q('[data-testid="problem-title-url-shortener"]')?.textContent).toBe("Scribe's Shortcuts");
    expect(q('[data-testid="problem-lock-rate-limiter"]')?.textContent).toBe('Seal the URL shortener to unlock.');
    expect(q<HTMLAnchorElement>('[data-testid="library-intro-link"]')!.getAttribute('href')).toBe('/en');
    expect(q<HTMLAnchorElement>('[data-testid="library-brand"]')!.getAttribute('href')).toBe('/en');
    q<HTMLButtonElement>('[data-testid="locale-pt-BR"]')?.click();
    expect(q('.sdq-library__title')?.textContent).toBe('Quadro de missões');
    expect(q('[data-testid="problem-kind-url-shortener"]')?.textContent).toBe('Encurtador de links');
    expect(q<HTMLAnchorElement>('[data-testid="library-intro-link"]')!.getAttribute('href')).toBe('/');
  });

  it('locale preference survives remount via storage', () => {
    mountProblemLibrary(container, { onSelect: () => undefined }, storage);
    q<HTMLButtonElement>('[data-testid="locale-en"]')?.click();
    container.replaceChildren();
    document.getElementById('sdq-library-styles')?.remove();
    mountProblemLibrary(container, { onSelect: () => undefined }, storage);
    expect(q('[data-testid="locale-en"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(q('.sdq-library__title')?.textContent).toBe('Quest board');
  });

  it('shows continue-session for latest in_progress and opens it on click', async () => {
    const older = {
      id: 'old',
      problemId: 'rate-limiter',
      playerNickname: 'alice',
      status: 'in_progress' as const,
      graph: { nodes: [], edges: [] },
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const latest = {
      id: 'new',
      problemId: 'url-shortener',
      playerNickname: 'alice',
      status: 'in_progress' as const,
      graph: {
        nodes: [
          {
            id: 'n1',
            type: 'app_server' as const,
            label: 'App',
            position: { x: 0, y: 0, z: 0 },
          },
        ],
        edges: [],
      },
      createdAt: '2026-02-01T00:00:00.000Z',
      updatedAt: '2026-02-02T00:00:00.000Z',
      mode: 'study' as const,
    };
    const listSessionsFn = vi.fn().mockResolvedValue([older, latest]);
    const onContinueSession = vi.fn();

    mountProblemLibrary(
      container,
      {
        onSelect: () => undefined,
        onContinueSession,
        listSessionsFn,
        getNickname: () => 'alice',
      },
      storage,
    );

    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="continue-session"]')?.hidden).toBe(false);
    });
    expect(listSessionsFn).toHaveBeenCalledWith(
      { nickname: 'alice', status: 'in_progress' },
      expect.anything(),
    );

    container.querySelector<HTMLButtonElement>('[data-testid="continue-session"]')!.click();
    expect(onContinueSession).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'new', problemId: 'url-shortener' }),
    );
  });

  it('hides continue-session when nickname is empty without listing sessions', async () => {
    const listSessionsFn = vi.fn();
    mountProblemLibrary(
      container,
      {
        onSelect: () => undefined,
        onContinueSession: () => undefined,
        listSessionsFn,
        getNickname: () => '',
      },
      storage,
    );

    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="continue-session"]')?.hidden).toBe(true);
    });
    expect(listSessionsFn).not.toHaveBeenCalled();
  });

  it('looks up in-progress sessions under the account nickname after sign-in', async () => {
    storage.setItem('sdq-nickname', 'player_4821');
    const listSessionsFn = vi.fn().mockResolvedValue([]);

    mountProblemLibrary(
      container,
      {
        onSelect: () => undefined,
        onContinueSession: () => undefined,
        listSessionsFn,
        authUiOptions: {
          fetchMeFn: vi.fn().mockResolvedValue({
            authenticated: true,
            userId: 'u-1',
            publicNickname: 'ewerthon',
          }),
          loadLocalSessionsFn: () => [],
          clearAuthQuery: () => undefined,
          locationSearch: '',
        },
      },
      storage,
    );

    await vi.waitFor(() => {
      expect(listSessionsFn).toHaveBeenLastCalledWith(
        { nickname: 'ewerthon', status: 'in_progress' },
        expect.anything(),
      );
    });
    expect(storage.getItem('sdq-nickname')).toBe('ewerthon');
  });

  it('hides continue-session when there is no in_progress session', async () => {
    const listSessionsFn = vi.fn().mockResolvedValue([]);
    mountProblemLibrary(
      container,
      {
        onSelect: () => undefined,
        onContinueSession: () => undefined,
        listSessionsFn,
        getNickname: () => 'alice',
      },
      storage,
    );

    await vi.waitFor(() => {
      expect(listSessionsFn).toHaveBeenCalled();
    });
    expect(container.querySelector('[data-testid="continue-session"]')?.hidden).toBe(true);
  });

  it('shows maintenance banner and blocks new session start', () => {
    const onSelect = vi.fn();
    mountProblemLibrary(
      container,
      {
        onSelect,
        edgeFlags: {
          maintenance: true,
          newProblemIds: [],
          bannerText: 'Down for maintenance',
        },
      },
      storage,
    );

    const banner = container.querySelector('[data-testid="library-edge-banner"]') as HTMLElement;
    expect(banner.hidden).toBe(false);
    expect(banner.textContent).toContain('Down for maintenance');

    const study = container.querySelector(
      '[data-testid="problem-study-url-shortener"]',
    ) as HTMLButtonElement;
    expect(study.disabled).toBe(true);
    study.click();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('reflects newProblemIds badge and bannerText when present', () => {
    mountProblemLibrary(
      container,
      {
        onSelect: () => undefined,
        edgeFlags: {
          maintenance: false,
          newProblemIds: ['url-shortener'],
          bannerText: 'Fresh problems landed',
        },
      },
      storage,
    );

    const banner = container.querySelector('[data-testid="library-edge-banner"]') as HTMLElement;
    expect(banner.hidden).toBe(false);
    expect(banner.textContent).toContain('Fresh problems landed');
    expect(
      container.querySelector('[data-testid="library-new-badge-url-shortener"]'),
    ).toBeTruthy();

    const study = container.querySelector(
      '[data-testid="problem-study-url-shortener"]',
    ) as HTMLButtonElement;
    expect(study.disabled).toBe(false);
  });

  it('fail-open when edge config loader rejects — app stays playable', async () => {
    const onSelect = vi.fn();
    mountProblemLibrary(
      container,
      {
        onSelect,
        loadEdgeFlagsFn: async () => {
          throw new Error('unreachable');
        },
      },
      storage,
    );

    await vi.waitFor(() => {
      const study = container.querySelector(
        '[data-testid="problem-study-url-shortener"]',
      ) as HTMLButtonElement;
      expect(study.disabled).toBe(false);
    });

    container
      .querySelector<HTMLButtonElement>('[data-testid="problem-study-url-shortener"]')!
      .click();
    expect(onSelect).toHaveBeenCalledWith({ problemId: 'url-shortener', mode: 'study' });
  });
});

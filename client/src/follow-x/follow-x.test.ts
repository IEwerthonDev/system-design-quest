import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FOLLOW_X_KEY,
  FOLLOW_X_URL,
  followXDecision,
  localDay,
  markFollowXFollowed,
  markFollowXShown,
  readFollowX,
  shouldShowFollowX,
} from './follow-x-rule';
import { FOLLOW_X_COPY, openFollowXModal } from './follow-x-modal';
import { scheduleFollowX, type FollowXEnv, type FollowXState } from './follow-x-schedule';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => void map.delete(k),
    setItem: (k, v) => void map.set(k, String(v)),
  };
}

const broken = {
  getItem: () => {
    throw new Error('SecurityError');
  },
  setItem: () => {
    throw new Error('QuotaExceeded');
  },
};

/* datas locais (o construtor com partes usa o fuso do aparelho) */
const day1 = new Date(2026, 11, 9, 10, 0, 0);
const day1Late = new Date(2026, 11, 9, 23, 59, 59);
const day2Early = new Date(2026, 11, 10, 0, 0, 1);

describe('regra do convite do X (AD-127)', () => {
  it('localDay usa a data local do aparelho', () => {
    expect(localDay(day1)).toBe('2026-12-09');
    expect(localDay(new Date(2026, 0, 5, 0, 0))).toBe('2026-01-05');
  });

  it('1ª visita mostra; no mesmo dia não; no dia seguinte sim', () => {
    const s = memoryStorage();
    expect(shouldShowFollowX(s, day1)).toEqual({ show: true, reason: 'first-visit' });
    expect(markFollowXShown(s, day1)).toBe(true);
    expect(shouldShowFollowX(s, day1)).toEqual({ show: false, reason: 'shown-today' });
    expect(shouldShowFollowX(s, day1Late)).toEqual({ show: false, reason: 'shown-today' });
    expect(shouldShowFollowX(s, new Date(2026, 11, 11, 9))).toEqual({ show: true, reason: 'new-day' });
  });

  it('virada da meia-noite local: 23:59:59 ainda é hoje, 00:00:01 já é outro dia', () => {
    const s = memoryStorage();
    markFollowXShown(s, day1Late);
    expect(shouldShowFollowX(s, day1Late).show).toBe(false);
    expect(shouldShowFollowX(s, day2Early)).toEqual({ show: true, reason: 'new-day' });
  });

  it('depois de clicar em Seguir nunca mais mostra', () => {
    const s = memoryStorage();
    markFollowXShown(s, day1);
    markFollowXFollowed(s, day1);
    expect(readFollowX(s)).toEqual({ lastShown: '2026-12-09', followed: true });
    expect(shouldShowFollowX(s, new Date(2027, 5, 1)).reason).toBe('followed');
    expect(shouldShowFollowX(s, new Date(2027, 5, 1)).show).toBe(false);
  });

  it('storage quebrado (ou ausente): não mostra e não lança', () => {
    expect(shouldShowFollowX(broken, day1)).toEqual({ show: false, reason: 'storage-unavailable' });
    expect(shouldShowFollowX(null, day1)).toEqual({ show: false, reason: 'storage-unavailable' });
    expect(markFollowXShown(broken, day1)).toBe(false);
    expect(markFollowXFollowed(undefined, day1)).toBe(false);
    const readOnly = { getItem: () => null, setItem: broken.setItem };
    expect(markFollowXShown(readOnly, day1)).toBe(false);
  });

  it('registro ilegível conta como 1ª visita; data malformada é ignorada', () => {
    const s = memoryStorage();
    s.setItem(FOLLOW_X_KEY, '{nope');
    expect(followXDecision(readFollowX(s), '2026-12-09').reason).toBe('first-visit');
    s.setItem(FOLLOW_X_KEY, JSON.stringify({ lastShown: 'ontem', followed: 'sim' }));
    expect(readFollowX(s)).toEqual({ lastShown: null, followed: false });
  });
});

describe('quando o convite abre', () => {
  function harness(over: Partial<FollowXEnv> = {}) {
    let now = day1.getTime();
    let tick: (() => void) | null = null;
    const states: FollowXState[] = [];
    let resolveOpen: ((v: { followed: boolean }) => void) | null = null;
    const env: FollowXEnv = {
      storage: memoryStorage(),
      now: () => new Date(now),
      every: (fn) => {
        tick = fn;
        return () => (tick = null);
      },
      isShared: () => false,
      isBusy: () => false,
      open: vi.fn(() => new Promise<{ followed: boolean }>((r) => (resolveOpen = r))),
      publish: (s) => states.push(s),
      ...over,
    };
    const advance = (ms: number): void => {
      const end = now + ms;
      while (now < end && tick) {
        now = Math.min(end, now + 500);
        tick();
      }
      now = end;
    };
    return { env, states, advance, last: () => states[states.length - 1], close: (followed: boolean) => resolveOpen?.({ followed }) };
  }

  it('abre 4 s depois de carregar e grava o dia', async () => {
    const h = harness();
    scheduleFollowX(h.env);
    h.advance(3500);
    expect(h.env.open).not.toHaveBeenCalled();
    h.advance(500);
    expect(h.env.open).toHaveBeenCalledTimes(1);
    expect(h.last()).toEqual({ open: true, reason: 'first-visit' });
    expect(readFollowX(h.env.storage)?.lastShown).toBe('2026-12-09');
    h.close(false);
    await Promise.resolve();
    await Promise.resolve();
    expect(h.last()).toEqual({ open: false, reason: 'closed' });
  });

  it('na página compartilhada espera 8 s', () => {
    const h = harness({ isShared: () => true });
    scheduleFollowX(h.env);
    h.advance(7500);
    expect(h.env.open).not.toHaveBeenCalled();
    h.advance(500);
    expect(h.env.open).toHaveBeenCalledTimes(1);
  });

  it('ocupado (outro modal, tour, onda): espera ficar livre e só então conta como mostrado', () => {
    let busy = true;
    const h = harness({ isBusy: () => busy });
    scheduleFollowX(h.env);
    h.advance(20_000);
    expect(h.env.open).not.toHaveBeenCalled();
    expect(h.last()).toEqual({ open: false, reason: 'busy' });
    expect(readFollowX(h.env.storage)?.lastShown).toBeNull();
    busy = false;
    h.advance(500);
    expect(h.env.open).toHaveBeenCalledTimes(1);
  });

  it('já mostrado hoje ou já seguiu: não abre', () => {
    const h = harness();
    markFollowXShown(h.env.storage, day1);
    scheduleFollowX(h.env);
    h.advance(10_000);
    expect(h.env.open).not.toHaveBeenCalled();
    expect(h.last()).toEqual({ open: false, reason: 'shown-today' });
  });

  it('storage que não grava: não abre', () => {
    const h = harness({ storage: { getItem: () => null, setItem: broken.setItem } });
    scheduleFollowX(h.env);
    h.advance(10_000);
    expect(h.env.open).not.toHaveBeenCalled();
    expect(h.last()).toEqual({ open: false, reason: 'storage-unavailable' });
  });
});

describe('modal do convite', () => {
  afterEach(() => document.body.replaceChildren());

  it('PT e EN têm as mesmas chaves, nenhuma vazia', () => {
    expect(Object.keys(FOLLOW_X_COPY.en).sort()).toEqual(Object.keys(FOLLOW_X_COPY['pt-BR']).sort());
    for (const lang of ['en', 'pt-BR'] as const) {
      for (const [k, v] of Object.entries(FOLLOW_X_COPY[lang])) expect(v.trim(), `${lang}.${k}`).not.toBe('');
    }
    expect(FOLLOW_X_COPY['pt-BR'].follow).toBe('Seguir @Sr_Ewerth0n no X');
  });

  it('dialog modal, link em nova aba, Esc/fora/× fecham e o foco volta', () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const onClose = vi.fn();
    openFollowXModal({ locale: 'pt-BR', onFollow: vi.fn(), onClose });
    const dialog = document.querySelector<HTMLElement>('[data-testid="follow-x-modal"]')!;
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const link = document.querySelector<HTMLAnchorElement>('[data-testid="follow-x-follow"]')!;
    expect(link.href).toBe(FOLLOW_X_URL);
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener noreferrer');
    expect(dialog.contains(document.activeElement)).toBe(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('[data-testid="follow-x-modal"]')).toBeNull();
    expect(onClose).toHaveBeenCalledWith(false);
    expect(document.activeElement).toBe(opener);

    openFollowXModal({ locale: 'en', onFollow: vi.fn(), onClose });
    document.querySelector<HTMLElement>('[data-testid="follow-x-backdrop"]')!.click();
    expect(document.querySelector('[data-testid="follow-x-modal"]')).toBeNull();

    openFollowXModal({ locale: 'en', onFollow: vi.fn(), onClose });
    expect(document.querySelector('.sg-fx__title')!.textContent).toBe(FOLLOW_X_COPY.en.title);
    document.querySelector<HTMLElement>('[data-testid="follow-x-close"]')!.click();
    expect(document.querySelector('[data-testid="follow-x-modal"]')).toBeNull();
  });

  it('Tab fica preso dentro do modal; Seguir avisa e fecha', () => {
    const onFollow = vi.fn();
    const onClose = vi.fn();
    openFollowXModal({ locale: 'pt-BR', onFollow, onClose });
    const items = [...document.querySelectorAll<HTMLElement>('.sg-fx a[href], .sg-fx button')];
    items[items.length - 1]!.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(document.activeElement).toBe(items[0]);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }));
    expect(document.activeElement).toBe(items[items.length - 1]);
    const link = document.querySelector<HTMLAnchorElement>('[data-testid="follow-x-follow"]')!;
    link.addEventListener('click', (ev) => ev.preventDefault());
    link.click();
    expect(onFollow).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledWith(true);
  });
});

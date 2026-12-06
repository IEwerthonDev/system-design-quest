import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesignSessionRecord } from '@sdq/shared';
import { bootstrapApp } from './bootstrap';
import { completeOnboardingExperienced, resetPreferences } from './storage/preferences';

vi.mock('./session/phase-navigation', () => ({
  mountPhaseNavigation: vi.fn(() => ({ root: document.createElement('div'), sync: vi.fn(), destroy: vi.fn() })),
}));
vi.mock('./ui/problem-library', () => ({
  mountProblemLibrary: vi.fn(() => ({ root: document.createElement('div'), setFilter: vi.fn(), getFilter: vi.fn(() => 'all' as const) })),
}));
vi.mock('./ui/sessions-dashboard', () => ({
  mountSessionsDashboard: vi.fn(() => ({ root: document.createElement('div'), ready: Promise.resolve(), setFilter: vi.fn(), destroy: vi.fn() })),
  sessionsErrorMessage: vi.fn(() => ''),
}));

import { mountPhaseNavigation } from './session/phase-navigation';
import { mountProblemLibrary } from './ui/problem-library';
import { mountSessionsDashboard } from './ui/sessions-dashboard';

const record = (problemId: string): DesignSessionRecord => ({
  id: `s-${problemId}`,
  problemId,
  status: 'approved',
  playerNickname: 'alice',
  graph: { nodes: [{ id: 'old-1', type: 'app_server', label: 'App', position: { x: 0, y: 0 } }], edges: [] },
  createdAt: '2026-07-27T10:00:00.000Z',
  updatedAt: '2026-07-27T12:00:00.000Z',
});

describe('sessões de missão arquivada abrem no Laboratório (MISSOES-V2 §6.2 item 8)', () => {
  let container: HTMLDivElement;
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    resetPreferences(localStorage);
    completeOnboardingExperienced(localStorage);
    document.body.replaceChildren();
    container = document.createElement('div');
    document.body.append(container);
    bootstrapApp(container, null, { storage: localStorage, location: { pathname: '/play', search: '', hash: '' } as Location, history: { replaceState: vi.fn() } });
    vi.mocked(mountProblemLibrary).mock.calls[0]![1].onOpenSessions?.();
  });

  it('sessão do Arquivo abre no Laboratório livre com o desenho e o aviso', () => {
    vi.mocked(mountSessionsDashboard).mock.calls[0]![1].onOpenSession?.(record('ticketmaster'));
    expect(mountPhaseNavigation).toHaveBeenCalledWith(
      container,
      expect.objectContaining({ problemId: '__sandbox__', mode: 'sandbox', designSession: expect.objectContaining({ graph: expect.objectContaining({ nodes: [expect.objectContaining({ id: 'old-1' })] }) }) }),
    );
    expect(vi.mocked(mountPhaseNavigation).mock.calls.some(([, o]) => o?.problemId === 'ticketmaster')).toBe(false);
    expect(container.querySelector('[data-testid="lab-notice"]')?.textContent).toContain('Arquivo');
  });

  it('sessão de missão v2 abre a missão', () => {
    vi.mocked(mountSessionsDashboard).mock.calls[0]![1].onOpenSession?.(record('url-shortener'));
    expect(mountPhaseNavigation).toHaveBeenCalledWith(container, expect.objectContaining({ problemId: 'url-shortener' }));
  });
});

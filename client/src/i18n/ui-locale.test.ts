import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from './locale';
import { mountPhaseNavigation } from '../session/phase-navigation';
import { resetSessionStore } from '../session/session-store';
import { mountResultPanel } from '../ui/result-panel';
import { mountLeaderboardPanel } from '../ui/leaderboard-panel';
import { mountSessionConfirmModal } from '../ui/session-confirm-modal';

describe('English UI has no Portuguese leftovers', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    resetSessionStore();
    container = document.createElement('div');
    document.body.append(container);
    setLocale('en');
  });

  afterEach(() => {
    setLocale('pt-BR');
    document.body.replaceChildren();
  });

  it('follows the chosen language on the <html> element', () => {
    expect(document.documentElement.lang).toBe('en');
    setLocale('pt-BR');
    expect(document.documentElement.lang).toBe('pt-BR');
  });

  it('shows the briefing, requirements and canvas chrome in English with the English problem title', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'study' });
    const text = (id: string) => container.querySelector(`[data-testid="${id}"]`)?.textContent ?? '';

    expect(text('briefing-title')).toBe('URL Shortener');
    expect(text('briefing-start')).toBe('Start');
    expect(text('phase-back')).toBe('Home');
    expect(text('requirements-advance')).toBe('Go to canvas');
    expect(text('requirements-add-functional')).toBe('Add');
    expect(text('submit-button')).toBe('Submit');
    expect(container.querySelector('.sdq-requirements__title')?.textContent).toBe('Requirements gathering');
    expect(container.textContent).not.toMatch(/Começar|Início|Submeter|Configurações|Adicionar|Levantamento/);
  });

  it('renders result, confirm modal and ranking in English', async () => {
    mountResultPanel(
      container,
      {
        verdict: 'PARTIAL',
        score: 72,
        summary: 'ok',
        nextStep: 'Add a cache',
        strengths: [],
        criticalIssues: [],
        improvements: [],
        requirementCoverage: [{ requirement: 'Shorten', type: 'functional', status: 'covered', explanation: 'x' }],
        judgeDebate: { rigorous: 'a', pragmatic: 'b', consensus: 'c' },
        scaleNarrative: '',
      },
      { beginnerMode: false, onToggleBeginner: () => undefined },
    );
    mountSessionConfirmModal(container, { status: 'partial', onConfirm: () => undefined, onBack: () => undefined });
    const ranking = mountLeaderboardPanel(container, { fetchLeaderboard: async (problemId) => ({ problemId, entries: [] }) });
    await ranking.show('url-shortener', 'URL Shortener');

    const all = container.textContent ?? '';
    expect(all).toContain('Partial');
    expect(all).toContain('Suggested next step');
    expect(all).toContain('Requirement coverage');
    expect(all).toContain('Confirm');
    expect(all).toContain('No times recorded yet');
    expect(all).not.toMatch(/Próximo passo|Cobertura|Confirmar|Nenhum tempo|Fechar|Parcial|Modo iniciante/);
  });
});

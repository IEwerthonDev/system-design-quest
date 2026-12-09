import { MISSION_FIXTURES, type JudgeResult } from '@sdq/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../i18n/locale';
import { manualClock } from '../mission/manual-clock';
import { toCanvas } from '../mission/test-fixtures';
import { mountPhaseNavigation } from '../session/phase-navigation';
import { getSession, resetSessionStore, setGraph } from '../session/session-store';
import { initGameState } from '../test-hook';
import { setReduceMotion } from '../vfx/motion';

const judged = (verdict: JudgeResult['verdict'], score: number): JudgeResult => ({
  verdict,
  score,
  summary: 'ok',
  nextStep: '',
  scaleNarrative: '',
  strengths: [],
  criticalIssues: [],
  improvements: [],
  requirementCoverage: [],
  judgeDebate: { rigorous: '', pragmatic: '', consensus: '' },
}) as JudgeResult;

const q = (root: ParentNode, id: string) => root.querySelector<HTMLElement>(`[data-testid="${id}"]`);

describe('vitória ao concluir a missão (AD-119)', () => {
  let container: HTMLDivElement;
  beforeEach(() => {
    localStorage.clear();
    setReduceMotion(true);
    resetSessionStore();
    setLocale('pt-BR');
    initGameState();
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => document.body.replaceChildren());

  const play = async (result: JudgeResult) => {
    const onStartProblem = vi.fn();
    const nav = mountPhaseNavigation(container, {
      problemId: 'url-shortener',
      mode: 'study',
      missionClock: manualClock(),
      submitForJudging: vi.fn().mockResolvedValue(result),
      onStartProblem,
    });
    toCanvas(container);
    setGraph(MISSION_FIXTURES['url-shortener/great']!);
    q(container, 'submit-button')!.click();
    await vi.waitFor(() => expect(getSession()?.phase).toBe('result'));
    return { nav, onStartProblem };
  };

  it('selar a F1 abre a tela de vitória por cima do veredito, com selo, F2 aberta e as runas dela', async () => {
    const { onStartProblem } = await play(judged('PASS', 90));
    const screen = q(document.body, 'victory-screen');
    expect(screen).not.toBeNull();
    expect(q(document.body, 'victory-loot-seal')!.textContent).toContain('Primeiro selo desta missão');
    expect(q(document.body, 'victory-loot-mission')).not.toBeNull();
    expect(q(document.body, 'victory-loot-runes')!.textContent).toContain('API Gateway');
    expect(window.__GAME_STATE__.victory).toMatchObject({ state: 'done' });
    expect(q(container, 'result-seal')!.dataset.sealed).toBe('true');
    q(document.body, 'victory-next')!.click();
    await vi.waitFor(() => expect(onStartProblem).toHaveBeenCalledWith('rate-limiter', 'study'));
  });

  it('"Ver veredito" fecha a tela e o veredito fica; voltar ao desenho e concluir de novo traz a vitória de novo, sem empilhar', async () => {
    await play(judged('PASS', 90));
    q(document.body, 'victory-details')!.click();
    expect(q(document.body, 'victory-screen')).toBeNull();
    expect(q(container, 'judge-sidebar')).not.toBeNull();
    q(container, 'result-nav-canvas')!.click();
    await vi.waitFor(() => expect(getSession()?.phase).toBe('canvas'));
    q(container, 'submit-button')!.click();
    await vi.waitFor(() => expect(getSession()?.phase).toBe('result'));
    expect(document.querySelectorAll('[data-testid="victory-screen"]')).toHaveLength(1);
    expect(q(document.body, 'victory-loot-seal')!.textContent).toContain('Missão selada de novo');
    expect(q(document.body, 'victory-loot-mission')).toBeNull();
  });

  it('"Rever desenho" volta ao canvas', async () => {
    await play(judged('PASS', 90));
    q(document.body, 'victory-review')!.click();
    await vi.waitFor(() => expect(getSession()?.phase).toBe('canvas'));
    expect(q(document.body, 'victory-screen')).toBeNull();
  });

  it('sem selo não há tela de vitória', async () => {
    await play(judged('PARTIAL', 70));
    expect(q(document.body, 'victory-screen')).toBeNull();
    expect(q(container, 'result-seal')!.dataset.sealed).toBe('false');
  });
});

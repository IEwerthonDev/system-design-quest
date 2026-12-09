import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkPredicate, getMission, MISSION_FIXTURES, type JudgeResult } from '@sdq/shared';
import { mountPhaseNavigation } from '../session/phase-navigation';
import { getSession, resetSessionStore, setGraph } from '../session/session-store';
import { manualClock } from '../mission/manual-clock';
import { toCanvas } from '../mission/test-fixtures';
import { loadProgressState } from '../storage/progress';
import { setLocale } from '../i18n/locale';

const F1 = getMission('url-shortener')!;
const GREAT = MISSION_FIXTURES['url-shortener/great']!;
const OK = MISSION_FIXTURES['url-shortener/ok']!;

const judged = (verdict: JudgeResult['verdict'], score: number): JudgeResult => ({
  verdict,
  score,
  summary: 'ok',
  nextStep: '',
  strengths: [],
  criticalIssues: [],
  improvements: [],
  requirementCoverage: [],
  judgeDebate: { rigorous: '', pragmatic: '', consensus: '' },
  scaleNarrative: '',
});

describe('interviewer questions and stars after the seal (M-16)', () => {
  let container: HTMLDivElement;
  const q = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  beforeEach(() => {
    localStorage.clear();
    resetSessionStore();
    setLocale('pt-BR');
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => document.body.replaceChildren());

  const submit = async (graph: typeof GREAT, result: JudgeResult): Promise<void> => {
    mountPhaseNavigation(container, {
      problemId: 'url-shortener',
      mode: 'study',
      missionClock: manualClock(),
      submitForJudging: vi.fn().mockResolvedValue(result),
      upsertSessionFn: vi.fn().mockResolvedValue({ id: 's', status: 'approved' }),
    });
    toCanvas(container);
    setGraph(graph);
    q('submit-button')!.click();
    if (q('submit-goals-confirm')?.hidden === false) q('submit-goals-send')!.click();
    await vi.waitFor(() => expect(getSession()?.phase).toBe('result'));
  };

  it('a sealed submission shows its stars with XP, recorded as star events', async () => {
    await submit(GREAT, judged('PASS', 90));
    expect(q('result-seal')?.dataset.sealed).toBe('true');
    for (const b of F1.bonuses) expect(q(`result-star-xp-${b.id}`)?.textContent).toBe('+15 XP');
    expect([...(loadProgressState().quests['url-shortener']?.stars ?? [])].sort()).toEqual(F1.bonuses.map((b) => b.id).sort());
  });

  it('AD-114: the planning star needs sums that landed and a kept contract; without planning it stays off', async () => {
    await submit(GREAT, judged('PASS', 90));
    expect(q('result-star-plan')?.dataset.done).toBe('false');
    expect(loadProgressState().quests['url-shortener']?.stars ?? []).not.toContain('plan');
    document.body.replaceChildren();
    container = document.createElement('div');
    document.body.append(container);
    resetSessionStore();
    const progress = JSON.parse(localStorage.getItem('sdq-progress') ?? '{}');
    progress.quests['url-shortener'].estimateOk = true;
    localStorage.setItem('sdq-progress', JSON.stringify(progress));
    const contract = { applicable: true, clauses: [], skipped: [], suggestedTotal: 10, suggestedPicked: 9, decoysPicked: 0, score: 90 };
    await submit(GREAT, { ...judged('PASS', 92), contract });
    expect(q('result-star-plan')?.dataset.done).toBe('true');
    expect(q('result-star-xp-plan')?.textContent).toBe('+15 XP');
    expect(loadProgressState().quests['url-shortener']?.stars).toContain('plan');
  });

  it('each question applies its setup, checks the design, and gives XP only once', async () => {
    await submit(GREAT, judged('PASS', 90));
    const passing = F1.followUps.filter((fu) => checkPredicate(F1.workload, GREAT, fu.check).ok);
    const failing = F1.followUps.filter((fu) => !checkPredicate(F1.workload, GREAT, fu.check).ok);
    expect(passing.length).toBeGreaterThan(0);
    expect(q('interviewer-q-ten-x')?.textContent).toContain('Carga 10×: 128.000 RPS');
    expect(q('interviewer-q-cache-down')?.textContent).toContain('Desastre:');
    expect(q('interviewer-q-cache-down')?.textContent).toContain('Cache');
    expect(q('interviewer-q-cache-down')?.textContent).not.toContain('Servidor reinicia');
    expect(q('goal-toast')?.hidden ?? true).toBe(true);

    const fu = passing[0]!;
    q(`interviewer-answer-${fu.id}`)!.click();
    expect(q(`interviewer-result-${fu.id}`)?.textContent).toContain('Aguenta. +10 XP');
    q(`interviewer-answer-${fu.id}`)!.click();
    expect(q(`interviewer-result-${fu.id}`)?.textContent).toContain('Aguenta. (já ganha)');
    expect(loadProgressState().quests['url-shortener']?.followUps).toEqual([fu.id]);

    for (const f of failing) {
      q(`interviewer-answer-${f.id}`)!.click();
      expect(q(`interviewer-result-${f.id}`)?.textContent).toContain('Ainda não aguenta.');
    }
    expect(loadProgressState().quests['url-shortener']?.followUps).toEqual([fu.id]);
  });

  it('approved with goals open: no seal, questions stay locked, stars give no XP', async () => {
    await submit(OK, judged('PASS', 85));
    expect(q('result-seal')?.dataset.pending).toBe('true');
    expect(q('result-seal')?.textContent).toContain('Lembrar o que é lido');
    expect(q('interviewer-locked')).not.toBeNull();
    expect(q('interviewer-questions')).toBeNull();
    expect(loadProgressState().quests['url-shortener']?.stars ?? []).toEqual([]);
  });

  it('AD-067: a PARTIAL with every goal met is "quase selado", says the points missing and seals nothing', async () => {
    await submit(GREAT, judged('PARTIAL', 76));
    expect(q('result-seal')?.dataset.sealed).toBe('false');
    expect(q('result-seal')?.dataset.pending).toBe('true');
    expect(q('result-seal')?.textContent).toBe('Quase selado. Ainda falta: 4 pontos pra nota 80.');
    expect(q('interviewer-locked')).not.toBeNull();
    const record = loadProgressState().quests['url-shortener']!;
    expect(record.sealed).toBe(false);
    expect(loadProgressState().achievements.first_seal).toBeUndefined();
  });

  it('AD-068/AD-114: the contract is no seal goal; when points are missing the seal line says planning can add', async () => {
    const contract = { applicable: true, clauses: [], skipped: [], suggestedTotal: 10, suggestedPicked: 6, decoysPicked: 1, score: 40 };
    await submit(GREAT, { ...judged('PARTIAL', 76), contract });
    expect(q('result-seal')?.textContent).toBe('Quase selado. Ainda falta: 4 pontos pra nota 80; o planejamento ainda pode somar pontos (contas + requisitos, no painel da missão).');
  });

  it('AD-068: a PASS ≥ 80 with every goal seals even with a contract below 100', async () => {
    const contract = { applicable: true, clauses: [], skipped: [], suggestedTotal: 10, suggestedPicked: 6, decoysPicked: 1, score: 40 };
    await submit(GREAT, { ...judged('PASS', 90), contract });
    expect(q('result-seal')?.dataset.sealed).toBe('true');
  });

  it('AD-067: a PASS with goals open names them after "Quase selado"', async () => {
    await submit(OK, judged('PASS', 85));
    expect(q('result-seal')?.textContent).toMatch(/^Quase selado\. Ainda falta: a meta .+\.$|^Quase selado\. Ainda falta: as metas .+\.$/);
  });
});

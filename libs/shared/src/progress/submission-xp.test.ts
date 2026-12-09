import { describe, expect, it } from 'vitest';
import { getProblem } from '../problems/index';
import { applyProgressEvent, emptyProgress, totalXp, ACHIEVEMENT_XP, type ProgressEvent, type ProgressState } from './progress';
import { STAR_XP } from './xp';
import { submissionXp } from './submission-xp';

const AT = '2026-12-09T12:00:00.000Z';
const GOALS = { objective: true, met: 5, total: 5 };

const apply = (s: ProgressState, ...events: ProgressEvent[]): ProgressState => events.reduce((acc, e) => applyProgressEvent(acc, e).state, s);

function judged(id: string, score: number): ProgressEvent {
  return { kind: 'judged', problem: getProblem(id)!, result: { verdict: 'PASS', score }, mode: 'study', findings: [{ code: 'SPOF' }], locale: 'pt-BR', goals: GOALS, at: AT };
}

const star = (problemId: string, starId: string): ProgressEvent => ({ kind: 'star', problemId, starId, at: AT });

describe('XP de um envio (AD-124)', () => {
  it('sem estrela nova: só a missão e as conquistas, somando o que o total subiu', () => {
    const before = apply(emptyProgress(), judged('url-shortener', 80));
    const after = apply(before, judged('url-shortener', 90));
    const xp = submissionXp(before, after);
    expect(xp.parts.stars).toBe(0);
    expect(xp.parts.mission).toBeGreaterThan(0);
    expect(xp.total).toBe(totalXp(after) - totalXp(before));
    expect(Object.values(xp.parts).reduce((a, b) => a + b, 0)).toBe(xp.total);
  });

  it('estrelas novas entram no total, cada uma pelo STAR_XP da dificuldade (D1: 3 × 52)', () => {
    const before = emptyProgress();
    const judgedOnly = apply(before, judged('delivery-app', 92));
    const after = apply(judgedOnly, star('delivery-app', 'a'), star('delivery-app', 'b'), star('delivery-app', 'c'));
    const xp = submissionXp(before, after);
    expect(xp.parts.stars).toBe(3 * STAR_XP.hard);
    expect(xp.parts.mission).toBe(submissionXp(before, judgedOnly).parts.mission);
    expect(xp.total).toBe(totalXp(after));
    expect(xp.totalBefore).toBe(0);
    expect(xp.totalAfter).toBe(totalXp(after));
  });

  it('conquista nova aparece na parte dela e na lista', () => {
    const before = emptyProgress();
    const after = apply(before, judged('url-shortener', 90));
    const xp = submissionXp(before, after);
    expect(xp.achievements).toContain('first_seal');
    expect(xp.parts.achievements).toBe(xp.achievements.reduce((sum, id) => sum + ACHIEVEMENT_XP[id], 0));
    expect(xp.parts.mission + xp.parts.achievements + xp.parts.stars).toBe(xp.total);
  });

  it('missão já selada antes, mesmo resultado e mesmas estrelas: zero em tudo', () => {
    const before = apply(emptyProgress(), judged('url-shortener', 90), star('url-shortener', 'a'));
    const after = apply(before, judged('url-shortener', 90), star('url-shortener', 'a'));
    const xp = submissionXp(before, after);
    expect(xp.total).toBe(0);
    expect(Object.values(xp.parts).every((n) => n === 0)).toBe(true);
    expect(xp.achievements).toEqual([]);
  });

  it('replay com estrela nova numa missão já selada: só as estrelas', () => {
    const before = apply(emptyProgress(), judged('chat-system', 90));
    const after = apply(before, judged('chat-system', 85), star('chat-system', 'b'));
    const xp = submissionXp(before, after);
    expect(xp.parts.mission).toBe(0);
    expect(xp.parts.stars).toBe(STAR_XP.medium);
    expect(xp.total).toBe(STAR_XP.medium + xp.parts.achievements);
  });
});

import { describe, expect, it } from 'vitest';
import { getProblem } from '../problems/index';
import { MISSION_RUNES } from '../missions/rune-unlocks';
import { applyProgressEvent, emptyProgress, type ProgressState } from './progress';
import { victorySpoils, type VictoryInput } from './victory-loot';

const AT = '2026-12-08T12:00:00.000Z';
const GOALS = { objective: true, met: 5, total: 5 };

function judged(state: ProgressState, id: string, score: number, sealed = true): ProgressState {
  return applyProgressEvent(state, {
    kind: 'judged',
    problem: getProblem(id)!,
    result: { verdict: sealed ? 'PASS' : 'PARTIAL', score },
    mode: 'study',
    findings: [{ code: 'SPOF' }],
    locale: 'pt-BR',
    goals: GOALS,
    at: AT,
  }).state;
}

function input(over: Partial<VictoryInput> & Pick<VictoryInput, 'before' | 'after'>): VictoryInput {
  return { missionId: 'url-shortener', score: 90, sealed: true, stars: [], gauges: [], ...over };
}

const kinds = (s: ReturnType<typeof victorySpoils>) => s!.loot.map((l) => l.kind);

describe('loot da tela de vitória (AD-119)', () => {
  it('só há vitória quando a missão da trilha foi selada', () => {
    const before = emptyProgress();
    expect(victorySpoils(input({ before, after: judged(before, 'url-shortener', 70, false), sealed: false }))).toBeNull();
    expect(victorySpoils(input({ before, after: before, missionId: 'sandbox' }))).toBeNull();
  });

  it('primeiro selo da F1: selo, XP, nível, conquista, a F2 aberta e as runas dela, nessa ordem', () => {
    const before = emptyProgress();
    const after = judged(before, 'url-shortener', 90);
    const spoils = victorySpoils(input({ before, after }))!;
    expect(kinds(spoils)).toEqual(['seal', 'xp', 'level', 'achievement', 'mission', 'runes']);
    expect(spoils.loot[0]).toEqual({ kind: 'seal', missionId: 'url-shortener', first: true });
    expect(spoils.loot).toContainEqual({ kind: 'achievement', id: 'first_seal' });
    expect(spoils.loot).toContainEqual({ kind: 'mission', missionId: 'rate-limiter' });
    expect(spoils.loot).toContainEqual({ kind: 'runes', missionId: 'rate-limiter', runes: MISSION_RUNES['rate-limiter'] });
  });

  it('o XP é o que o total do progresso subiu, estrelas incluídas', () => {
    const before = emptyProgress();
    const judgedOnly = judged(before, 'url-shortener', 90);
    const withStar = applyProgressEvent(judgedOnly, { kind: 'star', problemId: 'url-shortener', starId: 'b1', at: AT }).state;
    const a = victorySpoils(input({ before, after: judgedOnly }))!.loot.find((l) => l.kind === 'xp');
    const b = victorySpoils(input({ before, after: withStar }))!.loot.find((l) => l.kind === 'xp');
    expect(b && a && b.kind === 'xp' && a.kind === 'xp' && b.amount > a.amount).toBe(true);
  });

  it('selar de novo com nota maior traz recorde e nada de missão ou runa nova', () => {
    const before = judged(emptyProgress(), 'url-shortener', 85);
    const after = judged(before, 'url-shortener', 93);
    const spoils = victorySpoils(input({ before, after, score: 93 }))!;
    expect(spoils.loot[0]).toEqual({ kind: 'seal', missionId: 'url-shortener', first: false });
    expect(spoils.loot).toContainEqual({ kind: 'record', score: 93, previous: 85 });
    expect(kinds(spoils)).not.toContain('mission');
    expect(kinds(spoils)).not.toContain('runes');
  });

  it('selar de novo sem melhorar não inventa recompensa: só o selo', () => {
    const before = judged(emptyProgress(), 'url-shortener', 90);
    const after = judged(before, 'url-shortener', 88);
    expect(kinds(victorySpoils(input({ before, after, score: 88 })))).toEqual(['seal']);
  });

  it('métricas do objetivo que o desenho bateu entram; as que não bateu ou sem valor, não', () => {
    const before = emptyProgress();
    const after = judged(before, 'url-shortener', 90);
    const spoils = victorySpoils(
      input({
        before,
        after,
        gauges: [
          { metric: 'p99', value: 120, target: 200, cmp: 'lte', ok: true },
          { metric: 'availability', value: 99.1, target: 99.9, cmp: 'gte', ok: false },
          { metric: 'capacityFactor', value: null, target: 1, cmp: 'gte', ok: true },
        ],
      }),
    )!;
    expect(spoils.loot.filter((l) => l.kind === 'gauge')).toEqual([{ kind: 'gauge', metric: 'p99', value: 120, target: 200, cmp: 'lte' }]);
  });

  it('estrelas marcam as conquistadas agora como novas', () => {
    const before = applyProgressEvent(judged(emptyProgress(), 'url-shortener', 90), { kind: 'star', problemId: 'url-shortener', starId: 'b1', at: AT }).state;
    const spoils = victorySpoils(
      input({
        before,
        after: before,
        stars: [
          { id: 'b1', done: true },
          { id: 'b2', done: true },
          { id: 'b3', done: false },
        ],
      }),
    )!;
    expect(spoils.stars).toEqual([
      { id: 'b1', done: true, fresh: false },
      { id: 'b2', done: true, fresh: true },
      { id: 'b3', done: false, fresh: false },
    ]);
  });

  it('o troféu do chefe só vale na missão do chefe e para o chefe dela', () => {
    let state = emptyProgress();
    for (const id of ['url-shortener', 'rate-limiter', 'chat-system', 'news-feed']) state = judged(state, id, 90);
    const after = judged(state, 'delivery-app', 90);
    const d1 = victorySpoils(input({ missionId: 'delivery-app', before: state, after, bossSlain: 'black-friday' }))!;
    expect(d1.loot[1]).toEqual({ kind: 'boss', bossId: 'black-friday', missionId: 'delivery-app' });
    expect(kinds(victorySpoils(input({ missionId: 'delivery-app', before: state, after, bossSlain: null })))).not.toContain('boss');
    expect(kinds(victorySpoils(input({ before: emptyProgress(), after: judged(emptyProgress(), 'url-shortener', 90), bossSlain: 'black-friday' })))).not.toContain('boss');
  });

  it('a última missão não abre outra', () => {
    let state = emptyProgress();
    for (const id of ['url-shortener', 'rate-limiter', 'chat-system', 'news-feed']) state = judged(state, id, 90);
    const after = judged(state, 'delivery-app', 90);
    const spoils = victorySpoils(input({ missionId: 'delivery-app', before: state, after }))!;
    expect(kinds(spoils)).not.toContain('mission');
    expect(kinds(spoils)).not.toContain('runes');
  });
});

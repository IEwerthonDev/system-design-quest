import { describe, expect, it } from 'vitest';
import { emptyProgress, type ProgressState } from '../progress/progress';
import { MISSION_FIXTURES } from './fichas';
import {
  isShowcaseGraph,
  showcaseFrame,
  showcasePeak,
  showcaseSource,
  showcaseTimeline,
  surgeMultiplier,
  SHOWCASE_LOOP_SECONDS,
} from './horde-showcase';

function sealed(ids: Record<string, string>): ProgressState {
  const state = emptyProgress();
  for (const [id, updatedAt] of Object.entries(ids)) {
    state.quests[id] = { problemId: id, bestScore: 90, bestVerdict: 'PASS', bestXp: 100, updatedAt, modes: ['study'], locales: ['pt-BR'], sealed: true };
  }
  return state;
}

describe('horde showcase on the home arena (AD-120)', () => {
  it('a first visit shows the first mission’s reference drawing', () => {
    const source = showcaseSource(emptyProgress());
    expect(source).toEqual({ missionId: 'url-shortener', origin: 'sample', graph: MISSION_FIXTURES['url-shortener/ok'] });
  });

  it('after sealing, the last sealed mission (by date) is the one on display, never one still to beat', () => {
    const source = showcaseSource(sealed({ 'url-shortener': '2026-12-01T00:00:00.000Z', 'rate-limiter': '2026-12-03T00:00:00.000Z' }));
    expect(source.missionId).toBe('rate-limiter');
    expect(source.origin).toBe('sealed');
    expect(showcaseSource(sealed({ 'url-shortener': '2026-12-01T00:00:00.000Z', 'chat-system': '2026-12-01T00:00:00.000Z' })).missionId).toBe('chat-system');
    const notSealed = emptyProgress();
    notSealed.quests['chat-system'] = { problemId: 'chat-system', bestScore: 60, bestVerdict: 'PARTIAL', bestXp: 10, updatedAt: '2026-12-05T00:00:00.000Z', modes: ['study'], locales: ['pt-BR'] };
    expect(showcaseSource(notSealed).origin).toBe('sample');
  });

  it('the player’s own unfinished drawing of a track mission wins over any reference', () => {
    const graph = MISSION_FIXTURES['url-shortener/bad']!;
    expect(showcaseSource(sealed({ 'url-shortener': '2026-12-01T00:00:00.000Z' }), { problemId: 'url-shortener', graph })).toEqual({ missionId: 'url-shortener', origin: 'draft', graph });
  });

  it('a draft outside the track, without a source, without connections or too big falls back', () => {
    const graph = MISSION_FIXTURES['url-shortener/bad']!;
    expect(showcaseSource(emptyProgress(), { problemId: '__sandbox__', graph }).origin).toBe('sample');
    expect(isShowcaseGraph({ ...graph, edges: [] })).toBe(false);
    expect(isShowcaseGraph({ ...graph, nodes: graph.nodes.filter((n) => n.type !== 'client_web') })).toBe(false);
    const many = Array.from({ length: 15 }, (_, i) => ({ ...graph.nodes[1]!, id: `n${i}` }));
    expect(isShowcaseGraph({ ...graph, nodes: [graph.nodes[0]!, ...many] })).toBe(false);
    expect(isShowcaseGraph(null)).toBe(false);
  });

  it('the wave starts calm, peaks past the mission load halfway through the loop and comes back', () => {
    expect(surgeMultiplier(0)).toBeCloseTo(0.45);
    expect(surgeMultiplier(SHOWCASE_LOOP_SECONDS / 2)).toBeCloseTo(1.9);
    expect(surgeMultiplier(SHOWCASE_LOOP_SECONDS)).toBeCloseTo(surgeMultiplier(0));
    expect(surgeMultiplier(-1)).toBeCloseTo(surgeMultiplier(SHOWCASE_LOOP_SECONDS - 1));
  });

  it('the real engine decides: calm keeps every piece at full health, the peak wounds the drawing that only just holds', () => {
    const source = showcaseSource(emptyProgress());
    const calm = showcaseFrame(source, 0.45);
    expect(calm.nodes.every((n) => n.hp === 1)).toBe(true);
    expect(calm.wounded).toEqual([]);
    expect(calm.rps).toBeCloseTo(12_800 * 0.45);
    const peak = showcaseFrame(source, 1.9);
    const worst = Math.min(...peak.nodes.map((n) => n.hp));
    expect(worst).toBeLessThan(0.5);
    expect(peak.wounded.length).toBeGreaterThan(0);
    expect(peak.wounded.length).toBeLessThanOrEqual(3);
    expect(peak.wounded[0]!.lostRps).toBeGreaterThan(0);
    expect(peak.nodes.find((n) => n.source)!.hp).toBe(1);
    expect(peak.edges.map((e) => e.id)).toEqual(source.graph.edges.map((e) => e.id));
    expect(peak.availability).toBeLessThan(calm.availability);
  });

  it('the timeline spreads frames over one loop and the still arena shows its worst moment', () => {
    const timeline = showcaseTimeline(showcaseSource(emptyProgress()), 8);
    expect(timeline.map((f) => f.second)).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
    const peak = showcasePeak(timeline);
    expect(peak.second).toBe(8);
    expect(peak.wounded.length).toBeGreaterThan(0);
  });
});

import { describe, expect, it } from 'vitest';
import { checkPredicate, emptyProgress, getMission, MISSION_FIXTURES, type ProgressState } from '@sdq/shared';
import { withMissionWorkload } from '@sdq/shared';
import { checkDiagnosisFix, dailyDiagnosis, dailySeed, diagnosisPool, eligibleFaults, plantFault, utcDay } from './daily-diagnosis';

function sealed(...ids: string[]): ProgressState {
  const state = emptyProgress();
  for (const id of ids) {
    state.quests[id] = { problemId: id, bestScore: 90, bestVerdict: 'PASS', bestXp: 100, updatedAt: '2026-12-01T00:00:00.000Z', modes: [], locales: [], sealed: true };
  }
  return state;
}

const days = (n: number): Date[] => Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 11, 1 + i, 15)));

describe('Diagnóstico do dia (MISSOES-V2 §3.3, M-18)', () => {
  it('without any seal the draw is always the F1, and the mode stays locked', () => {
    for (const day of days(60)) {
      const d = dailyDiagnosis(emptyProgress(), day);
      expect(d.missionId).toBe('url-shortener');
      expect(d.open).toBe(false);
    }
    expect(diagnosisPool(emptyProgress())).toEqual({ open: false, missions: ['url-shortener'] });
  });

  it('with F1 sealed only, it is always the F1 and it is open', () => {
    for (const day of days(30)) expect(dailyDiagnosis(sealed('url-shortener'), day)).toMatchObject({ missionId: 'url-shortener', open: true });
  });

  it('draws only among the sealed missions, and every sealed one comes up', () => {
    const state = sealed('url-shortener', 'rate-limiter', 'news-feed');
    const picked = new Set(days(90).map((day) => dailyDiagnosis(state, day).missionId));
    expect([...picked].sort()).toEqual(['news-feed', 'rate-limiter', 'url-shortener']);
  });

  it('a pre-v2 seal alone does not open it (it is a v2 mission diagnosis)', () => {
    expect(diagnosisPool(sealed('youtube')).open).toBe(false);
  });

  it('same UTC day, same drawing for everyone; the seed changes with the day', () => {
    const state = sealed('url-shortener', 'rate-limiter', 'chat-system');
    const a = dailyDiagnosis(state, new Date('2026-12-05T00:30:00Z'));
    const b = dailyDiagnosis(state, new Date('2026-12-05T23:59:00Z'));
    expect(b).toEqual(a);
    expect(utcDay(new Date('2026-12-05T23:59:00Z'))).toBe('2026-12-05');
    expect(dailySeed('2026-12-05')).toBe(a.seed);
    expect(dailySeed('2026-12-06')).not.toBe(dailySeed('2026-12-05'));
  });

  it('the planted drawing breaks the mission goal that its reference meets', () => {
    const state = sealed('url-shortener', 'rate-limiter', 'chat-system', 'news-feed', 'delivery-app');
    const seen = new Set<string>();
    for (const day of days(40)) {
      const d = dailyDiagnosis(state, day);
      const mission = getMission(d.missionId)!;
      expect(checkPredicate(mission.workload, d.graph, d.check).ok).toBe(false);
      expect(d.graph.simulation?.rps).toBe(mission.workload.totalRps);
      seen.add(d.fault);
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('each fault changes only what it says', () => {
    const great = MISSION_FIXTURES['news-feed/great']!;
    const short = plantFault(great, 'replica_short')!;
    const changed = short.nodes.filter((n, i) => n.replicas !== great.nodes[i]!.replicas);
    expect(changed).toHaveLength(1);
    expect(short.edges).toEqual(great.edges);
    const offPath = plantFault(great, 'cache_off_path')!;
    const caches = new Set(great.nodes.filter((n) => n.type === 'cache_redis').map((n) => n.id));
    expect(offPath.edges.some((e) => caches.has(e.from) || caches.has(e.to))).toBe(false);
    expect(offPath.nodes).toEqual(great.nodes);
    const noConsumer = plantFault(great, 'queue_no_consumer')!;
    const queues = new Set(great.nodes.filter((n) => n.type === 'message_queue' || n.type === 'kafka').map((n) => n.id));
    expect(noConsumer.edges.some((e) => queues.has(e.from))).toBe(false);
    expect(plantFault(MISSION_FIXTURES['url-shortener/great']!, 'limit_too_high')).toBeNull();
  });

  it('uses the ficha disasters marked plantInDiagnosis: the reference survives them, the planted drawing does not', () => {
    const withDisaster = eligibleFaults('url-shortener', 'great').filter((c) => c.disaster);
    expect(withDisaster.length).toBeGreaterThan(0);
    for (const c of withDisaster) {
      expect(c.disaster?.plantInDiagnosis).toBe(true);
      expect(c.check.kind).toBe('underDisaster');
    }
    const state = sealed('url-shortener', 'rate-limiter', 'chat-system', 'news-feed', 'delivery-app');
    expect(days(60).some((day) => dailyDiagnosis(state, day).disaster !== null)).toBe(true);
  });

  it('checks the fix with the same predicate: the broken drawing still fails with a reason, the reference passes', () => {
    const state = sealed('url-shortener');
    const d = dailyDiagnosis(state, new Date('2026-12-06T12:00:00Z'));
    const broken = checkDiagnosisFix(d, d.graph);
    expect(broken.fixed).toBe(false);
    expect(broken.misses.length).toBeGreaterThan(0);
    const mission = getMission(d.missionId)!;
    const reference = withMissionWorkload(MISSION_FIXTURES[`${d.missionId}/${d.base}`]!, mission.workload);
    expect(checkDiagnosisFix(d, reference)).toEqual({ fixed: true, misses: [] });
  });
});

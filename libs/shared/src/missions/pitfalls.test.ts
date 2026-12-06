import { describe, expect, it } from 'vitest';
import { MISSION_FIXTURES, MISSIONS } from './fichas';
import { triggeredPitfalls } from './pitfalls';

describe('armadilhas clássicas das fichas', () => {
  it('every mission has at least two pitfalls a drawing can show', () => {
    for (const m of MISSIONS) expect(m.pitfalls.filter((p) => p.trap).length, m.id).toBeGreaterThanOrEqual(2);
  });

  it('the "ótimo" reference falls into none; the "ruim" one falls into at least one (F2\'s has no limiter at all)', () => {
    for (const m of MISSIONS) {
      expect(triggeredPitfalls(m, MISSION_FIXTURES[`${m.id}/great`]!), `${m.id}/great`).toEqual([]);
      if (m.id !== 'rate-limiter') expect(triggeredPitfalls(m, MISSION_FIXTURES[`${m.id}/bad`]!).length, `${m.id}/bad`).toBeGreaterThan(0);
    }
  });

  it('F2: a limiter with no shared counter and a fixed window falls into those pitfalls (and the ok reference already retries 3 times)', () => {
    const f2 = MISSIONS.find((m) => m.id === 'rate-limiter')!;
    const ok = structuredClone(MISSION_FIXTURES['rate-limiter/ok']!);
    ok.edges = ok.edges.filter((e) => !(e.from === 'rl' && e.to === 'counter'));
    const rl = ok.nodes.find((n) => n.id === 'rl')!;
    if (rl.config?.kind === 'rate_limiter') rl.config = { ...rl.config, algorithm: 'fixed_window' };
    const texts = triggeredPitfalls(f2, ok).map((p) => p.text.en);
    expect(texts).toEqual([f2.pitfalls[0]!.text.en, f2.pitfalls[3]!.text.en, f2.pitfalls[5]!.text.en]);
  });

  it('an empty canvas falls into nothing', () => {
    for (const m of MISSIONS) expect(triggeredPitfalls(m, { nodes: [], edges: [] })).toEqual([]);
  });
});

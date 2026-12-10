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

  it('D1: publicar direto sem Outbox Relay cai na armadilha de dual write; o ótimo, que publica pelo relay, não', () => {
    const d1 = MISSIONS.find((m) => m.id === 'delivery-app')!;
    const trap = d1.pitfalls.find((p) => p.text.en.includes('Outbox Relay'))!;
    expect(trap.trap).toBeDefined();
    const great = MISSION_FIXTURES['delivery-app/great']!;
    expect(triggeredPitfalls(d1, great)).not.toContain(trap);
    const direct = structuredClone(great);
    direct.nodes = direct.nodes.filter((n) => n.type !== 'outbox_relay');
    direct.edges = [...direct.edges.filter((x) => x.from !== 'relay' && x.to !== 'relay'), { id: 'assign-events', from: 'assign', to: 'events', direction: 'forward' }];
    expect(triggeredPitfalls(d1, direct)).toContain(trap);
  });

  it('F2: o Gateway com 3 retries cai na armadilha de retentativa; com o Circuit breaker ligado, não', () => {
    const f2 = MISSIONS.find((m) => m.id === 'rate-limiter')!;
    const trap = f2.pitfalls[5]!;
    const ok = MISSION_FIXTURES['rate-limiter/ok']!;
    expect(triggeredPitfalls(f2, ok)).toContain(trap);
    const breaker = structuredClone(ok);
    for (const n of breaker.nodes) if (n.config?.kind === 'api_gateway') n.config = { ...n.config, circuitBreaker: true };
    expect(triggeredPitfalls(f2, breaker)).not.toContain(trap);
  });
});

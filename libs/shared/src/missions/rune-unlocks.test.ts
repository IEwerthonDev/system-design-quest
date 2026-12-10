import { describe, expect, it } from 'vitest';
import { getComponentsByCategory } from '../catalog/component-catalog';
import { MISSION_FIXTURES, MISSIONS } from './fichas';
import { MISSION_RUNES, missionNumber, newRunesOf, runeUnlockMission, unlockedRunes } from './rune-unlocks';

const allTypes = [...getComponentsByCategory(2).values()].flat().map((m) => m.type);

describe('runas por missão (AD-116)', () => {
  it('cada runa do catálogo abre em exatamente uma missão', () => {
    const assigned = Object.values(MISSION_RUNES).flat();
    expect(new Set(assigned).size).toBe(assigned.length);
    expect([...assigned].sort()).toEqual([...allTypes].sort());
  });

  it('a ordem das runas segue a trilha das missões', () => {
    expect(Object.keys(MISSION_RUNES)).toEqual(MISSIONS.map((m) => m.id));
  });

  it.each(MISSIONS.map((m) => [m.tier, m] as const))('%s: os desenhos de referência e as dicas só usam runas abertas na missão', (_tier, mission) => {
    const open = unlockedRunes(mission.id)!;
    for (const ref of mission.references) {
      for (const node of MISSION_FIXTURES[ref.graphFixture]!.nodes) expect(open.has(node.type), `${ref.graphFixture}: ${node.type}`).toBe(true);
    }
    for (const step of mission.steps) {
      for (const hint of step.hints) if (hint.focus?.type) expect(open.has(hint.focus.type), `${step.id}: ${hint.focus.type}`).toBe(true);
    }
  });

  it('missão selada mantém as runas dela abertas nas missões anteriores', () => {
    expect(unlockedRunes('url-shortener')!.has('websocket_gateway')).toBe(false);
    expect(unlockedRunes('url-shortener', (id) => id === 'chat-system')!.has('websocket_gateway')).toBe(true);
    expect(unlockedRunes('chat-system')!.has('rate_limiter')).toBe(true);
    expect(unlockedRunes('chat-system')!.has('microservice')).toBe(false);
  });

  it('fora da trilha não há trava', () => {
    expect(unlockedRunes('sandbox')).toBeNull();
    expect(missionNumber('sandbox')).toBe(0);
  });

  it('diz onde cada runa abre e o que cada missão traz de novo', () => {
    expect(runeUnlockMission('pub_sub')).toBe('chat-system');
    expect(missionNumber('chat-system')).toBe(3);
    expect(newRunesOf('url-shortener')).toEqual([]);
    expect(newRunesOf('delivery-app')).toEqual(['serverless', 'outbox_relay', 'monitoring', 'logging']);
  });
});

import { playWaveNow } from './rogue-run.test-helper';
import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph } from '@sdq/shared';
import type { AnalyticsProps } from '../analytics/track';
import { createRogueController, type RogueController } from './rogue-controller';
import { renderRogueEnd } from '../ui/rogue-end';
import type { RogueSubmitResult } from './rogue-api';
import { setLocale } from '../i18n/locale';

/** Design §8 and §13.13: the exact properties of each Ultimato event. */
const EVENT_PROPS: Record<string, readonly string[]> = {
  rogue_start: ['seedKind', 'rules'],
  rogue_wave: ['round', 'outcome', 'damage', 'curses', 'nodes'],
  rogue_offer: ['round', 'ids', 'previewWounded'],
  rogue_choice: ['round', 'id', 'index', 'danger', 'reward'],
  rogue_reroll: ['round'],
  rogue_cashout: ['round', 'score'],
  rogue_end: ['result', 'round', 'score'],
  rogue_blocked_delete: ['curseId'],
  rogue_submit: ['status', 'code'],
  rogue_boon_offer: ['round', 'ids', 'guaranteed', 'wounded'],
  rogue_boon_pick: ['round', 'id', 'index', 'rarity', 'saved'],
  rogue_boon_skip: ['round'],
  rogue_boon_consumed: ['id', 'round'],
};

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

/** Plays a whole run the way a player could: sturdier drawing, rerolls when it can, picks and skips Bênçãos, cashes out at the n-th Crossroads. */
function playRun(c: RogueController, cashOutAt: number | null): void {
  let rerolled = false;
  let crossroads = 0;
  let blessTurn = 0;
  for (let guard = 0; guard < 80 && c.status() !== 'ended'; guard++) {
    const status = c.status();
    if (status === 'building') {
      const g = c.workingGraph();
      const sturdier: ArchitectureGraph = { ...g, nodes: g.nodes.map((n) => (n.type === 'app_server' ? { ...n, replicas: 3 } : n)) };
      if (!playWaveNow(c, sturdier).ok) playWaveNow(c, g);
    } else if (status === 'crossroads') {
      crossroads++;
      if (cashOutAt !== null && crossroads >= cashOutAt) c.cashout();
      else if (!rerolled && c.reroll().ok) rerolled = true;
      else c.choose(0);
    } else if (status === 'blessing') {
      c.bless(blessTurn++ % 2 === 0 ? 0 : null);
    }
  }
}

describe('Ultimato telemetry (RG-11, design §8 / §13.13)', () => {
  it('every rogue_* event carries exactly the design properties, and a free seed never leaves the client', () => {
    const calls: Array<[string, AnalyticsProps | undefined]> = [];
    const seeds = [918273, 564738, 102938, 475869, 66665, 88442];
    seeds.forEach((seed, i) => {
      const c = createRogueController({ start: { kind: 'free', seed }, mode: 'rogue', storage: memoryStorage(), trackFn: (name, props) => calls.push([name, props]) });
      playRun(c, i % 2 === 0 ? 1 : null);
      expect(c.status()).toBe('ended');
    });
    const seen = new Set(calls.map(([name]) => name));
    for (const name of ['rogue_start', 'rogue_wave', 'rogue_offer', 'rogue_choice', 'rogue_cashout', 'rogue_end']) expect(seen, name).toContain(name);
    for (const [name, props] of calls) {
      expect(name.startsWith('rogue_'), name).toBe(true);
      expect(Object.keys(EVENT_PROPS), name).toContain(name);
      expect(Object.keys(props ?? {}).sort(), name).toEqual([...EVENT_PROPS[name]!].sort());
      for (const value of Object.values(props ?? {})) expect(['string', 'number']).toContain(typeof value);
    }
    const sent = JSON.stringify(calls);
    for (const seed of seeds) expect(sent).not.toContain(String(seed));
  });

  it('the daily run says only its kind, too', () => {
    const calls: Array<[string, AnalyticsProps | undefined]> = [];
    const c = createRogueController({ start: { kind: 'daily', date: '2026-12-06' }, mode: 'rogue', storage: memoryStorage(), trackFn: (name, props) => calls.push([name, props]) });
    expect(calls[0]).toEqual(['rogue_start', { seedKind: 'daily', rules: 'v3' }]);
    expect(JSON.stringify(calls)).not.toContain(String(c.state().seed));
  });

  it('rogue_submit carries status and code only, never the log or the seed', async () => {
    setLocale('pt-BR');
    const storage = memoryStorage();
    const c = createRogueController({ start: { kind: 'free', seed: 777123 }, mode: 'rogue', storage, trackFn: () => undefined });
    playRun(c, 1);
    const calls: Array<[string, AnalyticsProps | undefined]> = [];
    const results: RogueSubmitResult[] = [{ status: 'verified', score: c.state().finalScore!, result: 'cashout', official: false, rank: null }, { status: 'rejected', code: 'OFFER_MISMATCH' }];
    for (const res of results) {
      const host = document.createElement('div');
      document.body.append(host);
      const handle = renderRogueEnd(host, { state: c.state(), log: c.log() }, { onPlayAgain: () => undefined, onBoard: () => undefined }, {
        api: { submit: async () => res, board: async () => ({ ok: true, entries: [] }) },
        track: (name, props) => calls.push([name, props]),
        recordProgress: () => null,
        now: () => new Date('2026-12-06T12:00:00Z'),
      });
      await handle.settled;
      handle.destroy();
      host.remove();
    }
    const submits = calls.filter(([name]) => name === 'rogue_submit');
    expect(submits.map(([, p]) => p)).toEqual([
      { status: 'ok', code: 'verified' },
      { status: 'rejected', code: 'OFFER_MISMATCH' },
    ]);
    expect(JSON.stringify(calls)).not.toContain('777123');
  });
});

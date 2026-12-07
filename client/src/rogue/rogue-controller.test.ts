import { playWaveNow } from './rogue-run.test-helper';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dailySeed, ROGUE_START_GRAPH, type ArchitectureGraph } from '@sdq/shared';
import { initGameState } from '../test-hook';
import { createRogueController, RogueModeError } from './rogue-controller';
import { loadStoredRun, ROGUE_STORAGE_KEY } from './rogue-storage';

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

const START_TYPES = ['client_web', 'client_mobile', 'dns', 'load_balancer', 'app_server', 'sql_db'];

describe('rogue controller (T15, RG-01)', () => {
  let storage: Storage;
  const trackFn = vi.fn();
  beforeEach(() => {
    storage = memoryStorage();
    trackFn.mockReset();
    initGameState();
  });

  it('starts a free run at round 1 with full integrity, the start drawing and the 6 start types', () => {
    const c = createRogueController({ start: { kind: 'free', seed: 123 }, mode: 'rogue', storage, trackFn });
    expect(c.state()).toMatchObject({ seed: 123, mode: 'free', round: 1, status: 'building', integrity: { value: 100, max: 100 } });
    expect(c.state().unlocked).toEqual(START_TYPES);
    expect(c.workingGraph().nodes.map((n) => n.type)).toEqual(ROGUE_START_GRAPH.nodes.map((n) => n.type));
    expect(window.__GAME_STATE__.rogue).toMatchObject({ round: 1, status: 'building', integrity: 100, spoils: 0, curses: [], offer: null, result: null });
  });

  it('the next wave shows the Tesouro of the ruleset: round 1 at 1,000 RPS has a $650 ceiling', () => {
    const c = createRogueController({ start: { kind: 'free', seed: 123 }, mode: 'rogue', storage, trackFn });
    expect(c.nextWave()).toEqual({ round: 1, rps: 1000, capUsd: 650 });
  });

  it('the daily run uses the same seed for everyone on the same UTC day and another one the next day', () => {
    const a = createRogueController({ start: { kind: 'daily', date: '2026-12-06' }, mode: 'rogue', storage: memoryStorage(), trackFn });
    const b = createRogueController({ start: { kind: 'daily', date: '2026-12-06' }, mode: 'rogue', storage: memoryStorage(), trackFn });
    const next = createRogueController({ start: { kind: 'daily', date: '2026-12-07' }, mode: 'rogue', storage: memoryStorage(), trackFn });
    expect(a.state().seed).toBe(b.state().seed);
    expect(a.state().seed).toBe(dailySeed('2026-12-06'));
    expect(next.state().seed).not.toBe(a.state().seed);
    expect(a.state()).toMatchObject({ mode: 'daily', dailyDate: '2026-12-06' });
  });

  it('refuses any mode but rogue: the interview mode has no path into a run', () => {
    for (const mode of ['interview', 'study', 'sandbox'] as const) {
      expect(() => createRogueController({ start: { kind: 'free', seed: 1 }, mode, storage, trackFn })).toThrow(RogueModeError);
    }
    expect(storage.getItem(ROGUE_STORAGE_KEY)).toBeNull();
  });

  it('a run in progress survives a reload: the log is saved in sdq-rogue-run and replays to the same state', () => {
    const c = createRogueController({ start: { kind: 'free', seed: 42 }, mode: 'rogue', storage, trackFn });
    expect(playWaveNow(c, c.workingGraph()).ok).toBe(true);
    const moved: ArchitectureGraph = { ...c.workingGraph(), nodes: c.workingGraph().nodes.map((n) => (n.type === 'app_server' ? { ...n, replicas: 3 } : n)) };
    c.saveDraft(moved);
    expect(loadStoredRun(storage)?.commands).toHaveLength(2);

    initGameState();
    const again = createRogueController({ start: { kind: 'resume' }, mode: 'rogue', storage, trackFn });
    expect(again.resumed).toBe(true);
    expect(again.state()).toEqual(c.state());
    expect(again.workingGraph().nodes.find((n) => n.type === 'app_server')?.replicas).toBe(3);
    expect(window.__GAME_STATE__.rogue).toMatchObject({ round: c.state().round, spoils: c.state().spoils });
  });

  it('opening the same seed again resumes the unfinished run instead of starting over', () => {
    const c = createRogueController({ start: { kind: 'free', seed: 7 }, mode: 'rogue', storage, trackFn });
    playWaveNow(c, c.workingGraph());
    const again = createRogueController({ start: { kind: 'free', seed: 7 }, mode: 'rogue', storage, trackFn });
    expect(again.resumed).toBe(true);
    expect(again.state().rounds).toHaveLength(1);
    const other = createRogueController({ start: { kind: 'free', seed: 8 }, mode: 'rogue', storage, trackFn });
    expect(other.resumed).toBe(false);
    expect(other.state().round).toBe(1);
  });

  it('a broken or tampered save is ignored', () => {
    storage.setItem(ROGUE_STORAGE_KEY, '{"v":1,"rules":"v2","seed":5,"mode":"free","commands":[{"kind":"cashout"}]}');
    expect(() => createRogueController({ start: { kind: 'resume' }, mode: 'rogue', storage, trackFn })).toThrow(RogueModeError);
    const fresh = createRogueController({ start: { kind: 'free', seed: 5 }, mode: 'rogue', storage, trackFn });
    expect(fresh.resumed).toBe(false);
  });

  it('__GAME_STATE__.rogue follows the reducer after a wave, and the forecast matches the wave', () => {
    const c = createRogueController({ start: { kind: 'free', seed: 99 }, mode: 'rogue', storage, trackFn });
    const changes: string[] = [];
    c.subscribe((ch) => changes.push(ch.cause));
    const g = c.workingGraph();
    const forecast = c.forecast(g)!;
    const result = playWaveNow(c, g);
    expect(result.ok).toBe(true);
    const wave = c.lastRound()!.wave;
    expect(forecast.outcome).toBe(wave.outcome);
    expect(forecast.damage.total).toBe(wave.damage.total);
    expect(changes).toEqual(['seal', 'finish']);
    expect(window.__GAME_STATE__.rogue).toMatchObject({ round: 2, lastWave: { round: 1, outcome: wave.outcome } });
  });

  it('rejects a drawing with a locked type and leaves the state alone', () => {
    const c = createRogueController({ start: { kind: 'free', seed: 3 }, mode: 'rogue', storage, trackFn });
    const g = c.workingGraph();
    const withCache: ArchitectureGraph = { ...g, nodes: [...g.nodes, { id: 'cache', type: 'cache_redis', label: 'Cache', position: { x: 0, y: 200 } }] };
    expect(c.isLocked('cache_redis')).toBe(true);
    expect(playWaveNow(c, withCache)).toMatchObject({ ok: false, code: 'LOCKED_COMPONENT' });
    expect(c.state().round).toBe(1);
  });

  it('telemetry: rogue_start carries the seed kind, never the free seed', () => {
    createRogueController({ start: { kind: 'free', seed: 31337 }, mode: 'rogue', storage, trackFn });
    expect(trackFn).toHaveBeenCalledWith('rogue_start', { seedKind: 'free', rules: 'v3' });
    expect(JSON.stringify(trackFn.mock.calls)).not.toContain('31337');
  });

  it('live wave: a fix at second t enters the log with t, a second change in the same second replaces it, and the reload resumes at the clock', () => {
    const c = createRogueController({ start: { kind: 'free', seed: 61 }, mode: 'rogue', storage, trackFn });
    const g = c.workingGraph();
    expect(c.startWave(g).ok).toBe(true);
    expect(c.status()).toBe('wave');
    c.setWaveClock(12.6);
    const more = (n: number): ArchitectureGraph => ({ ...g, nodes: g.nodes.map((x) => (x.type === 'app_server' ? { ...x, replicas: n } : x)) });
    expect(c.changesWave({ ...g, nodes: g.nodes.map((x) => ({ ...x, position: { x: x.position.x + 5, y: 0 } })) })).toBe(false);
    expect(c.changesWave(more(5))).toBe(true);
    expect(c.editWave(more(5)).ok).toBe(true);
    expect(c.editWave(more(6)).ok).toBe(true);
    const edits = c.log().commands.filter((cmd) => cmd.kind === 'edit');
    expect(edits).toHaveLength(1);
    expect(edits[0]).toMatchObject({ kind: 'edit', at: 12 });
    expect(c.timeline()!.map((e) => e.at)).toEqual([0, 12]);
    c.setWaveClock(5);
    expect(c.waveClock()).toBe(12.6);
    c.setSpeed('fast');

    initGameState();
    const again = createRogueController({ start: { kind: 'resume' }, mode: 'rogue', storage, trackFn });
    expect(again.status()).toBe('wave');
    expect(Math.floor(again.waveClock())).toBe(12);
    expect(again.speed()).toBe('fast');
    expect(again.finishWave().ok).toBe(true);
    expect(again.lastRound()!.wave.segments.some((s) => s.rev === 1)).toBe(true);
    expect(again.speed()).toBe('fast');
  });

  it('the speed never changes the result: the same fixes at the same seconds give the same wave', () => {
    const play = (speed: 'normal' | 'fast'): number => {
      const store = new Map<string, string>();
      const mem = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear(), key: () => null, length: 0 } as Storage;
      const c = createRogueController({ start: { kind: 'free', seed: 62 }, mode: 'rogue', storage: mem, trackFn, testHook: false });
      c.setSpeed(speed);
      const g = c.workingGraph();
      c.startWave(g);
      c.setWaveClock(30);
      c.editWave({ ...g, nodes: g.nodes.map((x) => (x.type === 'app_server' ? { ...x, replicas: 6 } : x)) });
      c.finishWave();
      return c.state().integrity.value * 100000 + c.state().spoils;
    };
    expect(play('fast')).toBe(play('normal'));
  });
});

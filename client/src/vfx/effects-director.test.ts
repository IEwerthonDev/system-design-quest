import { beforeEach, describe, expect, it } from 'vitest';
import { createEffectsDirector, DAMAGE_EVERY_MS, MAX_BIG_RECIPES, type DirectorOptions, type FxTestState } from './effects-director';
import { createFakeStage, fakeEdge, fakeNode, type FakeStage } from './fake-stage';
import type { FxEvent } from './fx-events';
import { QUALITY_BUDGET } from './quality';

const client = fakeNode('client', 0, { source: true, school: 'client' });
const app = fakeNode('app', 300);
const sql = fakeNode('sql', 600, { school: 'data', rarity: 'rare' });
const nodes = [client, app, sql];
const edges = [fakeEdge('e1', client, app), fakeEdge('e2', app, sql)];

/** Seeded, so every run of the suite spawns the same particles. */
function seeded(seed = 7): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function setup(over: Partial<DirectorOptions> = {}) {
  let clock = 0;
  let reduced = false;
  const stage: FakeStage = createFakeStage(nodes, edges, { curses: { x: 500, y: 10 }, boons: { x: 520, y: 30 }, integrity: { x: 400, y: 10 }, spoils: { x: 450, y: 10 }, 'end-seal': { x: 500, y: 200 }, relics: { x: 900, y: 20 } });
  const states: FxTestState[] = [];
  const director = createEffectsDirector({ stage, quality: 'high', reduced: () => reduced, now: () => clock, frame: null, random: seeded(), onState: (s) => states.push(s), ...over });
  /** Moves the injected clock in 16 ms frames. */
  const advance = (ms: number): void => {
    for (let left = ms; left > 0; left -= 16) {
      clock += Math.min(16, left);
      director.tick();
    }
  };
  return { stage, director, advance, states, setReduced: (v: boolean) => (reduced = v), clock: () => clock };
}

const curse: FxEvent = { kind: 'rogue.curse.applied', curseId: 'noisy_neighbor', name: 'Vizinho barulhento', tier: 2, target: 'app', targetLabel: 'App Server' };
const boon: FxEvent = { kind: 'rogue.boon.applied', boonId: 'staff_oncall', name: 'Staff de plantão', rarity: 'rare', target: 'sql', targetLabel: 'SQL', lasts: 'até a onda 5' };
const heat = (pct: number, level: 'warm' | 'hot' | 'saturated' | 'cool'): FxEvent => ({ kind: 'node.heat', nodeId: 'app', label: 'App Server', level, utilization: pct / 100, reason: 'CPU no limite.' });

describe('EffectsDirector', () => {
  beforeEach(() => localStorage.clear());

  it('toca a invocação em fases: círculo, clarão, faíscas, e para o laço quando acaba', () => {
    const { stage, director, advance } = setup();
    director.emit({ kind: 'node.summoned', nodeId: 'sql' });
    advance(16);
    expect(stage.motions.map((m) => m.name)).toEqual(['summon']);
    expect(director.state().active).toEqual(['node.summoned:sql']);
    expect(director.state().particles).toBe(0);
    advance(320);
    expect(director.state().particles).toBe(1);
    advance(48);
    expect(director.state().particles).toBeGreaterThan(20);
    advance(2000);
    expect(director.state().active).toEqual([]);
    expect(director.state().particles).toBe(0);
    expect(stage.said.at(-1)?.text).toContain('SQL');
  });

  it('movimento reduzido: nenhuma partícula, nenhum deslocamento, e a mesma informação em texto e marca', () => {
    const { stage, director, advance, setReduced } = setup();
    setReduced(true);
    const all: FxEvent[] = [
      { kind: 'node.summoned', nodeId: 'sql' },
      { kind: 'edge.created', edgeId: 'e2', from: 'app', to: 'sql' },
      curse,
      boon,
      heat(96, 'hot'),
      { kind: 'node.queue', nodeId: 'app', depth: 340 },
      { kind: 'node.down', nodeId: 'sql', label: 'SQL', cause: 'Queda de instância.' },
      { kind: 'rogue.wave.started', round: 3, rps: 3050, durationMs: 6000, beats: [{ at: 0.5, nodeId: 'app', pct: 132, strikes: ['app'], failing: true }], labels: { app: 'App Server' } },
      { kind: 'rogue.wave.wounded', round: 3, damage: 15, causes: [{ cause: 'errors', damage: 15 }], absorbed: 0, culprit: 'app', culpritLabel: 'App Server', pct: 132 },
      { kind: 'rogue.run.victory', score: 6210 },
      { kind: 'rogue.card.shown', offer: 'curse', index: 0, rarity: 'rare', center: { x: 300, y: 300 }, delayMs: 0 },
      { kind: 'rogue.card.selected', offer: 'curse', index: 0, rarity: 'rare', center: { x: 300, y: 300 } },
      { kind: 'rogue.card.confirmed', offer: 'curse', id: 'noisy_neighbor', index: 0, rarity: 'rare', center: { x: 300, y: 300 }, delayMs: 150 },
    ];
    for (const e of all) {
      director.emit(e);
      advance(64);
      expect(director.state().particles, e.kind).toBe(0);
    }
    advance(7000);
    expect(stage.motions).toEqual([]);
    expect(stage.lastSprites).toBe(0);
    expect(stage.packets).toBe(false);
    expect(stage.marks.get('app:curse')).toMatchObject({ name: 'Vizinho barulhento', tier: 2 });
    expect(stage.marks.get('sql:boon')).toMatchObject({ name: 'Staff de plantão', lasts: 'até a onda 5' });
    expect(stage.marks.get('app:queue')).toMatchObject({ depth: 340 });
    expect(stage.marks.get('sql:down')).toMatchObject({ cause: 'Queda de instância.' });
    expect(stage.marks.get('app:wound')).toMatchObject({ pct: 132 });
    expect(stage.boardMarks.get('ended:run')).toMatchObject({ result: 'victory' });
    const said = stage.said.map((s) => s.text).join('\n');
    expect(said).toContain('Vizinho barulhento (grau II) marcou App Server');
    expect(said).toContain('Staff de plantão protege SQL');
    expect(said).toContain('Gargalo: App Server a 96%');
    expect(said).toContain('CPU no limite.');
    expect(said).toContain('SQL caiu');
    expect(said).toContain('Onda 3 feriu: −15 de Integridade. Erros demais para o SLO: −15. Quem cedeu: App Server, a 132%.');
    expect(said).toContain('Vitória');
    expect(director.state().reduced).toBe(true);
  });

  it('com efeitos ligados a marca e o texto são os mesmos do modo reduzido', () => {
    const moving = setup();
    const still = setup();
    still.setReduced(true);
    for (const s of [moving, still]) {
      s.director.emit(curse);
      s.director.emit(boon);
      s.director.emit(heat(104, 'saturated'));
      s.advance(3000);
    }
    expect([...moving.stage.marks.entries()].sort()).toEqual([...still.stage.marks.entries()].sort());
    expect(moving.stage.said).toEqual(still.stage.said);
    expect(moving.stage.motions.length).toBeGreaterThan(0);
  });

  it('maldição com alvo: selo voa, impacto, e o selo fica no nó; trocar para reduzido no meio pula para o fim', () => {
    const { stage, director, advance, setReduced } = setup();
    director.emit(curse);
    advance(16);
    expect(stage.motions[0]).toMatchObject({ name: 'seal-fly', tier: 2 });
    expect(stage.marks.has('app:curse')).toBe(false);
    advance(200);
    setReduced(true);
    director.refreshMotion();
    expect(stage.marks.get('app:curse')).toMatchObject({ kind: 'curse', tier: 2 });
    expect(director.state().active).toEqual([]);
    expect(director.state().particles).toBe(0);
  });

  it('maldição sem alvo marca o tabuleiro inteiro', () => {
    const { stage, director, advance } = setup();
    director.emit({ ...curse, target: null, targetLabel: null } as FxEvent);
    advance(1500);
    expect(stage.boardMarks.get('curse:noisy_neighbor')).toMatchObject({ name: 'Vizinho barulhento' });
    expect(stage.said.at(-1)?.text).toContain('vale para o sistema todo');
    expect(stage.motions.some((m) => m.name === 'vignette')).toBe(true);
  });

  it('coalescência: um node.heat novo do mesmo nó substitui o anterior', () => {
    const { stage, director, advance } = setup();
    director.emit(heat(72, 'warm'));
    director.emit(heat(96, 'hot'));
    advance(16);
    expect(director.state().active.filter((k) => k === 'node.heat:app').length).toBeLessThanOrEqual(1);
    expect(stage.marks.get('app:heat')).toMatchObject({ level: 'hot', pct: 96 });
    director.emit(heat(0, 'cool'));
    expect(stage.marks.has('app:heat')).toBe(false);
  });

  it('lote: muitas invocações no mesmo frame viram só o materializa, com defasagem e teto de 400 ms', () => {
    const many = Array.from({ length: 12 }, (_, i) => fakeNode(`n${i}`, i * 220));
    const stage = createFakeStage(many);
    let clock = 0;
    const director = createEffectsDirector({ stage, quality: 'high', reduced: () => false, now: () => clock, frame: null, random: seeded() });
    for (const n of many) director.emit({ kind: 'node.summoned', nodeId: n.id });
    clock += 16;
    director.tick();
    expect(stage.motions.every((m) => m.name === 'materialize')).toBe(true);
    expect(stage.motions).toHaveLength(12);
    const delays = stage.motions.map((m) => (m.name === 'materialize' ? m.delayMs : -1));
    expect(Math.max(...delays)).toBeLessThanOrEqual(400);
    expect(new Set(delays).size).toBe(12);
    expect(director.state().particles).toBe(0);
  });

  it('no máximo 4 receitas grandes: a 5ª de prioridade igual entra reduzida; uma mais importante toma o lugar da mais fraca', () => {
    const many = Array.from({ length: 6 }, (_, i) => fakeNode(`n${i}`, i * 220));
    const stage = createFakeStage(many, [], { 'end-seal': { x: 10, y: 10 } });
    const clock = 0;
    const director = createEffectsDirector({ stage, quality: 'high', reduced: () => false, now: () => clock, frame: null, random: seeded() });
    for (let i = 0; i < MAX_BIG_RECIPES + 1; i++) director.emit({ kind: 'node.down', nodeId: `n${i}`, label: `N${i}`, cause: 'x' });
    expect(stage.motions.filter((m) => m.name === 'shatter')).toHaveLength(MAX_BIG_RECIPES);
    expect(stage.marks.get('n4:down')).toBeTruthy();
    expect(stage.marks.has('n0:down')).toBe(false);
    director.emit({ kind: 'rogue.run.victory', score: 10 });
    expect(stage.motions.some((m) => m.name === 'stamp')).toBe(true);
    expect([...stage.marks.keys()].filter((k) => k.endsWith(':down'))).toHaveLength(2);
    expect(director.state().active).toContain('rogue.run.victory');
  });

  it('orçamento: o teto de partículas do nível vale mesmo com uma onda inteira, e baixar a qualidade corta na hora', () => {
    const { director, advance } = setup({ quality: 'low' });
    director.emit({ kind: 'rogue.wave.started', round: 1, rps: 80000, durationMs: 6000, beats: [{ at: 0.1, nodeId: 'app', pct: 140, strikes: ['app'], failing: true }], labels: {} });
    director.emit({ kind: 'rogue.run.victory', score: 1 });
    let peak = 0;
    for (let i = 0; i < 120; i++) {
      advance(16);
      peak = Math.max(peak, director.state().particles);
    }
    expect(peak).toBeGreaterThan(20);
    expect(peak).toBeLessThanOrEqual(QUALITY_BUDGET.low.particles);
    director.setQuality('off');
    expect(director.state().particles).toBe(0);
    expect(director.state().reduced).toBe(true);
  });

  it('pacotes: quantidade segue o tráfego da aresta, erro vira pacote vermelho, e nada disso aloca partícula', () => {
    const { stage, director, advance } = setup();
    director.emit({ kind: 'sim.tick', edgeRps: { e1: 2000, e2: 50 }, nodes: [{ id: 'app', label: 'App Server', utilization: 0.4, droppedRps: 0, refused: 0, reason: null, down: false }] });
    expect(stage.packets).toBe(true);
    advance(1600);
    const calm = stage.lastSprites;
    expect(calm).toBe((3 + 2) * 3);
    director.emit({ kind: 'sim.stopped' });
    expect(stage.packets).toBe(false);
    advance(2000);
    expect(stage.lastSprites).toBe(0);
    expect(director.state().last).toBe('sim.stopped');
  });

  it('gargalo: a simulação aquece o nó com histerese e a fumaça só sai dos mais quentes', () => {
    const { stage, director, advance } = setup({ quality: 'low' });
    const tick = (app: number, sql: number): void =>
      director.emit({
        kind: 'sim.tick',
        edgeRps: {},
        nodes: [
          { id: 'app', label: 'App Server', utilization: app, droppedRps: app > 1 ? 340 : 0, refused: app > 1 ? 0.2 : 0, reason: 'Sem réplicas para a carga.', down: false },
          { id: 'sql', label: 'SQL', utilization: sql, droppedRps: 0, refused: 0, reason: null, down: false },
        ],
      });
    tick(1.2, 0.95);
    expect(stage.marks.get('app:heat')).toMatchObject({ level: 'saturated', pct: 120 });
    expect(stage.marks.get('sql:heat')).toMatchObject({ level: 'hot', pct: 95 });
    expect(stage.marks.get('app:queue')).toMatchObject({ depth: 340 });
    expect(stage.said.some((s) => s.text.includes('App Server passou do limite (120%)') && s.text.includes('Sem réplicas para a carga.'))).toBe(true);
    advance(3000);
    expect(director.state().particles).toBeGreaterThan(0);
    expect(stage.motions.some((m) => m.name === 'tremor')).toBe(false);
    tick(0.87, 0.5);
    expect(stage.marks.get('app:heat')).toMatchObject({ level: 'hot' });
    expect(stage.marks.has('sql:heat')).toBe(false);
    expect(stage.marks.has('app:queue')).toBe(false);
  });

  it('onda do Ultimato: horda, calor no nó que cede em cada trecho, golpe da maldição no alvo, e o resultado limpa ou fere', () => {
    const { stage, director, advance } = setup();
    director.emit({
      kind: 'rogue.wave.started',
      round: 4,
      rps: 3050,
      durationMs: 6000,
      beats: [
        { at: 0, nodeId: 'app', pct: 60, strikes: [], failing: false },
        { at: 0.4, nodeId: 'app', pct: 132, strikes: ['sql'], failing: true },
        { at: 0.8, nodeId: 'sql', pct: 95, strikes: [], failing: false },
      ],
      labels: { app: 'App Server', sql: 'SQL' },
    });
    advance(1000);
    expect(stage.packets).toBe(true);
    expect(stage.marks.has('app:heat')).toBe(false);
    advance(1600);
    expect(stage.marks.get('app:heat')).toMatchObject({ level: 'saturated', pct: 132, flag: true });
    expect(stage.motions.some((m) => m.name === 'strike' && m.nodeId === 'sql')).toBe(true);
    advance(2400);
    expect(stage.marks.has('app:heat')).toBe(false);
    expect(stage.marks.get('sql:heat')).toMatchObject({ level: 'hot', flag: true });
    director.emit({ kind: 'rogue.wave.wounded', round: 4, damage: 15, causes: [{ cause: 'errors', damage: 15 }], absorbed: 0, culprit: 'app', culpritLabel: 'App Server', pct: 132 });
    expect(director.state().active).not.toContain('rogue.wave.started:4');
    expect(stage.packets).toBe(false);
    advance(1000);
    expect(stage.marks.get('app:wound')).toMatchObject({ pct: 132 });
    expect(stage.marks.has('sql:heat')).toBe(false);
    expect(stage.motions.some((m) => m.name === 'float-text' && m.text === '−15')).toBe(true);
    director.emit({ kind: 'rogue.wave.started', round: 5, rps: 4000, durationMs: 6000, beats: [], labels: {} });
    expect(stage.marks.has('app:wound')).toBe(false);
    director.emit({ kind: 'rogue.wave.cleared', round: 5, points: 620 });
    advance(2000);
    expect(stage.said.at(-1)?.text).toBe('Onda 5 limpa. +620 de espólio.');
    expect(stage.motions.some((m) => m.name === 'sweep')).toBe(true);
  });

  it('pausa (aba oculta): receitas pulam para o estado final e voltam sem tocar atrasadas', () => {
    const { stage, director, advance } = setup();
    director.emit(boon);
    advance(100);
    expect(stage.marks.has('sql:boon')).toBe(false);
    director.setPaused(true);
    expect(stage.marks.get('sql:boon')).toMatchObject({ name: 'Staff de plantão' });
    expect(director.state().active).toEqual([]);
    director.emit(curse);
    expect(stage.marks.get('app:curse')).toBeTruthy();
    const moved = stage.motions.length;
    director.setPaused(false);
    advance(2000);
    expect(stage.motions.length).toBe(moved);
  });

  it('um único laço: pede frame só enquanto há algo vivo', () => {
    const requests: ((now: number) => void)[] = [];
    let clock = 0;
    const stage = createFakeStage(nodes, edges);
    const director = createEffectsDirector({ stage, quality: 'medium', reduced: () => false, now: () => clock, random: seeded(), frame: { request: (cb) => requests.push(cb), cancel: () => undefined } });
    expect(requests).toHaveLength(0);
    director.emit({ kind: 'edge.created', edgeId: 'e1', from: 'client', to: 'app' });
    expect(requests).toHaveLength(1);
    expect(director.state().running).toBe(true);
    let guard = 0;
    while (requests.length > 0 && guard++ < 500) {
      clock += 16;
      requests.shift()!(clock);
    }
    expect(guard).toBeLessThan(500);
    expect(director.state().running).toBe(false);
    expect(director.state().active).toEqual([]);
    expect(stage.said.at(-1)?.text).toBe('CLIENT agora manda pedidos para APP.');
  });

  it('estado de teste: quality, reduced, active e last', () => {
    const { director, states } = setup({ quality: 'medium' });
    director.emit({ kind: 'node.summoned', nodeId: 'app' });
    expect(states.at(-1)).toMatchObject({ quality: 'medium', reduced: false, last: 'node.summoned:app' });
    director.emit({ kind: 'mission.goal.met', index: 3, total: 5, title: 'Lembrar o que é lido' });
    expect(director.state().last).toBe('mission.goal.met:3');
  });

  it('som: cada evento passa pelo som uma vez, com ou sem movimento', () => {
    const heard: string[] = [];
    const { director, setReduced } = setup({ sound: (e) => heard.push(e.kind) });
    director.emit(curse);
    setReduced(true);
    director.emit(boon);
    expect(heard).toEqual(['rogue.curse.applied', 'rogue.boon.applied']);
  });

  it('as falas da onda levam o tópico da onda, com ou sem movimento; maldição e relíquia não', () => {
    for (const reduced of [false, true]) {
      const { stage, director, setReduced } = setup();
      setReduced(reduced);
      director.emit({ kind: 'rogue.wave.peak', round: 2, text: 'pico +40%' });
      director.emit({ kind: 'rogue.wave.cleared', round: 2, points: 220 });
      director.emit(curse);
      director.setPaused(true);
      director.emit({ kind: 'rogue.relic.gained', relicId: 'circuit_breaker', name: 'Disjuntor' });
      expect(stage.said.map((s) => s.topic ?? null)).toEqual(['wave', 'wave', null, null]);
    }
  });

  it('relíquia: o orbe sai depois do resultado da onda, e o nome é dito quando chega, mesmo se a receita for cortada', () => {
    const { stage, director, advance } = setup();
    director.emit({ kind: 'rogue.relic.gained', relicId: 'circuit_breaker', name: 'Disjuntor' });
    advance(600);
    expect(stage.motions.some((m) => m.name === 'orb-fly')).toBe(false);
    expect(stage.said.some((s) => s.text.includes('Disjuntor'))).toBe(false);
    advance(1200);
    expect(stage.motions.some((m) => m.name === 'orb-fly')).toBe(true);
    expect(stage.said.at(-1)?.text).toBe('Relíquia ganha: Disjuntor.');

    const again = setup();
    again.director.emit({ kind: 'rogue.relic.gained', relicId: 'circuit_breaker', name: 'Disjuntor' });
    again.director.setPaused(true);
    expect(again.stage.said.at(-1)?.text).toBe('Relíquia ganha: Disjuntor.');
  });
});

describe('heat warnings do not outlive the heat', () => {
  it('a node that cools takes its "Atenção" line back', () => {
    const { stage, director, advance } = setup();
    director.emit(heat(96, 'hot'));
    advance(200);
    expect(stage.said.at(-1)?.tone).toBe('bad');
    const warning = stage.said.at(-1)!.text;
    director.emit(heat(40, 'cool'));
    advance(200);
    expect(stage.retracted).toContain(warning);
  });

  describe('dano flutuante na horda (AD-116)', () => {
    const drop = (droppedRps: number): FxEvent => ({
      kind: 'sim.tick',
      edgeRps: { e1: 2000, e2: 1000 },
      nodes: [{ id: 'sql', label: 'SQL', utilization: 1.5, droppedRps, refused: droppedRps / 1500, reason: null, down: false }],
    });
    const floats = (stage: FakeStage) => stage.motions.filter((m) => m.name === 'float-text');

    it('o nó que recusa pedidos solta o número na hora e de novo enquanto a horda roda', () => {
      const { stage, director, advance } = setup();
      director.emit(drop(500));
      advance(16);
      expect(floats(stage)).toHaveLength(1);
      expect(floats(stage)[0]).toMatchObject({ text: '−500/s', tone: 'hot', rise: true });
      advance(DAMAGE_EVERY_MS + 32);
      expect(floats(stage)).toHaveLength(2);
    });

    it('para quando o nó é consertado ou a horda para', () => {
      const { stage, director, advance } = setup();
      director.emit(drop(500));
      director.emit(drop(0));
      advance(DAMAGE_EVERY_MS * 3);
      expect(floats(stage)).toHaveLength(1);
      director.emit(drop(800));
      director.emit({ kind: 'sim.stopped' });
      advance(DAMAGE_EVERY_MS * 3);
      expect(floats(stage)).toHaveLength(2);
    });

    it('com movimento reduzido ou efeitos desligados não há número voando, só a marca no cartão', () => {
      for (const over of [{}, { quality: 'off' as const }]) {
        const { stage, director, advance, setReduced } = setup(over);
        if (!('quality' in over)) setReduced(true);
        director.emit(drop(500));
        advance(DAMAGE_EVERY_MS * 3);
        expect(floats(stage)).toHaveLength(0);
        expect(stage.marks.get('sql:queue')).toMatchObject({ kind: 'queue', depth: 500 });
      }
    });
  });
});


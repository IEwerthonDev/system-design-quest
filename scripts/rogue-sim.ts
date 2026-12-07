/**
 * Ultimato bots (roguelike design §7.2, tasks T12/T27). Plays fixed strategies on N seeds through the shared
 * reducer and writes docs/design/ROGUE-BALANCE.md.
 *
 *   npx tsx scripts/rogue-sim.ts [--seeds 200] [--out docs/design/ROGUE-BALANCE.md]
 */
import { writeFileSync } from 'node:fs';
import {
  applyRunCommand,
  boonWaveHooks,
  getRuleset,
  initialRun,
  roundCapUsd,
  roundRps,
  playWave,
  runWave,
  runWaveTimeline,
  sealableGraph,
  waveMomentAt,
  type WaveTimelineEntry,
  ROGUE_START_GRAPH,
  CURRENT_RULES_ID,
  type ArchitectureGraph,
  type ComponentNode,
  type ComponentType,
  type RunCommand,
  type RunState,
  type Ruleset,
  type WaveResult,
} from '../libs/shared/src/index';

type BotId = 'idle' | 'greedy' | 'cache-first' | 'textbook' | 'reactive';
const BOTS: readonly BotId[] = ['idle', 'greedy', 'cache-first', 'textbook', 'reactive'];

interface RunStats {
  bot: BotId;
  seed: number;
  boons: boolean;
  result: 'victory' | 'cashout' | 'broken';
  lastRound: number;
  score: number;
  cleanWaves: number;
  waves: number;
  costShare: number[];
  capBound: number;
  costDamage: number;
  picks: { curseId: string; tier: number; marginal: number; minOfHand: boolean }[];
  offered: string[];
  boonOffered: string[];
  boonPicked: string[];
  boonSkipped: number;
  integrityLeft: number;
  edits: number;
  fixedWaves: number;
}

const args = process.argv.slice(2);
const argOf = (name: string, fallback: string): string => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1]! : fallback;
};
const SEEDS = Number(argOf('--seeds', '200'));
const OUT = argOf('--out', 'docs/design/ROGUE-BALANCE.md');
/** "--proposal-cap 300,0.35": replays the bots with another Tesouro in memory only (no ruleset is published). */
const PROPOSALS = args.flatMap((a, i) => (a === '--proposal-cap' && args[i + 1] ? [args[i + 1]!.split(',').map(Number) as [number, number]] : []));
const rules = getRuleset(CURRENT_RULES_ID)!;
/* SIM_PEAKS="1.35,1.5": tries other spike heights in memory only (nothing is published) */
if (process.env.SIM_PEAKS) {
  const peaks = process.env.SIM_PEAKS.split(',').map(Number);
  let k = 0;
  (rules.wave as { profile: { from: number; to: number; mul: number; peak?: boolean }[] }).profile = rules.wave.profile.map((p) => (p.peak ? { ...p, mul: peaks[k++] ?? p.mul } : p));
}
if (process.env.SIM_CAP) {
  const [baseUsd, perRpsUsd] = process.env.SIM_CAP.split(',').map(Number);
  Object.assign(rules.cap, { baseUsd, perRpsUsd });
}

const clone = (g: ArchitectureGraph): ArchitectureGraph => JSON.parse(JSON.stringify(g)) as ArchitectureGraph;

function forecast(state: RunState, graph: ArchitectureGraph, r: Ruleset): WaveResult | null {
  const checked = sealableGraph(graph, r);
  if (!checked.ok) return null;
  return runWave(checked.graph, { seed: state.seed, round: state.round, curses: state.curses, relics: state.relics, bonusCapUsd: state.bonusCapUsd }, r, {
    hooks: boonWaveHooks(state.boons, state.round, r),
  });
}

const canUse = (state: RunState, type: ComponentType): boolean => state.unlocked.includes(type);
const has = (g: ArchitectureGraph, type: ComponentType): ComponentNode | undefined => g.nodes.find((n) => n.type === type);
const firstOf = (g: ArchitectureGraph, type: ComponentType): string | null => has(g, type)?.id ?? null;

function addNode(g: ArchitectureGraph, type: ComponentType, id: string, from: string[], to: string[]): ArchitectureGraph {
  const next = clone(g);
  if (next.nodes.some((n) => n.id === id)) return next;
  next.nodes.push({ id, type, label: id, replicas: 1, position: { x: next.nodes.length * 150, y: 200 } } as ComponentNode);
  for (const f of from) next.edges.push({ id: `e-${f}-${id}`, from: f, to: id, direction: 'forward' } as ArchitectureGraph['edges'][number]);
  for (const t of to) next.edges.push({ id: `e-${id}-${t}`, from: id, to: t, direction: 'forward' } as ArchitectureGraph['edges'][number]);
  return next;
}

function withNode(g: ArchitectureGraph, id: string, patch: (n: ComponentNode) => ComponentNode): ArchitectureGraph {
  return { ...g, nodes: g.nodes.map((n) => (n.id === id ? patch(n) : n)) };
}

function sqlPatch(kind: 'replica' | 'shard'): (n: ComponentNode) => ComponentNode {
  return (n) => {
    const c = (n.config ?? { kind: 'sql_db', shardCount: 1, replicationFactor: 1 }) as { kind: 'sql_db'; shardCount: number; replicationFactor: number };
    if (kind === 'replica') return { ...n, config: { ...c, replicationFactor: Math.min(5, (c.replicationFactor ?? 1) + 1) } } as ComponentNode;
    return { ...n, config: { ...c, shardCount: (c.shardCount ?? 1) + 1 } } as ComponentNode;
  };
}

const textbookSteps: readonly ((s: RunState, g: ArchitectureGraph) => ArchitectureGraph | null)[] = [
  (s, g) => {
    const app = firstOf(g, 'app_server');
    return canUse(s, 'cache_redis') && app && !has(g, 'cache_redis') ? addNode(g, 'cache_redis', 'cache', [app], []) : null;
  },
  (s, g) => {
    const sql = firstOf(g, 'sql_db');
    const c = sql ? (g.nodes.find((n) => n.id === sql)!.config as { replicationFactor?: number } | undefined) : undefined;
    return sql && (c?.replicationFactor ?? 1) < 3 ? withNode(g, sql, sqlPatch('replica')) : null;
  },
  (s, g) => {
    const app = firstOf(g, 'app_server');
    const sql = firstOf(g, 'sql_db');
    return canUse(s, 'message_queue') && app && sql && !has(g, 'message_queue') ? addNode(g, 'message_queue', 'queue', [app], [sql]) : null;
  },
  (s, g) => {
    const lb = firstOf(g, 'load_balancer');
    const client = g.nodes.find((n) => n.type === 'client_web' || n.type === 'client_mobile')?.id;
    return canUse(s, 'cdn') && lb && client && !has(g, 'cdn') ? addNode(g, 'cdn', 'cdn', [client], [lb]) : null;
  },
  (s, g) => {
    const sql = firstOf(g, 'sql_db');
    return sql ? withNode(g, sql, sqlPatch('shard')) : null;
  },
];

/** Adds one unit where the wave hurts most while the drawing fits the Tesouro; true when the cap stopped it. */
function greedyFill(state: RunState, start: ArchitectureGraph, maxSteps = 14, done: (w: WaveResult) => boolean = (w) => w.outcome === 'clean'): { graph: ArchitectureGraph; capBound: boolean } {
  let g = start;
  let w = forecast(state, g, rules);
  if (!w) return { graph: g, capBound: false };
  for (let i = 0; i < maxSteps && !done(w); i++) {
    const peak = w.peakNodeId ? g.nodes.find((n) => n.id === w!.peakNodeId) : undefined;
    if (!peak || peak.type.startsWith('client')) break;
    const next = peak.type === 'sql_db' ? withNode(g, peak.id, sqlPatch(((peak.config as { replicationFactor?: number } | undefined)?.replicationFactor ?? 1) < 3 ? 'replica' : 'shard')) : withNode(g, peak.id, (n) => ({ ...n, replicas: (n.replicas ?? 1) + 1 }));
    const nw = forecast(state, next, rules);
    if (!nw) break;
    if (nw.costUsd > nw.capUsd) return { graph: g, capBound: true };
    g = next;
    w = nw;
  }
  return { graph: g, capBound: false };
}

/** Keeps a textbook step only if it fits the Tesouro and does not make the forecast worse. */
function tryStep(state: RunState, g: ArchitectureGraph, next: ArchitectureGraph | null): ArchitectureGraph {
  if (!next) return g;
  const before = forecast(state, g, rules);
  const after = forecast(state, next, rules);
  if (!before || !after || after.costUsd > after.capUsd) return g;
  return after.damage.total <= before.damage.total ? next : g;
}

function buildFor(bot: BotId, state: RunState): { graph: ArchitectureGraph; capBound: boolean } {
  const base = clone(state.lastGraph ?? ROGUE_START_GRAPH);
  if (bot === 'idle') return { graph: base, capBound: false };
  let g = base;
  if (bot === 'cache-first') {
    const app = firstOf(g, 'app_server');
    if (app && canUse(state, 'cache_redis') && !has(g, 'cache_redis')) g = tryStep(state, g, addNode(g, 'cache_redis', 'cache', [app], []));
  }
  if (bot === 'textbook') for (const step of textbookSteps) g = tryStep(state, g, step(state, g));
  return greedyFill(state, g);
}

/** Seconds between a stretch starting to fail and the reactive bot's fix landing (a player who watches the board). */
const REACT_S = 2;

function failing(seg: WaveResult['segments'][number], slo: WaveResult['slo']): boolean {
  return seg.availability < slo.availability || seg.p99 > slo.p99Ms;
}

/** One more unit on the node that is failing at second t of the wave, until that moment holds (at most 8 steps). */
function boostAt(state: RunState, base: ArchitectureGraph, t: number): ArchitectureGraph | null {
  const ws = { seed: state.seed, round: state.round, curses: state.curses, relics: state.relics, bonusCapUsd: state.bonusCapUsd };
  const hooks = boonWaveHooks(state.boons, state.round, rules);
  let g = base;
  for (let i = 0; i < 8; i++) {
    const m = waveMomentAt([{ at: 0, graph: g }], ws, rules, t, { hooks });
    const slo = rules.slo;
    if (m.hottestPct < 100 && m.evaluation.availability >= slo.availability && m.evaluation.p99LatencyMs <= slo.p99Ms) return i === 0 ? null : g;
    const hot = m.hottestId ? g.nodes.find((n) => n.id === m.hottestId) : undefined;
    if (!hot || hot.type.startsWith('client')) return i === 0 ? null : g;
    g = hot.type === 'sql_db' ? withNode(g, hot.id, sqlPatch(((hot.config as { replicationFactor?: number } | undefined)?.replicationFactor ?? 1) < 3 ? 'replica' : 'shard')) : withNode(g, hot.id, (n) => ({ ...n, replicas: (n.replicas ?? 1) + 1 }));
  }
  return g;
}

/**
 * The reactive bot (AD-110): plays the wave live. When a stretch starts failing it reinforces the node that gives way,
 * REACT_S seconds later, and takes the reinforcement off when the stretch is over; cost is billed per second, so
 * reinforcing only for the spike fits a ceiling that a whole-wave reinforcement does not.
 */
function reactiveFixes(state: RunState, base: ArchitectureGraph): WaveTimelineEntry[] {
  const ws = { seed: state.seed, round: state.round, curses: state.curses, relics: state.relics, bonusCapUsd: state.bonusCapUsd };
  const hooks = boonWaveHooks(state.boons, state.round, rules);
  const plain = runWave(base, ws, rules, { hooks });
  const ranges: [number, number][] = [];
  for (const seg of plain.segments) {
    if (!failing(seg, plain.slo)) continue;
    const last = ranges[ranges.length - 1];
    if (last && last[1] === seg.t0) last[1] = seg.t1;
    else ranges.push([seg.t0, seg.t1]);
  }
  let edits: WaveTimelineEntry[] = [];
  for (const [a, b] of ranges) {
    const at = Math.min(rules.wave.seconds - 1, a + REACT_S);
    if (at >= b || edits.length + 2 > rules.live.maxEditsPerWave) continue;
    let boosted: ArchitectureGraph = base;
    for (const seg of plain.segments) if (seg.t0 >= a && seg.t0 < b) boosted = boostAt(state, boosted, Math.max(at, seg.t0)) ?? boosted;
    if (boosted === base) continue;
    const next = [...edits, { at, graph: boosted }, ...(b < rules.wave.seconds ? [{ at: b, graph: base }] : [])];
    const before = runWaveTimeline([{ at: 0, graph: base }, ...edits], ws, rules, { hooks });
    const w = runWaveTimeline([{ at: 0, graph: base }, ...next], ws, rules, { hooks });
    if (w.costUsd > w.capUsd || w.damage.total >= before.damage.total) continue;
    edits = next;
  }
  return edits;
}

/** Damage of the next wave if the bot takes card i and then plays that wave its own way (rebuild, and fixes for the reactive one). */
function plannedDamage(bot: BotId, state: RunState, i: number): number | null {
  const chose = applyRunCommand(state, { kind: 'choose', index: i, offered: state.offer!.cards.map((c) => c.curseId) });
  if (!chose.ok || chose.state.status !== 'building') return null;
  const next = chose.state;
  const { graph } = buildFor(bot, next);
  const edits = bot === 'reactive' ? reactiveFixes(next, graph) : [];
  const checked = sealableGraph(graph, rules);
  if (!checked.ok) return null;
  const w = runWaveTimeline([{ at: 0, graph: checked.graph }, ...edits], { seed: next.seed, round: next.round, curses: next.curses, relics: next.relics, bonusCapUsd: next.bonusCapUsd }, rules, { hooks: boonWaveHooks(next.boons, next.round, rules) });
  return w.outcome === 'clean' ? 0 : w.damage.total;
}

function seal(state: RunState, graph: ArchitectureGraph, edits: WaveTimelineEntry[] = []): ReturnType<typeof applyRunCommand> {
  const step = playWave(state, graph, edits);
  if (step.ok || !state.lastGraph) return step;
  return playWave(state, state.lastGraph);
}

function play(bot: BotId, seed: number, useBoons: boolean): RunStats {
  let state = initialRun(seed, rules, 'free');
  const st: RunStats = { bot, seed, boons: useBoons, result: 'broken', lastRound: 0, score: 0, cleanWaves: 0, waves: 0, costShare: [], capBound: 0, costDamage: 0, picks: [], offered: [], boonOffered: [], boonPicked: [], boonSkipped: 0, integrityLeft: 0, edits: 0, fixedWaves: 0 };
  for (let guard = 0; guard < rules.limits.maxCommands && state.status !== 'ended'; guard++) {
    let cmd: RunCommand;
    if (state.status === 'building') {
      const { graph, capBound } = buildFor(bot, state);
      const edits = bot === 'reactive' ? reactiveFixes(state, graph) : [];
      st.edits += edits.length;
      if (edits.length > 0) st.fixedWaves++;
      const step = seal(state, graph, edits);
      if (!step.ok) throw new Error(`${bot} seed ${seed}: ${step.code} ${step.detail ?? ''}`);
      const rec = step.state.rounds[step.state.rounds.length - 1]!;
      if (process.env.SIM_DEBUG && seed === 7919) console.error(bot, 'r', rec.round, 'edits', edits.length, 'dmg', rec.damage, 'cost', rec.wave.costUsd, 'cap', rec.wave.capUsd, 'budget', rec.wave.budgetUsedPct, 'p99s', rec.wave.p99BreachS, 'int', step.state.integrity.value);
      st.waves++;
      if (rec.wave.outcome === 'clean') st.cleanWaves++;
      st.costShare.push(rec.wave.costUsd / rec.wave.capUsd);
      if (capBound) st.capBound++;
      st.costDamage += rec.wave.damage.cost;
      state = step.state;
      continue;
    }
    if (state.status === 'crossroads') {
      const cards = state.offer!.cards;
      st.offered.push(...cards.map((c) => c.curseId));
      const planned = cards.map((c, i) => (bot === 'idle' ? c.preview.damage : plannedDamage(bot, state, i) ?? c.preview.damage));
      const minDamage = Math.min(...planned);
      if (bot !== 'idle' && minDamage >= state.integrity.value) {
        cmd = { kind: 'cashout' };
      } else {
        let best = 0;
        cards.forEach((c, i) => {
          const b = cards[best]!;
          if (planned[i]! < planned[best]! || (planned[i] === planned[best] && c.danger > b.danger)) best = i;
        });
        const card = cards[best]!;
        st.picks.push({ curseId: card.curseId, tier: card.tier, marginal: card.preview.marginalDamage, minOfHand: planned[best] === minDamage });
        cmd = { kind: 'choose', index: best, offered: cards.map((c) => c.curseId) };
      }
    } else {
      const cards = state.boonOffer!.cards;
      st.boonOffered.push(...cards.map((c) => c.boonId));
      let best: number | null = null;
      if (useBoons) cards.forEach((c, i) => {
        if (c.saved > 0 && (best === null || c.saved > cards[best]!.saved)) best = i;
      });
      if (best === null) st.boonSkipped++;
      else st.boonPicked.push(cards[best]!.boonId);
      cmd = { kind: 'bless', index: best, offered: cards.map((c) => c.boonId) };
    }
    const step = applyRunCommand(state, cmd);
    if (!step.ok) throw new Error(`${bot} seed ${seed}: ${step.code}`);
    state = step.state;
  }
  st.result = state.result ?? 'broken';
  st.lastRound = state.rounds.length;
  st.score = state.finalScore ?? 0;
  st.integrityLeft = state.integrity.value;
  return st;
}

/* ── report ─────────────────────────────────────────── */

const pct = (n: number, d: number): string => (d === 0 ? '—' : `${Math.round((n / d) * 100)}%`);
const avg = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const fmt = (n: number, digits = 1): string => n.toFixed(digits).replace('.', ',');
const median = (xs: number[]): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};

const t0 = performance.now();
const all: RunStats[] = [];
const timing: Record<string, number> = {};
for (const bot of BOTS) {
  const b0 = performance.now();
  for (let i = 1; i <= SEEDS; i++) all.push(play(bot, i * 7919, true));
  timing[bot] = (performance.now() - b0) / 1000;
}
const noBoons: RunStats[] = [];
for (const bot of BOTS) for (let i = 1; i <= SEEDS; i++) noBoons.push(play(bot, i * 7919, false));
const elapsed = (performance.now() - t0) / 1000;

const lines: string[] = [];
const out = (s = ''): void => void lines.push(s);
out('# Balanceamento do Ultimato — relatório dos bots');
out();
out(`> Gerado por \`npx tsx scripts/rogue-sim.ts --seeds ${SEEDS}\` (ruleset \`${rules.id}\`). Não edite à mão: rode o script de novo.`);
out();
out(`Perfil da onda (${rules.wave.seconds} s de jogo): ${rules.wave.profile.map((p) => `${p.from}–${p.to} s ×${String(p.mul).replace('.', ',')}${p.peak ? ' (pico)' : ''}`).join(', ')}.`);
out(`Ruleset \`${rules.id}\`: carga \`${rules.load.baseRps} × ${String(rules.load.growth).replace('.', ',')}^(r−1)\`, Tesouro (teto) \`${rules.cap.baseUsd} + ${String(rules.cap.perRpsUsd).replace('.', ',')} × rps\` + bônus, SLO ${String(rules.slo.availability).replace('.', ',')} % / p99 ${rules.slo.p99Ms} ms, Integridade ${rules.integrity.max}.`);
out(`${SEEDS} sementes por bot (sementes \`7919 × i\`), ${BOTS.length} bots, mais a mesma rodada sem Bênçãos: ${fmt(elapsed)} s no total (${BOTS.map((b) => `${b} ${fmt(timing[b]!)} s`).join(', ')}).`);
out();
out('## Bots');
out();
out('- `idle`: sela o desenho inicial (Cliente → LB → App ×3 de 2 vCPU → SQL com réplica) todas as rodadas.');
out('- `greedy`: soma uma unidade no nó mais quente (réplica; no SQL, réplica de leitura até 3 e depois shard) enquanto a previsão da onda está Ferida e o custo cabe no Tesouro.');
out('- `cache-first`: põe Cache assim que a runa existe e depois faz o `greedy`.');
out('- `textbook`: (o LB já vem no desenho inicial) tenta Cache → réplicas do SQL → fila → CDN → shards, guarda cada passo que cabe no Tesouro e não piora a previsão, depois `greedy`.');
out(`- \`reactive\` (onda ao vivo, AD-110): monta como o \`greedy\` e, durante a onda, quando um trecho começa a falhar, reforça o nó que cede ${REACT_S} s depois e tira o reforço quando o trecho acaba. Só guarda o conserto que baixa o dano e cabe no teto (o custo é a média segundo a segundo).`);
out('- Os outros bots não mexem no desenho com a onda rolando: selam e esperam o fim.');
out('- Todos: na Encruzilhada escolhem o "mal menor" pelo dano que teriam jogando a próxima onda do próprio jeito (remontando, e com os consertos no meio no caso do `reactive`); empate → maior perigo; sacam quando até o mal menor quebraria a corrida (o `idle` nunca saca e olha só a prévia da carta). Bênção: a de maior dano evitado, ou pulam se nenhuma evita dano (T27).');
out();
out('## Resultado por bot');
out();
out('| Bot | Vitória | Saque | Quebra | Rodada da quebra (mediana) | Rodada do saque (mediana) | Ondas Limpas | Pontuação média |');
out('| --- | --- | --- | --- | --- | --- | --- | --- |');
for (const bot of BOTS) {
  const rs = all.filter((r) => r.bot === bot);
  const broken = rs.filter((r) => r.result === 'broken');
  const cash = rs.filter((r) => r.result === 'cashout');
  out(`| \`${bot}\` | ${pct(rs.filter((r) => r.result === 'victory').length, rs.length)} | ${pct(cash.length, rs.length)} | ${pct(broken.length, rs.length)} | ${broken.length ? median(broken.map((r) => r.lastRound)) : '—'} | ${cash.length ? median(cash.map((r) => r.lastRound)) : '—'} | ${pct(rs.reduce((a, r) => a + r.cleanWaves, 0), rs.reduce((a, r) => a + r.waves, 0))} | ${Math.round(avg(rs.map((r) => r.score)))} |`);
}
out();
out('### Rodada em que a corrida termina (todas as causas)');
out();
out(`| Bot | ${Array.from({ length: rules.rounds }, (_, i) => `R${i + 1}`).join(' | ')} |`);
out(`| --- | ${Array.from({ length: rules.rounds }, () => '---').join(' | ')} |`);
for (const bot of BOTS) {
  const rs = all.filter((r) => r.bot === bot);
  out(`| \`${bot}\` | ${Array.from({ length: rules.rounds }, (_, i) => rs.filter((r) => r.lastRound === i + 1).length).join(' | ')} |`);
}
out();
out('## Tesouro (teto de custo)');
out();
out('| Rodada | RPS | Teto sem bônus |');
out('| --- | --- | --- |');
for (let r = 1; r <= rules.rounds; r++) out(`| ${r} | ${roundRps(r, rules)} | $${Math.round(roundCapUsd(r, 0, rules))} |`);
out();
out('| Bot | Custo/teto médio | Ondas em que o teto parou o bot | Dano de custo (total) |');
out('| --- | --- | --- | --- |');
for (const bot of BOTS) {
  const rs = all.filter((r) => r.bot === bot);
  const shares = rs.flatMap((r) => r.costShare);
  out(`| \`${bot}\` | ${fmt(avg(shares) * 100, 0)} % | ${pct(rs.reduce((a, r) => a + r.capBound, 0), rs.reduce((a, r) => a + r.waves, 0))} | ${rs.reduce((a, r) => a + r.costDamage, 0)} |`);
}
out();
out('## Maldições: pick rate e dano previsto ao escolher');
out();
out('Pick rate = escolhida ÷ oferecida (todas as mãos de todos os bots). Dano = dano marginal da maldição na previsão da onda seguinte, no momento da escolha.');
out();
out('| Maldição | Oferecida | Escolhida | Pick rate | Dano médio | Dano máx. no grau I (`textbook`) |');
out('| --- | --- | --- | --- | --- | --- |');
const curseIds = [...new Set(all.flatMap((r) => r.offered))].sort();
for (const id of curseIds) {
  const offered = all.reduce((a, r) => a + r.offered.filter((x) => x === id).length, 0);
  const picks = all.flatMap((r) => r.picks.filter((p) => p.curseId === id));
  const tb1 = all.filter((r) => r.bot === 'textbook').flatMap((r) => r.picks.filter((p) => p.curseId === id && p.tier === 1));
  out(`| \`${id}\` | ${offered} | ${picks.length} | ${pct(picks.length, offered)} | ${picks.length ? fmt(avg(picks.map((p) => p.marginal))) : '—'} | ${tb1.length ? Math.max(...tb1.map((p) => p.marginal)) : '—'} |`);
}
out();
out('## Bênçãos (T27)');
out();
out('| Bênção | Oferecida | Escolhida | Pick rate |');
out('| --- | --- | --- | --- |');
const boonIds = [...new Set(all.flatMap((r) => r.boonOffered))].sort();
for (const id of boonIds) {
  const offered = all.reduce((a, r) => a + r.boonOffered.filter((x) => x === id).length, 0);
  const picked = all.reduce((a, r) => a + r.boonPicked.filter((x) => x === id).length, 0);
  out(`| \`${id}\` | ${offered} | ${picked} | ${pct(picked, offered)} |`);
}
out();
out('| Bot | Rodada final média com Bênçãos | Sem Bênçãos (sempre pula) | Pulos com Bênçãos |');
out('| --- | --- | --- | --- |');
for (const bot of BOTS) {
  const a = all.filter((r) => r.bot === bot);
  const b = noBoons.filter((r) => r.bot === bot);
  out(`| \`${bot}\` | ${fmt(avg(a.map((r) => r.lastRound)), 2)} | ${fmt(avg(b.map((r) => r.lastRound)), 2)} | ${a.reduce((x, r) => x + r.boonSkipped, 0)} |`);
}
out();
out('## Metas do design §7.2');
out();
const of = (bot: BotId): RunStats[] => all.filter((r) => r.bot === bot);
const idleOk = of('idle').every((r) => r.result !== 'victory' && r.lastRound <= 5 && r.result === 'broken');
const idleByFive = of('idle').filter((r) => r.lastRound <= 5).length;
const greedyPast6 = of('greedy').filter((r) => r.lastRound > 6 || r.result === 'victory').length;
const greedyWins = of('greedy').filter((r) => r.result === 'victory').length;
const reactiveWins = of('reactive').filter((r) => r.result === 'victory').length;
const tbWins = of('textbook').filter((r) => r.result === 'victory');
const tbLesser = of('textbook').every((r) => r.picks.every((p) => p.minOfHand));
const tbTier1 = of('textbook').flatMap((r) => r.picks.filter((p) => p.tier === 1));
const tbTier1Max = tbTier1.length ? Math.max(...tbTier1.map((p) => p.marginal)) : 0;
const verdict = (ok: boolean): string => (ok ? 'cumpre' : '**não cumpre**');
out(`| Meta | Medido | Situação |`);
out('| --- | --- | --- |');
out(`| \`idle\` quebra até a rodada 5 em todas as sementes | ${idleByFive}/${SEEDS} terminam até a R5 (${pct(of('idle').filter((r) => r.result === 'broken').length, SEEDS)} quebradas) | ${verdict(idleOk)} |`);
out(`| \`greedy\` (sem conserto no meio) vence 20–25 % | ${pct(greedyWins, SEEDS)} vencem; ${pct(greedyPast6, SEEDS)} passam da R6 | ${verdict(greedyWins >= SEEDS * 0.18 && greedyWins <= SEEDS * 0.27)} |`);
out(`| \`reactive\` (conserta no meio) vence mais que o \`greedy\` | ${pct(reactiveWins, SEEDS)} contra ${pct(greedyWins, SEEDS)} | ${verdict(reactiveWins > greedyWins)} |`);
out(`| \`textbook\` vence numa fração pequena, só com males menores | ${pct(tbWins.length, SEEDS)} vencem; sempre o mal menor: ${tbLesser ? 'sim' : 'não'} | ${verdict(tbWins.length > 0 && tbWins.length < SEEDS * 0.35 && tbLesser)} |`);
out(`| Nenhuma maldição isolada > 40 de dano no \`textbook\` grau I | máximo ${tbTier1Max} | ${verdict(tbTier1Max <= 40)} |`);
out();
{
  const g = of('greedy');
  const capStops = g.reduce((a, r) => a + r.capBound, 0) / Math.max(1, g.reduce((a, r) => a + r.waves, 0));
  out('## Leitura');
  out();
  const r = of('reactive');
  const fixed = r.reduce((a, x) => a + x.fixedWaves, 0) / Math.max(1, r.reduce((a, x) => a + x.waves, 0));
  out(`- Com o Tesouro do \`${rules.id}\` o teto para o \`greedy\` em ${fmt(capStops * 100, 0)} % das ondas e ele vence ${pct(greedyWins, SEEDS)} das corridas só somando réplicas antes da onda. O \`reactive\` monta igual e conserta no meio em ${fmt(fixed * 100, 0)} % das ondas (média de ${fmt(r.reduce((a, x) => a + x.edits, 0) / Math.max(1, r.reduce((a, x) => a + x.fixedWaves, 0)))} mudanças por onda consertada): vence ${pct(reactiveWins, SEEDS)}. A diferença vem dos picos (×1,4 e ×1,6) e dos golpes: quem reforça só durante o pico paga a média, quem reforça antes paga o pico a onda inteira e bate no teto.`);
  out('- Antes da onda ao vivo (ruleset `v2`, sem perfil de carga) o `greedy` vencia 24 %. Com os picos e sem consertar no meio ele caiu para 7 % com picos de ×1,2/×1,3 e a escolha pela prévia da carta; a escolha passou a olhar a onda jogada do jeito do bot e os picos subiram para ×1,4/×1,6 até o `greedy` voltar para a faixa de 20–25 %. `SIM_PEAKS=1.35,1.5` e `SIM_CAP=300,0.3` testam outros números só em memória.');
  out('- Os bônus de Tesouro ficaram como estavam: a recompensa "Tesouro: +$X" é fixa por perigo e rodada e os Créditos de nuvem multiplicam o teto (×1,12), e nenhuma linha deste relatório aponta excesso (dano de custo 0, `greedy` perto do alvo). Se o Tesouro ganho começar a anular o teto, o ajuste previsto é ×0,7 na recompensa.');
  out('- Bênçãos sem efeito na previsão da onda (as de Integridade, runa, Encruzilhada e carga de Rollback) aparecem com 0 % porque o bot só escolhe pelo dano evitado previsto; isso é limite do bot, não prova de Bênção fraca.');
  out('- O `cache-first` quase não difere do `greedy` porque a runa de Cache depende da recompensa da carta, e os bots escolhem pelo mal menor, não pela recompensa.');
  out();
}
if (PROPOSALS.length > 0) {
  const published = { ...rules.cap };
  out('## Tesouro alternativo (só simulação, nada publicado)');
  out();
  out('Mesmos bots e sementes com outro teto, trocado em memória. Serve para decidir um ruleset novo; o `' + rules.id + '` não muda.');
  out();
  out('| Teto | Bot | Vitória | Saque | Quebra | Passa da R6 | Custo/teto médio | Teto parou o bot |');
  out('| --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const [baseUsd, perRpsUsd] of PROPOSALS) {
    (rules.cap as { baseUsd: number; perRpsUsd: number }).baseUsd = baseUsd;
    (rules.cap as { baseUsd: number; perRpsUsd: number }).perRpsUsd = perRpsUsd;
    for (const bot of BOTS) {
      const rs = Array.from({ length: SEEDS }, (_, i) => play(bot, (i + 1) * 7919, true));
      out(`| ${baseUsd} + ${fmt(perRpsUsd, 2)} × rps | \`${bot}\` | ${pct(rs.filter((r) => r.result === 'victory').length, SEEDS)} | ${pct(rs.filter((r) => r.result === 'cashout').length, SEEDS)} | ${pct(rs.filter((r) => r.result === 'broken').length, SEEDS)} | ${pct(rs.filter((r) => r.lastRound > 6).length, SEEDS)} | ${fmt(avg(rs.flatMap((r) => r.costShare)) * 100, 0)} % | ${pct(rs.reduce((a, r) => a + r.capBound, 0), rs.reduce((a, r) => a + r.waves, 0))} |`);
    }
  }
  Object.assign(rules.cap, published);
  out();
}
out('Decisão do usuário (sessão 11): teto 300 + 0,35×rps. Sessão 13 (AD-110): onda ao vivo com perfil de carga, ruleset `v3`.');
writeFileSync(OUT, `${lines.join('\n')}\n`);
console.log(lines.join('\n'));

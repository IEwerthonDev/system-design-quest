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
  runWave,
  sealableGraph,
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

type BotId = 'idle' | 'greedy' | 'cache-first' | 'textbook';
const BOTS: readonly BotId[] = ['idle', 'greedy', 'cache-first', 'textbook'];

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
function greedyFill(state: RunState, start: ArchitectureGraph, maxSteps = 14): { graph: ArchitectureGraph; capBound: boolean } {
  let g = start;
  let w = forecast(state, g, rules);
  if (!w) return { graph: g, capBound: false };
  for (let i = 0; i < maxSteps && w.outcome === 'wounded'; i++) {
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

function seal(state: RunState, graph: ArchitectureGraph): ReturnType<typeof applyRunCommand> {
  const step = applyRunCommand(state, { kind: 'seal', graph });
  if (step.ok || !state.lastGraph) return step;
  return applyRunCommand(state, { kind: 'seal', graph: state.lastGraph });
}

function play(bot: BotId, seed: number, useBoons: boolean): RunStats {
  let state = initialRun(seed, rules, 'free');
  const st: RunStats = { bot, seed, boons: useBoons, result: 'broken', lastRound: 0, score: 0, cleanWaves: 0, waves: 0, costShare: [], capBound: 0, costDamage: 0, picks: [], offered: [], boonOffered: [], boonPicked: [], boonSkipped: 0, integrityLeft: 0 };
  for (let guard = 0; guard < rules.limits.maxCommands && state.status !== 'ended'; guard++) {
    let cmd: RunCommand;
    if (state.status === 'building') {
      const { graph, capBound } = buildFor(bot, state);
      const step = seal(state, graph);
      if (!step.ok) throw new Error(`${bot} seed ${seed}: ${step.code} ${step.detail ?? ''}`);
      const rec = step.state.rounds[step.state.rounds.length - 1]!;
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
      const minDamage = Math.min(...cards.map((c) => c.preview.damage));
      if (bot !== 'idle' && minDamage >= state.integrity.value) {
        cmd = { kind: 'cashout' };
      } else {
        let best = 0;
        cards.forEach((c, i) => {
          const b = cards[best]!;
          if (c.preview.damage < b.preview.damage || (c.preview.damage === b.preview.damage && c.danger > b.danger)) best = i;
        });
        const card = cards[best]!;
        st.picks.push({ curseId: card.curseId, tier: card.tier, marginal: card.preview.marginalDamage, minOfHand: card.preview.damage === minDamage });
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
out(`Ruleset \`${rules.id}\`: carga \`${rules.load.baseRps} × ${String(rules.load.growth).replace('.', ',')}^(r−1)\`, Tesouro (teto) \`${rules.cap.baseUsd} + ${String(rules.cap.perRpsUsd).replace('.', ',')} × rps\` + bônus, SLO ${String(rules.slo.availability).replace('.', ',')} % / p99 ${rules.slo.p99Ms} ms, Integridade ${rules.integrity.max}.`);
out(`${SEEDS} sementes por bot (sementes \`7919 × i\`), ${BOTS.length} bots, mais a mesma rodada sem Bênçãos: ${fmt(elapsed)} s no total (${BOTS.map((b) => `${b} ${fmt(timing[b]!)} s`).join(', ')}).`);
out();
out('## Bots');
out();
out('- `idle`: sela o desenho inicial (Cliente → LB → App ×3 de 2 vCPU → SQL com réplica) todas as rodadas.');
out('- `greedy`: soma uma unidade no nó mais quente (réplica; no SQL, réplica de leitura até 3 e depois shard) enquanto a previsão da onda está Ferida e o custo cabe no Tesouro.');
out('- `cache-first`: põe Cache assim que a runa existe e depois faz o `greedy`.');
out('- `textbook`: (o LB já vem no desenho inicial) tenta Cache → réplicas do SQL → fila → CDN → shards, guarda cada passo que cabe no Tesouro e não piora a previsão, depois `greedy`.');
out('- Todos: na Encruzilhada escolhem o "mal menor" (menor dano previsto na próxima onda; empate → maior perigo); sacam quando até o mal menor quebraria a corrida (o `idle` nunca saca). Bênção: a de maior dano evitado, ou pulam se nenhuma evita dano (T27).');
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
const tbWins = of('textbook').filter((r) => r.result === 'victory');
const tbLesser = of('textbook').every((r) => r.picks.every((p) => p.minOfHand));
const tbTier1 = of('textbook').flatMap((r) => r.picks.filter((p) => p.tier === 1));
const tbTier1Max = tbTier1.length ? Math.max(...tbTier1.map((p) => p.marginal)) : 0;
const verdict = (ok: boolean): string => (ok ? 'cumpre' : '**não cumpre**');
out(`| Meta | Medido | Situação |`);
out('| --- | --- | --- |');
out(`| \`idle\` quebra até a rodada 5 em todas as sementes | ${idleByFive}/${SEEDS} terminam até a R5 (${pct(of('idle').filter((r) => r.result === 'broken').length, SEEDS)} quebradas) | ${verdict(idleOk)} |`);
out(`| \`greedy\` passa da rodada 6 na maioria, raramente vence | ${pct(greedyPast6, SEEDS)} passam da R6; ${pct(greedyWins, SEEDS)} vencem | ${verdict(greedyPast6 > SEEDS / 2 && greedyWins < SEEDS * 0.2)} |`);
out(`| \`textbook\` vence numa fração pequena, só com males menores | ${pct(tbWins.length, SEEDS)} vencem; sempre o mal menor: ${tbLesser ? 'sim' : 'não'} | ${verdict(tbWins.length > 0 && tbWins.length < SEEDS * 0.35 && tbLesser)} |`);
out(`| Nenhuma maldição isolada > 40 de dano no \`textbook\` grau I | máximo ${tbTier1Max} | ${verdict(tbTier1Max <= 40)} |`);
out();
{
  const g = of('greedy');
  const capStops = g.reduce((a, r) => a + r.capBound, 0) / Math.max(1, g.reduce((a, r) => a + r.waves, 0));
  out('## Leitura');
  out();
  out(`- Com o Tesouro do \`${rules.id}\` o teto para o \`greedy\` em ${fmt(capStops * 100, 0)} % das ondas e ele vence ${pct(greedyWins, SEEDS)} das corridas só somando réplicas onde a previsão da aba Ultimato aponta. O \`idle\` sempre quebra, então a corrida não é trivial; os bots têm previsão perfeita e tentam até 14 vezes por rodada, então a taxa de vitória de quem joga de verdade deve ser menor.`);
  out('- O teto era `400 + 0,5 × rps` (o `greedy` vencia 65 %, o `textbook` 56 %). Como o Ultimato nunca foi jogado no ar (UI atrás de `VITE_ULTIMATUM_ENABLED`), não há corrida gravada para preservar e o `v2` foi alterado no lugar, sem `v3`. Rode com `--proposal-cap 400,0.5` para comparar com o teto antigo.');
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
out('Decisão do usuário (sessão 11): teto 300 + 0,35×rps.');
writeFileSync(OUT, `${lines.join('\n')}\n`);
console.log(lines.join('\n'));

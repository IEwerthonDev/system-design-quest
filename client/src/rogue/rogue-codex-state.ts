import {
  assess,
  BOONS,
  boonStateOf,
  buildPrereqContext,
  CURSES,
  describePrereq,
  getRelic,
  matches,
  offerStateOf,
  RELICS,
  runPredState,
  sealableGraph,
  type ActiveBoon,
  type ArchitectureGraph,
  type BoonId,
  type CurseId,
  type Pred,
  type PrereqContext,
  type RelicId,
  type RunState,
  type Ruleset,
} from '@sdq/shared';

export type CodexState = 'can' | 'locked' | 'active';

/** Why an entry is locked: a generated requirement text (RG-07.3) or one of the run rules. */
export type CodexWhy =
  | { kind: 'prereq'; text: string }
  | { kind: 'round'; round: number }
  | { kind: 'maxTier' }
  | { kind: 'immune'; relicId: RelicId };

export interface CurseStatus {
  state: CodexState;
  tier: number | null;
  why: CodexWhy | null;
}

export interface BoonStatus {
  state: CodexState;
  boon: ActiveBoon | null;
  why: CodexWhy | null;
}

export interface RelicStatus {
  state: 'can' | 'active';
  charges: number | null;
}

export interface CodexStatus {
  curses: Map<CurseId, CurseStatus>;
  boons: Map<BoonId, BoonStatus>;
  relics: Map<RelicId, RelicStatus>;
}

/** First failing part of a requirement, so the text names what is missing and not what is already there. */
function missing(pred: Pred, ctx: PrereqContext): Pred {
  if ('all' in pred) {
    const failing = pred.all.filter((p) => !matches(p, ctx));
    return failing.length === 1 ? missing(failing[0]!, ctx) : failing.length > 1 ? { all: failing } : pred;
  }
  return pred;
}

/**
 * State of every curse, relic and Bênção on the drawing as it is now (RG-07.2, design §13.12): the same
 * predicates the generators use, read with the run's round, Grimório, curses, relics and Integridade.
 */
export function codexStatus(graph: ArchitectureGraph, run: RunState, rules: Ruleset, locale: 'pt' | 'en'): CodexStatus {
  const checked = sealableGraph(graph, rules);
  const g = checked.ok ? checked.graph : graph;
  let ctx: PrereqContext;
  let runCtx: PrereqContext;
  try {
    if (g.nodes.length === 0) throw new Error('empty');
    const a = assess(g, offerStateOf(run), rules);
    ctx = a.ctx;
    const pred = runPredState(boonStateOf(run), a, rules);
    runCtx = buildPrereqContext(a.g0, { round: run.round, purseUse: ctx.purseUse, unlocked: run.unlocked, readRatio: rules.load.readRatio, run: pred });
  } catch {
    ctx = buildPrereqContext(g, { round: run.round, unlocked: run.unlocked, readRatio: rules.load.readRatio });
    runCtx = buildPrereqContext(g, {
      round: run.round,
      unlocked: run.unlocked,
      readRatio: rules.load.readRatio,
      run: { curses: run.curses, relics: run.relics.map((r) => r.relicId), integrity: run.integrity, lockedForFinding: [], nextOfferMaxDanger: 0 },
    });
  }
  const text = (pred: Pred, c: PrereqContext): CodexWhy => ({ kind: 'prereq', text: describePrereq(missing(pred, c), locale) });

  const curses = new Map<CurseId, CurseStatus>();
  for (const def of CURSES) {
    const active = run.curses.find((c) => c.curseId === def.id);
    if (active) {
      curses.set(def.id, { state: 'active', tier: active.tier, why: null });
      continue;
    }
    const immune = run.relics.find((r) => getRelic(r.relicId)?.immuneTo?.includes(def.id));
    let why: CodexWhy | null = null;
    if (immune) why = { kind: 'immune', relicId: immune.relicId };
    else if (!matches(def.prereq.anchor, ctx)) why = text(def.prereq.anchor, ctx);
    else if (def.prereq.when && !matches(def.prereq.when, ctx)) why = text(def.prereq.when, ctx);
    else if (def.prereq.gap && !matches(def.prereq.gap, ctx)) why = text(def.prereq.gap, ctx);
    else if (def.minRound > run.round) why = { kind: 'round', round: def.minRound };
    curses.set(def.id, { state: why ? 'locked' : 'can', tier: null, why });
  }

  const boons = new Map<BoonId, BoonStatus>();
  for (const def of BOONS) {
    const active = run.boons.find((b) => b.boonId === def.id) ?? null;
    if (active) {
      boons.set(def.id, { state: 'active', boon: active, why: null });
      continue;
    }
    let why: CodexWhy | null = null;
    if (!matches(def.prereq, runCtx)) why = text(def.prereq, runCtx);
    else if (def.minRound > run.round + 1) why = { kind: 'round', round: def.minRound };
    boons.set(def.id, { state: why ? 'locked' : 'can', boon: null, why });
  }

  const relics = new Map<RelicId, RelicStatus>();
  for (const def of RELICS) {
    const owned = run.relics.find((r) => r.relicId === def.id);
    relics.set(def.id, owned ? { state: 'active', charges: owned.charges } : { state: 'can', charges: null });
  }
  return { curses, boons, relics };
}

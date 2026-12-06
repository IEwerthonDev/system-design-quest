import type { ArchitectureGraph } from '../schema/architecture-graph';
import type { Locale, Problem } from '../schema/problem';
import { normalizeGraph } from '../schema/normalize-graph';
import { localizeProblem } from '../i18n/localize-problem';
import { analyzeRequirementCoverage } from '../judge/requirement-coverage';
import { MissionContext } from '../missions/evaluate-mission';
import type { ClauseProof, Mission, Predicate } from '../missions/types';

export type RequirementKind = 'functional' | 'nonFunctional';

/** covered / partial / missing come from the drawing; out_of_scope is a decoy chip the player picked. */
export type ClauseStatus = 'covered' | 'partial' | 'missing' | 'out_of_scope';

export interface ContractClause {
  text: string;
  type: RequirementKind;
  source: 'suggested' | 'custom' | 'decoy';
  status: ClauseStatus;
  /** Decoys: why the mission never needed it. Custom: what the text engine read in it. */
  explanation?: string;
}

export interface ContractReport {
  /** False when there is nothing to promise (free lab). */
  applicable: boolean;
  clauses: ContractClause[];
  /** Suggested requirements the player did not pick. */
  skipped: { text: string; type: RequirementKind }[];
  suggestedTotal: number;
  suggestedPicked: number;
  decoysPicked: number;
  /** 0–100: half promise (picked ÷ suggested), half delivery (what the drawing proves), minus decoys. */
  score: number;
}

export interface RequirementContractInput {
  problem: Problem;
  mission?: Mission | null;
  requirements: { functional: string[]; nonFunctional: string[] };
  graph: ArchitectureGraph;
  locale: Locale;
}

export const DECOY_PENALTY = 15;
const STATUS_VALUE: Record<Exclude<ClauseStatus, 'out_of_scope'>, number> = { covered: 1, partial: 0.5, missing: 0 };

export function requirementKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function proofPredicate(mission: Mission, proof: ClauseProof): Predicate | null {
  if ('check' in proof) return proof.check;
  if ('objective' in proof) return mission.objective.check;
  if ('step' in proof) return mission.steps.find((s) => s.id === proof.step)?.check ?? null;
  return mission.bonuses.find((b) => b.id === proof.bonus)?.check ?? null;
}

interface KnownChip {
  type: RequirementKind;
  index: number;
  source: 'suggested' | 'decoy';
}

/** Every chip text the player could have picked, in both languages, so a locale switch keeps the match. */
function knownChips(problem: Problem, mission: Mission | null | undefined): Map<string, KnownChip> {
  const out = new Map<string, KnownChip>();
  for (const locale of ['pt-BR', 'en'] as const) {
    const suggested = localizeProblem(problem, locale).suggestedRequirements;
    for (const type of ['functional', 'nonFunctional'] as const) {
      suggested[type].forEach((text, index) => out.set(requirementKey(text), { type, index, source: 'suggested' }));
    }
    mission?.contract.decoys.forEach((d, index) => out.set(requirementKey(d.text[locale]), { type: d.type, index, source: 'decoy' }));
  }
  return out;
}

/**
 * The player's requirements as a contract with the drawing (F1): each suggested chip is proven by the
 * mission's own predicates at the mission load, custom text falls back to the text engine (AD-036), and a
 * decoy chip is a promise outside the scope. Pure and deterministic; the live canvas and the judge share it.
 */
export function evaluateRequirementContract(input: RequirementContractInput): ContractReport {
  const { problem, mission, requirements, locale } = input;
  const suggested = problem.suggestedRequirements ?? { functional: [], nonFunctional: [] };
  const suggestedTotal = suggested.functional.length + suggested.nonFunctional.length;
  if (suggestedTotal === 0 && !mission) {
    return { applicable: false, clauses: [], skipped: [], suggestedTotal: 0, suggestedPicked: 0, decoysPicked: 0, score: 0 };
  }

  const graph = normalizeGraph(input.graph);
  const ctx = mission ? new MissionContext(mission, graph) : null;
  const chips = knownChips(problem, mission);
  const picked = new Set<string>();
  const clauses: ContractClause[] = [];
  const custom: { text: string; type: RequirementKind; at: number }[] = [];
  let decoysPicked = 0;

  for (const type of ['functional', 'nonFunctional'] as const) {
    const seen = new Set<string>();
    for (const raw of requirements[type]) {
      const text = raw.trim();
      const key = requirementKey(text);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const chip = chips.get(key);
      if (chip?.source === 'decoy' && mission) {
        decoysPicked += 1;
        clauses.push({ text, type: chip.type, source: 'decoy', status: 'out_of_scope', explanation: mission.contract.decoys[chip.index]!.why[locale] });
        continue;
      }
      if (chip?.source === 'suggested') {
        const slot = `${chip.type}:${chip.index}`;
        if (picked.has(slot)) continue;
        picked.add(slot);
        const proof = mission?.contract[chip.type][chip.index];
        const predicate = proof && mission ? proofPredicate(mission, proof) : null;
        if (predicate && ctx) {
          clauses.push({ text, type: chip.type, source: 'suggested', status: ctx.check(predicate).ok ? 'covered' : 'missing' });
          continue;
        }
      }
      custom.push({ text, type, at: clauses.length });
      clauses.push({ text, type, source: chip ? 'suggested' : 'custom', status: 'missing' });
    }
  }

  if (custom.length > 0) {
    const coverage = analyzeRequirementCoverage({
      requirements: {
        functional: custom.filter((c) => c.type === 'functional').map((c) => c.text),
        nonFunctional: custom.filter((c) => c.type === 'nonFunctional').map((c) => c.text),
      },
      graph,
      locale,
      ...(mission ? { workload: mission.workload } : {}),
    });
    for (const c of custom) {
      const hit = coverage.find((item) => item.requirement === c.text && item.type === c.type);
      if (hit) clauses[c.at] = { ...clauses[c.at]!, status: hit.status, explanation: hit.explanation };
    }
  }

  const skipped: ContractReport['skipped'] = [];
  const localized = localizeProblem(problem, locale).suggestedRequirements;
  for (const type of ['functional', 'nonFunctional'] as const) {
    localized[type].forEach((text, index) => {
      if (!picked.has(`${type}:${index}`)) skipped.push({ text, type });
    });
  }

  const inScope = clauses.filter((c) => c.status !== 'out_of_scope');
  const promise = suggestedTotal > 0 ? picked.size / suggestedTotal : inScope.length > 0 ? 1 : 0;
  const delivery = inScope.length > 0 ? inScope.reduce((sum, c) => sum + STATUS_VALUE[c.status as keyof typeof STATUS_VALUE], 0) / inScope.length : 0;
  const score = Math.max(0, Math.min(100, Math.round(100 * (0.5 * promise + 0.5 * delivery)) - DECOY_PENALTY * decoysPicked));

  return { applicable: true, clauses, skipped, suggestedTotal, suggestedPicked: picked.size, decoysPicked, score };
}

/** The chips offered in the requirements step: the suggested ones with this mission's decoys mixed in. */
export function requirementChips(problem: Problem, mission: Mission | null | undefined, locale: Locale): { functional: string[]; nonFunctional: string[] } {
  const base = localizeProblem(problem, locale).suggestedRequirements;
  const out = { functional: [...base.functional], nonFunctional: [...base.nonFunctional] };
  for (const decoy of mission?.contract.decoys ?? []) {
    const list = out[decoy.type];
    list.splice(Math.min(list.length, 2), 0, decoy.text[locale]);
  }
  return out;
}

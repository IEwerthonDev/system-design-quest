import type { ComponentType } from '../schema/component-types';
import { SIMULATION_ENGINE_VERSION } from '../simulation/engine-version';

export type RulesetId = 'v3';

/**
 * Rulesets whose simulation engine no longer exists (v2: before the realism pass of the engine). A run
 * played under one cannot be replayed, so it is turned away as retired, never as a mismatched log.
 */
export const RETIRED_RULESET_IDS: readonly string[] = ['v2'];

export function isRetiredRuleset(id: string): boolean {
  return RETIRED_RULESET_IDS.includes(id);
}

/**
 * Numbers of the Ultimato (spec §5 with BALANCEAMENTO §10 items 5–8). A ruleset is frozen once
 * published: replays of old runs use the ruleset they were played with, so changes create a new id.
 * A change in the engine that moves any wave result is such a change too.
 */
export interface Ruleset {
  id: RulesetId;
  /** Version of the simulation engine the ruleset was published with; replays only run on that engine. */
  engine: number;
  rounds: number;
  crossroadsEvery: number;
  load: { baseRps: number; growth: number; roundTo: number; readRatio: number };
  slo: { availability: number; p99Ms: number };
  cap: { baseUsd: number; perRpsUsd: number };
  integrity: { max: number; cleanRegen: number };
  wave: { seconds: number; strikeMinStart: number; strikeSpan: number; strikeSeconds: number; p99GraceS: number };
  damage: { budgetMax: number; p99Step: number; p99WindowS: number; p99Max: number; costStep: number; staleMax: number };
  /** Consistency: stale reads tolerated before the wave is wounded, in percent of the reads. */
  consistency: { staleReadSloPct: number };
  score: { perRound: number; dangerBonusPct: number; efficientAtPct: number; victoryNum: number; victoryDen: number; brokenNum: number; brokenDen: number };
  startUnlocked: readonly ComponentType[];
  boons: {
    rounds: readonly number[];
    chancePct: number;
    woundedBonusPct: number;
    guaranteeRound: number;
    maxOffers: number;
    maxTimed: number;
    capPerNode: number;
    capMultiNode: number;
    loadFloor: number;
    skipPointsPerRound: number;
  };
  limits: { maxCommands: number; maxSeals: number; maxNodes: number; maxEdges: number };
}

export const ROGUE_RULES_V3: Ruleset = {
  id: 'v3',
  engine: SIMULATION_ENGINE_VERSION,
  rounds: 10,
  crossroadsEvery: 2,
  load: { baseRps: 1000, growth: 1.45, roundTo: 50, readRatio: 80 },
  slo: { availability: 99.5, p99Ms: 300 },
  cap: { baseUsd: 300, perRpsUsd: 0.35 },
  integrity: { max: 100, cleanRegen: 5 },
  wave: { seconds: 60, strikeMinStart: 10, strikeSpan: 30, strikeSeconds: 20, p99GraceS: 6 },
  damage: { budgetMax: 60, p99Step: 5, p99WindowS: 6, p99Max: 30, costStep: 5, staleMax: 15 },
  consistency: { staleReadSloPct: 1 },
  score: { perRound: 100, dangerBonusPct: 15, efficientAtPct: 85, victoryNum: 3, victoryDen: 2, brokenNum: 1, brokenDen: 4 },
  startUnlocked: ['client_web', 'client_mobile', 'dns', 'load_balancer', 'app_server', 'sql_db'],
  boons: {
    rounds: [3, 5, 7, 9],
    chancePct: 35,
    woundedBonusPct: 20,
    guaranteeRound: 5,
    maxOffers: 3,
    maxTimed: 2,
    capPerNode: 1.45,
    capMultiNode: 1.2,
    loadFloor: 0.8,
    skipPointsPerRound: 10,
  },
  limits: { maxCommands: 40, maxSeals: 10, maxNodes: 200, maxEdges: 600 },
};

export const ROGUE_RULES: Readonly<Record<RulesetId, Ruleset>> = { v3: ROGUE_RULES_V3 };
export const CURRENT_RULES_ID: RulesetId = 'v3';

export function getRuleset(id: string): Ruleset | null {
  return Object.prototype.hasOwnProperty.call(ROGUE_RULES, id) ? ROGUE_RULES[id as RulesetId] : null;
}

/** Load of round r: base × growth^(r−1), rounded to the nearest 50 RPS. */
export function roundRps(round: number, rules: Ruleset = ROGUE_RULES_V3): number {
  const { baseRps, growth, roundTo } = rules.load;
  return Math.round((baseRps * Math.pow(growth, round - 1)) / roundTo) * roundTo;
}

/** Monthly cost ceiling of round r before curse and boon multipliers (Tesouro). */
export function roundCapUsd(round: number, bonusUsd: number, rules: Ruleset = ROGUE_RULES_V3): number {
  return rules.cap.baseUsd + rules.cap.perRpsUsd * roundRps(round, rules) + bonusUsd;
}

export function isCrossroadsRound(round: number, rules: Ruleset = ROGUE_RULES_V3): boolean {
  return round % rules.crossroadsEvery === 0 && round < rules.rounds;
}

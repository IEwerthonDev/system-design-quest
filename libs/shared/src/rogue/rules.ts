import type { ComponentType } from '../schema/component-types';

/** One stretch of the wave's load profile: the round's RPS × `mul` from `from` to `to` (game seconds). */
export interface LoadStep {
  from: number;
  to: number;
  mul: number;
  /** A peak the timeline marks ahead of time. */
  peak?: boolean;
}

export type RulesetId = 'v3';

/**
 * Numbers of the Ultimato (spec §5 with BALANCEAMENTO §10 items 5–8). A ruleset is frozen once
 * published: replays of old runs use the ruleset they were played with, so changes create a new id.
 */
export interface Ruleset {
  id: RulesetId;
  rounds: number;
  crossroadsEvery: number;
  load: { baseRps: number; growth: number; roundTo: number; readRatio: number };
  slo: { availability: number; p99Ms: number };
  cap: { baseUsd: number; perRpsUsd: number };
  integrity: { max: number; cleanRegen: number };
  wave: { seconds: number; strikeMinStart: number; strikeSpan: number; strikeSeconds: number; p99GraceS: number; profile: readonly LoadStep[] };
  /** Live wave (onda ao vivo): changes the player makes while the wave runs, each at a whole game second. */
  live: { maxEditsPerWave: number };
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
  rounds: 10,
  crossroadsEvery: 2,
  load: { baseRps: 1000, growth: 1.45, roundTo: 50, readRatio: 80 },
  slo: { availability: 99.5, p99Ms: 300 },
  cap: { baseUsd: 300, perRpsUsd: 0.35 },
  integrity: { max: 100, cleanRegen: 5 },
  wave: {
    seconds: 60,
    strikeMinStart: 10,
    strikeSpan: 30,
    strikeSeconds: 20,
    p99GraceS: 6,
    profile: [
      { from: 0, to: 10, mul: 0.8 },
      { from: 10, to: 22, mul: 1 },
      { from: 22, to: 28, mul: 1.4, peak: true },
      { from: 28, to: 42, mul: 1 },
      { from: 42, to: 50, mul: 1.6, peak: true },
      { from: 50, to: 60, mul: 1 },
    ],
  },
  live: { maxEditsPerWave: 24 },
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
  limits: { maxCommands: 320, maxSeals: 10, maxNodes: 200, maxEdges: 600 },
};

export const ROGUE_RULES: Readonly<Record<RulesetId, Ruleset>> = { v3: ROGUE_RULES_V3 };
export const CURRENT_RULES_ID: RulesetId = 'v3';

/** Load multiplier of the profile at game second t (1 outside it). */
export function loadAt(t: number, rules: Ruleset = ROGUE_RULES_V3): number {
  return rules.wave.profile.find((s) => s.from <= t && t < s.to)?.mul ?? 1;
}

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

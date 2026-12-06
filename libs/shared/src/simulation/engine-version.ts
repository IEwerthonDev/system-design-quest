/**
 * Version of the deterministic simulation. Bump it whenever a change moves the result of any drawing:
 * the Ultimato verifies a run by replaying it, so results of a published ruleset must never move.
 * 3 = realism pass: retries as a fixed point, Little's Law, derived cache hit rate and RPS per replica.
 */
export const SIMULATION_ENGINE_VERSION = 3;

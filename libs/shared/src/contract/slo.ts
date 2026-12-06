export interface RequirementSlo {
  latencyP99TargetMs?: number;
  availabilityTarget?: number;
}

const LATENCY_WORDS = /p99|latenc|lat[eê]ncia|respond|resposta|redirec|entrega|delivery|abrir|open|achar|find|verifica|check/i;
const AVAILABILITY_WORDS = /avail|disponib|uptime/i;

/**
 * The SLO the player promised (F1): the first p99 in milliseconds and the first availability percentage
 * among the chosen non-functional requirements, in either language. Missing numbers stay undefined.
 */
export function sloFromRequirements(nonFunctional: readonly string[]): RequirementSlo {
  const out: RequirementSlo = {};
  for (const line of nonFunctional) {
    if (out.latencyP99TargetMs === undefined) {
      const m = line.match(/(\d+(?:[.,]\d+)?)\s*ms\b/i);
      if (m && LATENCY_WORDS.test(line)) out.latencyP99TargetMs = Number(m[1]!.replace(',', '.'));
    }
    if (out.availabilityTarget === undefined) {
      const m = line.match(/(\d{2}(?:[.,]\d+)?)\s*%/);
      if (m && AVAILABILITY_WORDS.test(line)) out.availabilityTarget = Number(m[1]!.replace(',', '.'));
    }
  }
  return out;
}

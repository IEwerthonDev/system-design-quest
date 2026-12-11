import type { ArchitectureGraph } from '../schema/architecture-graph';
import type { FeedbackItem } from '../schema/judge';
import type { Locale } from '../schema/problem';
import { normalizeGraph } from '../schema/normalize-graph';
import { analyzeTopology } from '../simulation/analyze-topology';
import { evaluateMission, formatMetric } from '../missions/evaluate-mission';
import { getMission } from '../missions/fichas';
import { withMissionWorkload } from '../missions/mission-load';
import type { MetricKey, Mission, MissionEvaluation } from '../missions/types';

/**
 * Version of the judge's criterion. v2 (AD-129..133): mission goals inside the score, new deterministic
 * findings, a calibrated AI with a bounded adjustment. Old results keep the score they got (v1).
 */
export const JUDGE_VERSION = 2;

/** Weight of each goal in the goal score: a plain step 1, the key step 2, the objective 2. */
export const GOAL_WEIGHTS = { step: 1, key: 2, objective: 2 } as const;
/** Share of the goal score in the structural score; the type checklist keeps the rest (AD-129). */
export const GOAL_SHARE = 0.75;
/** Ceiling of the structural score when one step is still open: PASS needs every goal. */
export const OPEN_STEP_CEILING = 79;
/** Ceiling when the objective (the load) is not held. */
export const OPEN_OBJECTIVE_CEILING = 75;
/** Ceiling when a goal blocker stands (open key goal, BOTTLENECK or QUEUE_LAG at the mission load): a FAIL never reads as almost PARTIAL (AD-134). */
export const GOAL_BLOCKER_CEILING = 69;

export interface MissionGoalsReport {
  missionId: string;
  evaluation: MissionEvaluation;
  /** 0–100, weighted fraction of goals met (steps, key step counted double, objective double). */
  goalScore: number;
  stepsDone: number;
  stepsTotal: number;
  openStepIds: string[];
  keyOpenIds: string[];
  objectiveDone: boolean;
  /** Nodes over capacity at the mission load (BOTTLENECK findings). */
  bottleneckIds: string[];
  /** Queues whose lag keeps growing at the mission load (QUEUE_LAG findings, AD-147). */
  laggingIds?: string[];
  blockers: FeedbackItem[];
  majors: FeedbackItem[];
  codes: string[];
}

function weighted(mission: Mission, ev: MissionEvaluation): number {
  let total = GOAL_WEIGHTS.objective;
  let done = ev.objectiveDone ? GOAL_WEIGHTS.objective : 0;
  for (const status of ev.steps) {
    const step = mission.steps.find((s) => s.id === status.id);
    const w = step?.key ? GOAL_WEIGHTS.key : GOAL_WEIGHTS.step;
    total += w;
    if (status.done) done += w;
  }
  return total > 0 ? Math.round((100 * done) / total) : 100;
}

function stepItem(mission: Mission, id: string, live: string, locale: Locale, key: boolean): FeedbackItem {
  const step = mission.steps.find((s) => s.id === id)!;
  const fix = step.hints[2].text[locale];
  if (locale === 'en') {
    return {
      title: key ? `Key goal open: ${step.title.en}` : `Goal open: ${step.title.en}`,
      explanation: `${step.howToKnow.en} Now: ${live}.`,
      howToImprove: fix,
      whyItMatters: key
        ? `This is what the mission teaches (${mission.teaches.main.en}); without it the design does not pass.`
        : 'Every goal of the mission is needed for the seal; an open goal caps the score below PASS.',
      severity: key ? 'blocker' : 'major',
    };
  }
  return {
    title: key ? `Meta-chave aberta: ${step.title['pt-BR']}` : `Meta aberta: ${step.title['pt-BR']}`,
    explanation: `${step.howToKnow['pt-BR']} Agora: ${live}.`,
    howToImprove: fix,
    whyItMatters: key
      ? `É o que a missão ensina (${mission.teaches.main['pt-BR']}); sem isso o desenho não passa.`
      : 'O selo pede todas as metas; meta aberta segura a nota abaixo de Aprovado.',
    severity: key ? 'blocker' : 'major',
  };
}

const METRIC_NAME: Record<MetricKey, Record<Locale, string>> = {
  capacityFactor: { 'pt-BR': 'folga de capacidade', en: 'capacity headroom' },
  p99: { 'pt-BR': 'p99', en: 'p99' },
  p99Read: { 'pt-BR': 'p99 de leitura', en: 'read p99' },
  p99Write: { 'pt-BR': 'p99 de escrita', en: 'write p99' },
  availability: { 'pt-BR': 'disponibilidade', en: 'availability' },
  errorRate: { 'pt-BR': 'taxa de erro', en: 'error rate' },
  monthlyCost: { 'pt-BR': 'custo mensal', en: 'monthly cost' },
  utilization: { 'pt-BR': 'uso', en: 'utilization' },
  dropped: { 'pt-BR': 'descartadas', en: 'dropped' },
  queueLagSec: { 'pt-BR': 'atraso da fila', en: 'queue lag' },
  cacheHitRate: { 'pt-BR': 'acerto do cache', en: 'cache hit rate' },
  duplicateWritePct: { 'pt-BR': 'escritas repetidas', en: 'repeated writes' },
};

function objectiveItem(mission: Mission, ev: MissionEvaluation, locale: Locale): FeedbackItem {
  const misses = ev.gauges
    .filter((g) => !g.ok)
    .map((g) => `${METRIC_NAME[g.metric][locale]} ${formatMetric(g.metric, g.value, locale)} (${locale === 'en' ? 'target' : 'meta'} ${formatMetric(g.metric, g.target, locale)})`);
  const detail = misses.length > 0 ? misses.join(' · ') : locale === 'en' ? 'the objective check fails' : 'a checagem do objetivo falha';
  if (locale === 'en') {
    return {
      title: 'Objective not met at the mission load',
      explanation: `${mission.objective.text.en} Now: ${detail}.`,
      howToImprove: 'Look at the bottleneck in the status line and give it capacity, or take traffic off it (cache, queue).',
      whyItMatters: 'A design that does not hold the mission load caps at PARTIAL, whatever pieces it has.',
      severity: 'major',
    };
  }
  return {
    title: 'Objetivo não cumprido na carga da missão',
    explanation: `${mission.objective.text['pt-BR']} Agora: ${detail}.`,
    howToImprove: 'Veja o gargalo na linha de status e dê capacidade a ele, ou tire tráfego dele (cache, fila).',
    whyItMatters: 'Desenho que não aguenta a carga da missão fica no máximo em Parcial, tenha as peças que tiver.',
    severity: 'major',
  };
}

/** AD-147: a queue whose lag grows at the steady mission load never catches up; retention or memory runs out first. */
function queueLagItem(labels: string[], rps: number, locale: Locale): FeedbackItem {
  const list = labels.join(', ');
  const load = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR').format(rps);
  if (locale === 'en') {
    return {
      title: `Queue backing up at the mission load: ${list}`,
      explanation: `At ${load} RPS more arrives at ${list} than its consumers pull at full pace. Nothing is refused, but the lag grows every second and never catches up.`,
      howToImprove: `Give the consumers of ${list} replicas or concurrency (on an Event Log topic, partitions too).`,
      whyItMatters: 'At a steady load a growing backlog runs out of retention or memory: messages arrive late and then get lost.',
      severity: 'blocker',
      relatedComponents: labels,
    };
  }
  return {
    title: `Fila acumulando na carga da missão: ${list}`,
    explanation: `A ${load} RPS chega a ${list} mais do que os consumidores puxam no ritmo máximo. Nada é recusado, mas o lag cresce a cada segundo e nunca alcança.`,
    howToImprove: `Dê réplicas ou concorrência aos consumidores de ${list} (num tópico do Event Log, partições também).`,
    whyItMatters: 'Com carga constante, a fila que só cresce estoura a retenção ou a memória: as mensagens chegam tarde e depois se perdem.',
    severity: 'blocker',
    relatedComponents: labels,
  };
}

function bottleneckItem(labels: string[], rps: number, locale: Locale): FeedbackItem {
  const list = labels.join(', ');
  const load = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR').format(rps);
  if (locale === 'en') {
    return {
      title: `Over capacity at the mission load: ${list}`,
      explanation: `At ${load} RPS ${list} receives more than it can serve, so requests queue and fail.`,
      howToImprove: `Give ${list} replicas or partitions, or put a cache or a queue in front of it.`,
      whyItMatters: 'A saturated node is an outage at the load the client asked for.',
      severity: 'blocker',
      relatedComponents: labels,
    };
  }
  return {
    title: `Acima da capacidade na carga da missão: ${list}`,
    explanation: `A ${load} RPS, ${list} recebe mais do que consegue atender, e as requisições fazem fila e falham.`,
    howToImprove: `Dê réplicas ou partições a ${list}, ou ponha um cache ou uma fila na frente.`,
    whyItMatters: 'Nó saturado é queda na carga que o cliente pediu.',
    severity: 'blocker',
    relatedComponents: labels,
  };
}

/**
 * The mission goals as part of the judge (AD-129): weighted fraction of goals met, the open key step and
 * every BOTTLENECK at the mission load as blockers, the other open goals as majors. Null outside the v2 missions.
 */
export function evaluateMissionGoals(problemId: string, graph: ArchitectureGraph, locale: Locale): MissionGoalsReport | null {
  const mission = getMission(problemId);
  if (!mission) return null;
  const normalized = normalizeGraph(graph);
  const ev = evaluateMission(mission, normalized, locale);
  const loaded = withMissionWorkload(normalized, mission.workload);
  const loadedFindings = normalized.nodes.length === 0 ? [] : analyzeTopology(loaded);
  const bottlenecks = loadedFindings.filter((f) => f.code === 'BOTTLENECK');
  const bottleneckIds = [...new Set(bottlenecks.flatMap((f) => f.nodeIds))];
  const laggingIds = [...new Set(loadedFindings.filter((f) => f.code === 'QUEUE_LAG').map((f) => f.nodeIds[0]!))];

  const blockers: FeedbackItem[] = [];
  const majors: FeedbackItem[] = [];
  const codes: string[] = [];
  const keyOpenIds: string[] = [];
  const openStepIds: string[] = [];
  for (const status of ev.steps) {
    if (status.done) continue;
    const key = mission.steps.find((s) => s.id === status.id)?.key === true;
    openStepIds.push(status.id);
    const item: FeedbackItem = { ...stepItem(mission, status.id, status.live, locale, key), code: `${key ? 'GOAL_KEY_OPEN' : 'GOAL_OPEN'}:${status.id}` };
    if (key) {
      keyOpenIds.push(status.id);
      blockers.push(item);
      codes.push(`GOAL_KEY_OPEN:${status.id}`);
    } else {
      majors.push(item);
      codes.push(`GOAL_OPEN:${status.id}`);
    }
  }
  if (!ev.objectiveDone) {
    majors.push({ ...objectiveItem(mission, ev, locale), code: 'OBJECTIVE_OPEN' });
    codes.push('OBJECTIVE_OPEN');
  }
  if (bottleneckIds.length > 0) {
    const labels = bottleneckIds.map((id) => {
      const node = normalized.nodes.find((n) => n.id === id);
      return node?.label || node?.type || id;
    });
    blockers.push({ ...bottleneckItem(labels, mission.workload.totalRps, locale), code: 'BOTTLENECK', nodeIds: bottleneckIds });
    codes.push('BOTTLENECK');
  }
  if (laggingIds.length > 0) {
    const labels = laggingIds.map((id) => {
      const node = normalized.nodes.find((n) => n.id === id);
      return node?.label || node?.type || id;
    });
    blockers.push({ ...queueLagItem(labels, mission.workload.totalRps, locale), code: 'QUEUE_LAG', nodeIds: laggingIds });
    codes.push('QUEUE_LAG');
  }

  return {
    missionId: mission.id,
    evaluation: ev,
    goalScore: weighted(mission, ev),
    stepsDone: ev.steps.filter((s) => s.done).length,
    stepsTotal: ev.steps.length,
    openStepIds,
    keyOpenIds,
    objectiveDone: ev.objectiveDone,
    bottleneckIds,
    ...(laggingIds.length > 0 ? { laggingIds } : {}),
    blockers,
    majors,
    codes,
  };
}

/**
 * Structural score with the goals inside (AD-129): 75 % goals + 25 % type checklist, then the ceilings —
 * an open step keeps it under PASS, an objective that does not hold keeps it at PARTIAL or below.
 */
export function scoreWithGoals(checklistScore: number, goals: MissionGoalsReport): number {
  const score = Math.round(GOAL_SHARE * goals.goalScore + (1 - GOAL_SHARE) * checklistScore);
  return Math.max(0, Math.min(goalCeiling(goals), score));
}

/** Highest score the goals allow (AD-129): the AI's nudge never lifts a drawing past it (AD-132). */
export function goalCeiling(goals: MissionGoalsReport | null): number {
  if (!goals) return 100;
  let ceiling = 100;
  if (goals.openStepIds.length > 0) ceiling = Math.min(ceiling, OPEN_STEP_CEILING);
  if (!goals.objectiveDone) ceiling = Math.min(ceiling, OPEN_OBJECTIVE_CEILING);
  if (goals.keyOpenIds.length > 0 || goals.bottleneckIds.length > 0 || (goals.laggingIds?.length ?? 0) > 0) ceiling = Math.min(ceiling, GOAL_BLOCKER_CEILING);
  return ceiling;
}

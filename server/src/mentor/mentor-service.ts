import type {
  ArchitectureFinding,
  Locale,
  MentorAction,
  MentorInput,
  MentorRequirement,
  MentorResult,
} from '@sdq/shared';
import {
  analyzeTopology,
  gradePostmortem,
  MENTOR_REQUEST_ACTIONS,
  POSTMORTEM_MAX_ACTIONS,
  POSTMORTEM_SECTION_MAX,
  type ChaosEventId,
  type IncidentSummary,
  type PostmortemDraft,
} from '@sdq/shared';
import { graphBoundsError, INPUT_LIMITS } from '../platform/input-limits';

function isMentorAction(value: unknown): value is MentorAction {
  return typeof value === 'string' && (MENTOR_REQUEST_ACTIONS as readonly string[]).includes(value);
}

const POSTMORTEM_TEXT_FIELDS = ['summary', 'impact', 'timelineNotes', 'rootCause', 'worked', 'didNotWork', 'lessons'] as const;
const ACTION_TYPES = new Set(['prevent', 'detect', 'mitigate']);
const GRADES = new Set(['S', 'A', 'B', 'C', 'D']);

function parsePostmortem(value: unknown): { ok: true; draft: PostmortemDraft } | { ok: false; message: string } {
  if (!value || typeof value !== 'object') return { ok: false, message: 'postmortem must be an object' };
  const r = value as Record<string, unknown>;
  const draft = { actions: [] } as unknown as PostmortemDraft;
  for (const field of POSTMORTEM_TEXT_FIELDS) {
    const text = r[field] ?? '';
    if (typeof text !== 'string' || text.length > POSTMORTEM_SECTION_MAX) {
      return { ok: false, message: `postmortem.${field} must be a string up to ${POSTMORTEM_SECTION_MAX} characters` };
    }
    draft[field] = text;
  }
  if (!Array.isArray(r.actions) || r.actions.length > POSTMORTEM_MAX_ACTIONS) {
    return { ok: false, message: `postmortem.actions must be a list of up to ${POSTMORTEM_MAX_ACTIONS} items` };
  }
  for (const a of r.actions) {
    const x = (a ?? {}) as Record<string, unknown>;
    if (!ACTION_TYPES.has(x.type as string) || typeof x.text !== 'string' || x.text.length > POSTMORTEM_SECTION_MAX) {
      return { ok: false, message: 'each postmortem action needs type prevent|detect|mitigate and text' };
    }
    const owner = typeof x.owner === 'string' ? x.owner.slice(0, 200) : undefined;
    draft.actions.push({ type: x.type as PostmortemDraft['actions'][number]['type'], text: x.text, ...(owner ? { owner } : {}) });
  }
  return { ok: true, draft };
}

function parseIncident(value: unknown): IncidentSummary | null {
  if (!value || typeof value !== 'object') return null;
  const r = value as Record<string, unknown>;
  const num = (v: unknown) => (v === null || (typeof v === 'number' && Number.isFinite(v)) ? (v as number | null) : undefined);
  if (typeof r.eventId !== 'string' || r.eventId.length > 60 || !GRADES.has(r.grade as string)) return null;
  const fields = ['ttdS', 'ttaS', 'ttmS', 'minAvailability', 'peakP99'] as const;
  const out: Record<string, unknown> = {
    seed: typeof r.seed === 'number' ? r.seed : 0,
    eventId: r.eventId as ChaosEventId,
    targetLabel: typeof r.targetLabel === 'string' ? r.targetLabel.slice(0, 120) : null,
    grade: r.grade,
    failedRequests: typeof r.failedRequests === 'number' ? r.failedRequests : 0,
    budgetUsedPct: typeof r.budgetUsedPct === 'number' ? r.budgetUsedPct : 0,
    durationS: typeof r.durationS === 'number' ? r.durationS : 0,
  };
  for (const f of fields) {
    const v = num(r[f]);
    if (v === undefined) return null;
    out[f] = v;
  }
  return out as unknown as IncidentSummary;
}

function parseList<T>(value: unknown, max: number, item: (r: Record<string, unknown>) => T | null): T[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: T[] = [];
  for (const raw of value.slice(0, max)) {
    if (!raw || typeof raw !== 'object') continue;
    const parsed = item(raw as Record<string, unknown>);
    if (parsed) out.push(parsed);
  }
  return out.length ? out : undefined;
}

function parseBudget(value: unknown): MentorInput['budget'] | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const b = value as Record<string, unknown>;
  const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e9 ? v : null);
  const capUsd = num(b.capUsd);
  const costUsd = num(b.costUsd);
  const workloadRps = num(b.workloadRps);
  const status = b.status === 'under' || b.status === 'near' || b.status === 'over' ? b.status : null;
  const enforcement = b.enforcement === 'hard' || b.enforcement === 'soft' ? b.enforcement : null;
  if (capUsd == null || costUsd == null || workloadRps == null || !status || !enforcement) return undefined;
  return { capUsd, costUsd, workloadRps, status, enforcement };
}

export function parseMentorRequestBody(
  body: unknown,
): { ok: true; input: MentorInput } | { ok: false; message: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, message: 'Request body must be a JSON object' };
  }
  const record = body as Record<string, unknown>;
  if (!isMentorAction(record.action)) {
    return {
      ok: false,
      message: `action must be one of: ${MENTOR_REQUEST_ACTIONS.join(', ')}`,
    };
  }
  const graph = record.graph;
  if (!graph || typeof graph !== 'object') {
    return { ok: false, message: 'graph must be an object with nodes and edges' };
  }
  const g = graph as { nodes?: unknown; edges?: unknown };
  if (!Array.isArray(g.nodes) || !Array.isArray(g.edges)) {
    return { ok: false, message: 'graph must include nodes and edges arrays' };
  }
  const boundsError = graphBoundsError({ nodes: g.nodes, edges: g.edges });
  if (boundsError) {
    return { ok: false, message: boundsError };
  }
  if (Array.isArray(record.findings) && record.findings.length > INPUT_LIMITS.maxFindings) {
    return { ok: false, message: `findings has more than ${INPUT_LIMITS.maxFindings} items` };
  }
  const locale = record.locale;
  if (locale !== undefined && locale !== 'en' && locale !== 'pt-BR') {
    return { ok: false, message: 'locale must be "en" or "pt-BR" when provided' };
  }
  const budget = parseBudget(record.budget);
  const requirements = parseList(record.requirements, 20, (r) =>
    typeof r.text === 'string' && ['covered', 'partial', 'missing', 'out_of_scope'].includes(String(r.status))
      ? { text: r.text.slice(0, 300), status: r.status as MentorRequirement['status'] }
      : null,
  );
  const goals = parseList(record.goals, 12, (r) => (typeof r.title === 'string' && typeof r.done === 'boolean' ? { title: r.title.slice(0, 200), done: r.done } : null));
  const pitfalls = Array.isArray(record.pitfalls)
    ? record.pitfalls.slice(0, 8).filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => x.slice(0, 300))
    : [];
  const problemBrief = typeof record.problemBrief === 'string' && record.problemBrief.trim() ? record.problemBrief.slice(0, 2_000) : undefined;
  let postmortem: PostmortemDraft | undefined;
  let incident: IncidentSummary | undefined;
  if (record.action === 'postmortem') {
    const pm = parsePostmortem(record.postmortem);
    if (!pm.ok) return { ok: false, message: pm.message };
    const inc = parseIncident(record.incident);
    if (!inc) return { ok: false, message: 'incident must describe the drill (eventId, grade, times)' };
    postmortem = pm.draft;
    incident = inc;
  }
  return {
    ok: true,
    input: {
      ...(budget ? { budget } : {}),
      ...(requirements ? { requirements } : {}),
      ...(goals ? { goals } : {}),
      ...(pitfalls.length ? { pitfalls } : {}),
      ...(problemBrief ? { problemBrief } : {}),
      ...(postmortem ? { postmortem } : {}),
      ...(incident ? { incident } : {}),
      action: record.action,
      graph: graph as MentorInput['graph'],
      findings: Array.isArray(record.findings)
        ? (record.findings as ArchitectureFinding[])
        : undefined,
      locale: locale as Locale | undefined,
    },
  };
}

const TITLES: Record<MentorAction, Record<Locale, string>> = {
  evaluate: { en: 'Architecture evaluation', 'pt-BR': 'Avaliação da arquitetura' },
  hint: { en: 'Hint', 'pt-BR': 'Dica' },
  bottlenecks: { en: 'Bottlenecks', 'pt-BR': 'Gargalos' },
  improve: { en: 'How to improve', 'pt-BR': 'Como melhorar' },
  missing: { en: 'What might be missing', 'pt-BR': 'O que pode estar faltando' },
  postmortem: { en: 'Postmortem review', 'pt-BR': 'Revisão do postmortem' },
};

const RUBRIC_TEXT: Record<string, Record<Locale, [string, string]>> = {
  summary: { 'pt-BR': ['Resumo claro', 'Escreva um resumo de pelo menos duas frases: o que caiu e por quanto tempo.'], en: ['Clear summary', 'Write at least two sentences: what broke and for how long.'] },
  impact: { 'pt-BR': ['Impacto com números', 'Cite pelo menos dois números: duração, requisições com erro, disponibilidade mínima.'], en: ['Impact with numbers', 'Quote at least two numbers: duration, failed requests, minimum availability.'] },
  rootCause: { 'pt-BR': ['Causa raiz certa', 'Nomeie a falha e o componente atingido.'], en: ['Right root cause', 'Name the failure and the component it hit.'] },
  actions: { 'pt-BR': ['Ações com prevenção', 'Liste pelo menos duas ações, uma delas do tipo prevenir.'], en: ['Actions with prevention', 'List at least two actions, one of them of type prevent.'] },
  realFix: { 'pt-BR': ['Correção que resolve', 'Inclua uma ação que mude o desenho (réplica, failover, cache, workers…).'], en: ['A fix that works', 'Include an action that changes the design (replica, failover, cache, workers…).'] },
  blameless: { 'pt-BR': ['Sem culpados', 'Fale do sistema, não de pessoas.'], en: ['Blameless', 'Talk about the system, not people.'] },
};

/** Mock postmortem review = the deterministic rubric in words (AD-054). */
export function buildMockPostmortemReview(input: MentorInput, findingCodes: string[]): string {
  const locale: Locale = input.locale ?? 'pt-BR';
  if (!input.postmortem || !input.incident) return '';
  const g = gradePostmortem(input.postmortem, {
    eventId: input.incident.eventId,
    targetLabel: input.incident.targetLabel,
    findingCodes: findingCodes as never[],
  });
  const head = locale === 'en' ? `Rubric: ${g.score}/100 (grade ${g.grade}).` : `Rubrica: ${g.score}/100 (nota ${g.grade}).`;
  const lines = g.items.map((i) => {
    const [label, hint] = RUBRIC_TEXT[i.id]![locale];
    return i.points === i.max ? `✓ ${label}` : `✗ ${label}: ${hint}`;
  });
  return [head, ...lines].join('\n');
}

function reason(f: ArchitectureFinding, locale: Locale): string {
  return locale === 'en' ? f.reasonEn : f.reasonPt;
}

/** Deterministic mentor when LLM is unavailable (AD-033). */
export function buildMockMentorResult(input: MentorInput): MentorResult {
  const locale: Locale = input.locale ?? 'pt-BR';
  const findings = input.findings ?? analyzeTopology(input.graph);
  const title = TITLES[input.action][locale];

  if (input.action === 'postmortem') {
    return { action: 'postmortem', title, body: buildMockPostmortemReview(input, findings.map((f) => f.code)), relatedFindings: findings.map((f) => f.code) };
  }

  if (input.graph.nodes.length === 0) {
    return {
      action: input.action,
      title,
      body:
        locale === 'en'
          ? 'Your canvas is empty. Start with clients → load balancer → app servers → data stores. Then run the simulation with a realistic RPS.'
          : 'O canvas está vazio. Comece com clients → load balancer → app servers → data stores. Depois rode a simulação com um RPS realista.',
      relatedFindings: [],
    };
  }

  const byCode = (code: string) => findings.filter((f) => f.code === code);
  const bottlenecks = [
    ...byCode('BOTTLENECK'),
    ...byCode('QUEUE_BACKLOG'),
    ...byCode('HOT_PARTITION'),
  ];
  const spofs = byCode('SPOF');
  const missing = findings.filter((f) =>
    ['MISSING_CACHE', 'MISSING_MQ', 'NO_LB', 'SINGLE_PRIMARY'].includes(f.code),
  );

  let body = '';
  switch (input.action) {
    case 'bottlenecks':
      body =
        bottlenecks.length === 0
          ? locale === 'en'
            ? 'No hot bottlenecks or queueing under the current workload. Raise RPS / growth factor or reduce replicas to stress-test.'
            : 'Nenhum gargalo hot ou queueing sob a carga atual. Aumente RPS / growth factor ou reduza réplicas para estressar.'
          : bottlenecks.map((f) => `• [${f.code}] ${reason(f, locale)}`).join('\n');
      break;
    case 'hint': {
      const tip = missing[0] ?? spofs[0] ?? findings[0];
      const pitfall = input.pitfalls?.[0];
      body = pitfall
        ? locale === 'en'
          ? `Classic pitfall in this design: ${pitfall}`
          : `Armadilha clássica neste desenho: ${pitfall}`
        : tip
        ? locale === 'en'
          ? `Focus here first: ${tip.reasonEn}`
          : `Foque nisto primeiro: ${tip.reasonPt}`
        : locale === 'en'
          ? 'Topology looks balanced for this load. Try documenting trade-offs in implementation notes.'
          : 'A topologia parece equilibrada para esta carga. Documente trade-offs nas implementation notes.';
      break;
    }
    case 'missing':
      body =
        missing.length === 0
          ? locale === 'en'
            ? 'No obvious missing building blocks for this workload. Check consistency model and multi-AZ replication next.'
            : 'Nada obviamente faltando para esta carga. Revise consistency model e replicação multi-AZ.'
          : missing.map((f) => `• ${reason(f, locale)}`).join('\n');
      break;
    case 'improve':
      body =
        findings.length === 0
          ? locale === 'en'
            ? 'Solid baseline. Next: add monitoring/logging, tune cache TTLs, and sketch a failure domain (AZ/region).'
            : 'Boa base. Próximo: monitoring/logging, ajustar TTLs de cache e desenhar domínio de falha (AZ/região).'
          : findings
              .slice(0, 5)
              .map((f) => `• [${f.code}] ${reason(f, locale)}`)
              .join('\n');
      break;
    case 'evaluate':
    default: {
      const lines =
        locale === 'en'
          ? [
              `Nodes: ${input.graph.nodes.length}, edges: ${input.graph.edges.length}.`,
              `Findings: ${findings.length} (${bottlenecks.length} bottlenecks, ${spofs.length} SPOFs).`,
              '',
              ...findings.slice(0, 8).map((f) => `• [${f.severity}] ${f.code}: ${f.reasonEn}`),
            ]
          : [
              `Nós: ${input.graph.nodes.length}, arestas: ${input.graph.edges.length}.`,
              `Achados: ${findings.length} (${bottlenecks.length} gargalos, ${spofs.length} SPOFs).`,
              '',
              ...findings.slice(0, 8).map((f) => `• [${f.severity}] ${f.code}: ${f.reasonPt}`),
            ];
      body = lines.join('\n');
      break;
    }
  }

  return {
    action: input.action,
    title,
    body,
    relatedFindings: findings.map((f) => f.code),
  };
}

export { buildMentorPrompt } from '@sdq/shared';

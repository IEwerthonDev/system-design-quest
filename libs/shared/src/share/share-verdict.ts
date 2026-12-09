import { applyVerdictRules } from '../judge/apply-verdict';
import { combineJudgeScore } from '../judge/combine-score';
import { evaluateStructuralRubric } from '../judge/evaluate-structural-rubric';
import { findingText } from '../judge/finding-texts';
import { goalCeiling, JUDGE_VERSION } from '../judge/mission-goals';
import { evaluateMission } from '../missions/evaluate-mission';
import { getMission } from '../missions/fichas';
import { getProblem } from '../problems';
import { isSealed } from '../progress/seal';
import { analyzeTopology } from '../simulation/analyze-topology';
import type { ArchitectureGraph } from '../schema/architecture-graph';
import type { FeedbackItem, Verdict } from '../schema/judge';
import { normalizeGraph, SANDBOX_PROBLEM_ID } from '../schema/normalize-graph';
import type { Locale } from '../schema/problem';

/** Quantos achados o link guarda (os mais graves primeiro). */
export const SHARE_VERDICT_TOP = 3;
const MAX_NODE_IDS = 24;
const MAX_CODE_LENGTH = 160;

export type ShareFindingSeverity = 'blocker' | 'major';

export interface ShareVerdictFinding {
  /** Chave estável do achado no juiz (regra, achado do motor, meta); o texto sai dela no idioma de quem vê. */
  code: string;
  severity: ShareFindingSeverity;
  /** Peças do desenho que o achado aponta (tocar no achado destaca). */
  nodeIds: string[];
}

/**
 * Veredito do link (AD-135): a parte determinística do juiz v2, calculada no servidor ao publicar (sem IA).
 * Missão: nota, selo e status. Laboratório: sem nota (não há metas), só a contagem do diagnóstico.
 */
export interface ShareVerdict {
  judgeVersion: number;
  kind: 'mission' | 'lab';
  score?: number;
  seal?: boolean;
  status?: Verdict;
  /** Totais do diagnóstico (o selo do Laboratório diz "N problemas graves · M avisos"). */
  blockers: number;
  majors: number;
  findings: ShareVerdictFinding[];
  /** Quando foi calculado (ISO 8601). */
  at: string;
}

interface CodedItem {
  code: string;
  item: FeedbackItem;
}

/**
 * No Laboratório não há metas: o diagnóstico soma aos itens do juiz os achados graves e avisos do motor
 * (gargalo, fila, SPOF…) na carga do próprio desenho, com os textos da AD-133.
 */
function labEngineItems(graph: ArchitectureGraph, locale: Locale, known: FeedbackItem[]): FeedbackItem[] {
  if (graph.nodes.length === 0) return [];
  const key = (code: string | undefined, ids: readonly string[] | undefined): string => `${code}|${[...(ids ?? [])].sort().join(',')}`;
  const seen = new Set(known.map((i) => key(i.code, i.nodeIds)));
  const out: FeedbackItem[] = [];
  for (const f of analyzeTopology(graph)) {
    if (f.severity === 'minor' || seen.has(key(f.code, f.nodeIds))) continue;
    seen.add(key(f.code, f.nodeIds));
    const text = findingText(f.code, locale);
    out.push({ title: text.title, explanation: locale === 'en' ? f.reasonEn : f.reasonPt, howToImprove: text.fix, whyItMatters: text.why, severity: f.severity, code: f.code, nodeIds: f.nodeIds });
  }
  return out;
}

/** Itens do juiz na ordem de gravidade, cada um com um código único (repetido ganha `#2`, `#3`…). */
function codedItems(problemId: string, graph: ArchitectureGraph, locale: Locale): { items: CodedItem[]; report: ReturnType<typeof evaluateStructuralRubric>; blockers: number; majors: number } | null {
  const problem = getProblem(problemId);
  if (!problem) return null;
  const report = evaluateStructuralRubric({ problem, graph, locale });
  const judged = [...report.blockers, ...report.majors];
  const engine = problemId === SANDBOX_PROBLEM_ID ? labEngineItems(graph, locale, judged) : [];
  const all = [...report.blockers, ...engine.filter((i) => i.severity === 'blocker'), ...report.majors, ...engine.filter((i) => i.severity !== 'blocker')];
  const blockers = all.filter((i) => i.severity === 'blocker').length;
  const seen = new Map<string, number>();
  const items = all.map((item) => {
    const base = (item.code ?? 'FINDING').slice(0, MAX_CODE_LENGTH - 4);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { code: n === 1 ? base : `${base}#${n}`, item };
  });
  return { items, report, blockers, majors: all.length - blockers };
}

/** Peças do achado: ids que o motor deu, senão as peças cujo id, tipo ou nome aparece no item. */
function nodeIdsOf(item: FeedbackItem, graph: ArchitectureGraph): string[] {
  const ids = new Set(graph.nodes.map((n) => n.id));
  const out = new Set<string>();
  for (const id of item.nodeIds ?? []) if (ids.has(id)) out.add(id);
  if (out.size === 0) {
    for (const ref of item.relatedComponents ?? []) {
      for (const n of graph.nodes) if (n.id === ref || n.type === ref || (n.label && n.label === ref)) out.add(n.id);
    }
  }
  return [...out].slice(0, MAX_NODE_IDS);
}

/** O veredito determinístico do desenho do link; null quando o problema não existe mais. */
export function computeShareVerdict(problemId: string, rawGraph: ArchitectureGraph, now: Date): ShareVerdict | null {
  const graph = normalizeGraph(rawGraph);
  const coded = codedItems(problemId, graph, 'pt-BR');
  if (!coded) return null;
  const { items, report, blockers, majors } = coded;
  const findings: ShareVerdictFinding[] = items.slice(0, SHARE_VERDICT_TOP).map(({ code, item }) => ({
    code,
    severity: item.severity === 'blocker' ? 'blocker' : 'major',
    nodeIds: nodeIdsOf(item, graph),
  }));
  const base = { judgeVersion: JUDGE_VERSION, blockers, majors, findings, at: now.toISOString() };
  if (problemId === SANDBOX_PROBLEM_ID) return { ...base, kind: 'lab' };

  /* missão: o mesmo caminho determinístico do juiz sem IA (sem contrato: o link não guarda os requisitos) */
  const score = combineJudgeScore({
    structural: report.scoreBeforeBudget,
    contract: null,
    llm: null,
    budgetPenalty: report.budget?.penalty ?? 0,
    ceiling: goalCeiling(report.goals),
  });
  const status = applyVerdictRules(score, [...report.blockers, ...report.majors]);
  const mission = getMission(problemId);
  const ev = mission ? evaluateMission(mission, graph, 'pt-BR') : null;
  const goals = ev ? { objective: ev.objectiveDone, met: ev.steps.filter((s) => s.done).length, total: ev.steps.length } : null;
  return { ...base, kind: 'mission', score, status, seal: isSealed({ verdict: status, score, goals }) };
}

export interface ShareFindingText {
  title: string;
  why: string;
  fix: string;
}

/**
 * Os textos humanos dos achados (AD-133) no idioma de quem vê: o juiz roda de novo nesse idioma (determinístico,
 * sem IA) e cada código acha o seu item. Código que não existe mais (juiz mudou) fica null.
 */
export function shareFindingTexts(problemId: string, rawGraph: ArchitectureGraph, codes: readonly string[], locale: Locale): Array<ShareFindingText | null> {
  const coded = codedItems(problemId, normalizeGraph(rawGraph), locale);
  if (!coded) return codes.map(() => null);
  const byCode = new Map(coded.items.map(({ code, item }) => [code, item]));
  return codes.map((code) => {
    const item = byCode.get(code);
    return item ? { title: item.title, why: item.explanation, fix: item.howToImprove } : null;
  });
}

const VERDICTS: ReadonlySet<string> = new Set(['PASS', 'PARTIAL', 'FAIL']);

function isCount(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 10_000;
}

/** Confere um veredito lido do KV ou da API; o que não bate vira null (a página só não mostra o bloco). */
export function parseShareVerdict(raw: unknown, graph?: ArchitectureGraph): ShareVerdict | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const v = raw as Record<string, unknown>;
  if (!isCount(v.judgeVersion) || (v.kind !== 'mission' && v.kind !== 'lab')) return null;
  if (!isCount(v.blockers) || !isCount(v.majors) || typeof v.at !== 'string' || v.at.length > 40) return null;
  if (!Array.isArray(v.findings) || v.findings.length > SHARE_VERDICT_TOP) return null;
  const ids = graph ? new Set(graph.nodes.map((n) => n.id)) : null;
  const findings: ShareVerdictFinding[] = [];
  for (const f of v.findings) {
    if (!f || typeof f !== 'object') return null;
    const { code, severity, nodeIds } = f as Record<string, unknown>;
    if (typeof code !== 'string' || code.length === 0 || code.length > MAX_CODE_LENGTH) return null;
    if (severity !== 'blocker' && severity !== 'major') return null;
    if (!Array.isArray(nodeIds) || nodeIds.length > MAX_NODE_IDS || !nodeIds.every((id) => typeof id === 'string')) return null;
    findings.push({ code, severity, nodeIds: (nodeIds as string[]).filter((id) => !ids || ids.has(id)) });
  }
  const out: ShareVerdict = { judgeVersion: v.judgeVersion, kind: v.kind, blockers: v.blockers, majors: v.majors, findings, at: v.at };
  if (v.kind === 'mission') {
    if (!isCount(v.score) || v.score > 100 || typeof v.status !== 'string' || !VERDICTS.has(v.status) || typeof v.seal !== 'boolean') return null;
    out.score = v.score;
    out.status = v.status as Verdict;
    out.seal = v.seal;
  }
  return out;
}

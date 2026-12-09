import { describe, expect, it } from 'vitest';
import { JUDGE_VERSION, MISSION_FIXTURES, type ArchitectureGraph, type JudgeInput, type Locale } from '@sdq/shared';
import { judgeStructuralOnly } from './dual-judge';

const input = (problemId: string, graph: ArchitectureGraph, locale: Locale = 'pt-BR'): JudgeInput => ({
  problemId,
  requirements: { functional: [], nonFunctional: [] },
  graph,
  mode: 'study',
  locale,
});
const fixture = (key: string): ArchitectureGraph => structuredClone(MISSION_FIXTURES[key]!);

describe('juiz v2 no resultado (AD-129)', () => {
  it('todo resultado traz a versão do juiz', () => {
    expect(judgeStructuralOnly(input('url-shortener', fixture('url-shortener/great'))).judgeVersion).toBe(JUDGE_VERSION);
    expect(judgeStructuralOnly(input('zoom-conference', { nodes: [], edges: [] })).judgeVersion).toBe(JUDGE_VERSION);
  });

  it('só diz que cumpre tudo quando nenhuma meta falta', () => {
    const great = judgeStructuralOnly(input('url-shortener', fixture('url-shortener/great')));
    expect(great.verdict).toBe('PASS');
    expect(great.summary).toMatch(/cumpre todas as metas/);
  });

  it.each(['pt-BR', 'en'] as const)('com meta aberta o resumo nomeia a meta e nunca diz "atende"/"meets" (%s)', (locale) => {
    const ok = judgeStructuralOnly(input('rate-limiter', fixture('rate-limiter/ok'), locale));
    expect(ok.verdict).not.toBe('PASS');
    expect(ok.summary).not.toMatch(/atende|meets|cumpre todas|every goal/);
    expect(ok.summary).toMatch(locale === 'en' ? /still open/ : /ainda falta/);
  });

  it('sem setas: FAIL e o primeiro passo fala do caminho, não de peça', () => {
    const g = fixture('url-shortener/great');
    g.edges = [];
    const r = judgeStructuralOnly(input('url-shortener', g));
    expect(r.verdict).toBe('FAIL');
    expect(r.structuralCodes).toContain('NO_SINK');
    expect(r.summary).toMatch(/Metas abertas/);
  });
});

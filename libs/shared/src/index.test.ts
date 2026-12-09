import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph, ComponentType, Problem, ProblemCopy } from '@sdq/shared';
import { validateGraph } from '@sdq/shared';

describe('@sdq/shared public API', () => {
  it('exports ArchitectureGraph, ComponentType, and Problem types at package boundary', () => {
    const graph: ArchitectureGraph = {
      nodes: [
        {
          id: 'n1',
          type: 'cdn' satisfies ComponentType,
          label: 'CDN',
          position: { x: 0, y: 0, z: 0 },
        },
      ],
      edges: [],
    };

    const copy: ProblemCopy = {
      title: 'URL Shortener',
      description: 'Design a URL shortener',
      constraints: ['Unique short codes'],
      suggestedRequirements: {
        functional: ['User can shorten a URL'],
        nonFunctional: ['Redirect under 100ms'],
      },
    };
    const problem: Problem = {
      id: 'url-shortener',
      company: 'Encurta',
      difficulty: 'easy',
      metrics: { rps: 1000 },
      tags: ['cache'],
      ...copy,
      estimatedMinutes: { study: 20 },
      rubric: {
        expectedComponents: ['app_server'],
        criticalPatterns: ['Cache read path'],
        commonMistakes: ['No cache'],
      },
      copy: { en: copy, 'pt-BR': copy },
    };

    expect(validateGraph(graph).valid).toBe(true);
    expect(problem.difficulty).toBe('easy');
    expect(graph.nodes[0]?.type).toBe('cdn');
  });
});

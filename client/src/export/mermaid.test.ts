import { describe, expect, it } from 'vitest';
import type { ArchitectureGraph } from '@sdq/shared';
import { graphToMermaid } from './mermaid';

const graph: ArchitectureGraph = {
  nodes: [
    { id: 'app-1', type: 'app_server', label: 'App Server', position: { x: 600, y: 0 }, replicas: 2 },
    { id: 'c', type: 'client_web', label: 'Web', position: { x: 0, y: 0 } },
    { id: 'rl', type: 'rate_limiter', label: 'Portão "A"', position: { x: 300, y: 0 } },
  ],
  edges: [
    { id: 'e1', from: 'c', to: 'rl', direction: 'forward', label: 'REQ' },
    { id: 'e2', from: 'rl', to: 'app-1', direction: 'bidirectional' },
    { id: 'e3', from: 'rl', to: 'ghost', direction: 'forward' },
  ],
};

describe('graphToMermaid', () => {
  it('gera um flowchart da esquerda pra direita, com tipo, réplicas e rótulo das arestas', () => {
    const out = graphToMermaid(graph);
    expect(out.split('\n')[0]).toBe('flowchart LR');
    expect(out).toContain('c["Web<br/>Web Browser"]');
    expect(out).toContain('app_1["App Server ×2"]');
    expect(out).toContain('rl["Portão #quot;A#quot;<br/>Rate Limiter"]');
    expect(out).toContain('c -->|REQ| rl');
    expect(out).toContain('rl <--> app_1');
    expect(out).not.toContain('ghost');
    expect(out.indexOf('c["')).toBeLessThan(out.indexOf('rl["'));
  });

  it('desenho vazio vira só o cabeçalho', () => {
    expect(graphToMermaid({ nodes: [], edges: [] })).toBe('flowchart LR\n');
  });
});

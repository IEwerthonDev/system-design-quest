import { describe, expect, it } from 'vitest';
import { buildMentorPrompt, mentorNodeNames } from './mentor-prompt';
import { analyzeTopology } from '../index';
import type { ArchitectureGraph } from '../schema/architecture-graph';

const graph: ArchitectureGraph = {
  nodes: [
    { id: 'node-1', type: 'client_web', label: 'Web Client', position: { x: 0, y: 0, z: 0 } },
    { id: 'node-2', type: 'app_server', label: 'App Server', position: { x: 1, y: 0, z: 0 } },
    { id: 'node-3', type: 'app_server', label: 'App Server', position: { x: 2, y: 0, z: 0 } },
    { id: 'node-4', type: 'sql_db', label: '', position: { x: 3, y: 0, z: 0 } },
  ],
  edges: [
    { id: 'e1', from: 'node-1', to: 'node-2', direction: 'forward' },
    { id: 'e2', from: 'node-2', to: 'node-4', direction: 'forward' },
    { id: 'e3', from: 'node-3', to: 'node-4', direction: 'forward' },
  ],
};

describe('mentor prompt uses readable component names, never internal ids', () => {
  it('names are unique and fall back to the catalog name', () => {
    const names = mentorNodeNames(graph);
    expect(names.get('node-2')).toBe('App Server');
    expect(names.get('node-3')).toBe('App Server (2)');
    expect(names.get('node-4')).toBe('SQL Database');
  });

  it('no node id appears anywhere in the prompt sent to the provider', () => {
    const prompt = buildMentorPrompt({ action: 'bottlenecks', graph, locale: 'pt-BR' }, analyzeTopology(graph));
    expect(prompt).not.toMatch(/node-\d/);
    expect(prompt).toContain('App Server (2)');
  });
});

describe('mentor prompt with the contract (C6)', () => {
  it('lists the promised requirements and the mission goals', () => {
    const prompt = buildMentorPrompt(
      {
        action: 'hint',
        graph: { nodes: [], edges: [] },
        requirements: [{ text: 'Limit per key', status: 'missing' }],
        goals: [{ title: 'Front door', done: false }],
      },
      [],
    );
    expect(prompt).toContain('Requirements the student promised');
    expect(prompt).toContain('Limit per key');
    expect(prompt).toContain('Mission goals');
  });

  it('lists the classic pitfalls the drawing falls into', () => {
    const prompt = buildMentorPrompt({ action: 'hint', graph: { nodes: [], edges: [] }, pitfalls: ['A cache floating off the request path.'] }, []);
    expect(prompt).toContain('Classic interview pitfalls');
    expect(prompt).toContain('A cache floating off the request path.');
  });
});

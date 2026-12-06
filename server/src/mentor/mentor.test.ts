import { describe, expect, it } from 'vitest';
import { buildMockMentorResult, parseMentorRequestBody } from './mentor-service';
import { handleMentorRequest } from './handle-mentor-request';

describe('mentor', () => {
  it('parses valid mentor body', () => {
    const parsed = parseMentorRequestBody({
      action: 'bottlenecks',
      graph: { nodes: [], edges: [] },
      locale: 'en',
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.input.action).toBe('bottlenecks');
    }
  });

  it('keeps the pitfalls (strings only, capped) and the mock hint names the first one', () => {
    const parsed = parseMentorRequestBody({
      action: 'hint',
      graph: { nodes: [{ id: 'a', type: 'app_server', position: { x: 0, y: 0 } }], edges: [] },
      locale: 'pt-BR',
      pitfalls: ['Cache solto, fora do caminho da requisição.', 42, ...Array.from({ length: 10 }, (_, i) => `p${i}`)],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.input.pitfalls?.[0]).toBe('Cache solto, fora do caminho da requisição.');
    expect(parsed.input.pitfalls!.length).toBeLessThanOrEqual(8);
    expect(buildMockMentorResult(parsed.input).body).toContain('Armadilha clássica neste desenho: Cache solto');
  });

  it('rejects invalid action', () => {
    const parsed = parseMentorRequestBody({
      action: 'dance',
      graph: { nodes: [], edges: [] },
    });
    expect(parsed.ok).toBe(false);
  });

  it('mock mentor returns empty-canvas guidance', () => {
    const result = buildMockMentorResult({
      action: 'evaluate',
      graph: { nodes: [], edges: [] },
      locale: 'en',
    });
    expect(result.title).toMatch(/evaluation/i);
    expect(result.body.toLowerCase()).toContain('empty');
  });

  it('mock bottlenecks includes QUEUE_BACKLOG findings', () => {
    const result = buildMockMentorResult({
      action: 'bottlenecks',
      graph: {
        nodes: [
          {
            id: 'app',
            type: 'app_server',
            label: 'App',
            replicas: 1,
            position: { x: 0, y: 0 },
          },
        ],
        edges: [],
      },
      findings: [
        {
          code: 'BOTTLENECK',
          severity: 'blocker',
          nodeIds: ['app'],
          reasonPt: 'App hot',
          reasonEn: 'App is hot',
        },
        {
          code: 'QUEUE_BACKLOG',
          severity: 'major',
          nodeIds: ['app'],
          reasonPt: 'App em queueing',
          reasonEn: 'App is queueing',
        },
      ],
      locale: 'en',
    });
    expect(result.body).toContain('BOTTLENECK');
    expect(result.body).toContain('QUEUE_BACKLOG');
    expect(result.body).toContain('queueing');
  });
});

describe('mentor postmortem action (F4 AC9)', () => {
  const graph = {
    nodes: [
      { id: 'c', type: 'client_web' as const, label: 'Web', position: { x: 0, y: 0 } },
      { id: 'app', type: 'app_server' as const, label: 'App Server', position: { x: 1, y: 0 } },
    ],
    edges: [{ id: 'e', from: 'c', to: 'app', direction: 'forward' as const }],
  };
  const incident = { seed: 42, eventId: 'instance_crash', targetLabel: 'App Server', grade: 'B', ttdS: 0, ttaS: 4, ttmS: 52, failedRequests: 7420, budgetUsedPct: 61, minAvailability: 97.8, peakP99: 212, durationS: 120 };
  const postmortem = {
    summary: 'Uma réplica do App Server caiu e a disponibilidade ficou abaixo do SLO.',
    impact: '52 segundos, 7.420 requisições com erro',
    timelineNotes: '',
    rootCause: 'Queda de instância no App Server',
    worked: '',
    didNotWork: '',
    actions: [
      { type: 'prevent', text: 'Três réplicas do App Server' },
      { type: 'detect', text: 'Alerta de disponibilidade' },
    ],
    lessons: '',
  };

  it('no LLM key → 200 with the rubric as the mock body', async () => {
    const res = await handleMentorRequest({ body: { action: 'postmortem', graph, locale: 'pt-BR', postmortem, incident }, ip: '10.9.9.1', env: { JUDGE_USE_MOCK: 'true' } });
    expect(res.status).toBe(200);
    const body = res.body as { action: string; body: string };
    expect(body.action).toBe('postmortem');
    expect(body.body).toContain('Rubrica: 100/100');
    expect(body.body).toContain('✓ Causa raiz certa');
  });

  it('invalid sizes or shapes → 400', async () => {
    const tooLong = await handleMentorRequest({ body: { action: 'postmortem', graph, postmortem: { ...postmortem, summary: 'x'.repeat(5000) }, incident }, ip: '10.9.9.2', env: { JUDGE_USE_MOCK: 'true' } });
    expect(tooLong.status).toBe(400);
    const tooMany = await handleMentorRequest({ body: { action: 'postmortem', graph, postmortem: { ...postmortem, actions: Array.from({ length: 13 }, () => ({ type: 'prevent', text: 'a' })) }, incident }, ip: '10.9.9.3', env: { JUDGE_USE_MOCK: 'true' } });
    expect(tooMany.status).toBe(400);
    const noIncident = await handleMentorRequest({ body: { action: 'postmortem', graph, postmortem }, ip: '10.9.9.4', env: { JUDGE_USE_MOCK: 'true' } });
    expect(noIncident.status).toBe(400);
  });
});

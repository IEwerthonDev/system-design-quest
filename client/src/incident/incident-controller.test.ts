import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArchitectureGraph, ComponentNode } from '@sdq/shared';
import { createIncidentController, manualClock } from './incident-controller';
import { mountIncidentPanel, timelineText } from '../ui/incident-panel';
import { setLocale } from '../i18n/locale';
import { mountPhaseNavigation } from '../session/phase-navigation';
import { getGraph, resetSessionStore, setGraph } from '../session/session-store';

const n = (id: string, type: ComponentNode['type'], extra: Partial<ComponentNode> = {}): ComponentNode =>
  ({ id, type, label: id, replicas: 1, position: { x: 0, y: 0 }, ...extra }) as ComponentNode;
const e = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, direction: 'forward' as const });
const design = (app: number): ArchitectureGraph => ({
  nodes: [n('client', 'client_web'), n('lb', 'load_balancer', { replicas: 2 }), n('app', 'app_server', { label: 'App Server', replicas: app }), n('db', 'sql_db', { label: 'Postgres', replicas: 2 })],
  edges: [e('client', 'lb'), e('lb', 'app'), e('app', 'db')],
  simulation: { running: false, speed: 1, traffic: 1, readRatio: 90 },
});

describe('incident controller (F4 AC7)', () => {
  it('runs 130 game seconds on an injected clock, turns chaos on at onset and off at the end', () => {
    const clock = manualClock();
    let graph = design(1);
    const chaos = vi.fn();
    const onEnd = vi.fn();
    const c = createIncidentController({ clock, getGraph: () => graph, getSlo: () => ({ availabilityTarget: 99.9 }), onUpdate: () => undefined, onChaos: chaos, onEnd });
    c.start({ seed: 5, eventId: 'instance_crash' });
    clock.advance(9);
    expect(chaos).not.toHaveBeenCalled();
    clock.advance(1);
    expect(chaos).toHaveBeenLastCalledWith('instance_crash', expect.any(String));
    const prev = graph;
    graph = design(3);
    c.graphChanged(prev, graph);
    expect(c.state()!.timeline.some((x) => x.kind === 'action')).toBe(true);
    const t = performance.now();
    clock.advance(200);
    expect(performance.now() - t).toBeLessThan(1000);
    expect(c.state()!.status).toBe('ended');
    expect(chaos).toHaveBeenLastCalledWith(null, null);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(clock.running()).toBe(false);
  });

  it('pausing stops the game clock', () => {
    const clock = manualClock();
    const c = createIncidentController({ clock, getGraph: () => design(1), getSlo: () => ({}), onUpdate: () => undefined, onChaos: () => undefined, onEnd: () => undefined });
    c.start({ seed: 1 });
    clock.advance(3);
    c.pause();
    clock.advance(10);
    expect(c.state()!.t).toBe(3);
    c.resume();
    clock.advance(2);
    expect(c.state()!.t).toBe(5);
  });
});

describe('incident panel timeline in both locales', () => {
  afterEach(() => setLocale('pt-BR'));
  it('renders i18n keys as text in PT and EN', () => {
    const entry = { t: 12, kind: 'action' as const, textKey: 'incident.tl.replicas', vars: { label: 'App Server', from: 1, to: 3 } };
    setLocale('pt-BR');
    expect(timelineText(entry)).toBe('App Server: réplicas 1 → 3.');
    setLocale('en');
    expect(timelineText(entry)).toBe('App Server: replicas 1 → 3.');
    const alert = { t: 10, kind: 'alert' as const, textKey: 'incident.tl.alertAvailability', vars: { availability: 97.12, target: 99.9 } };
    expect(timelineText(alert)).toBe('Alert: availability 97.12%, below the 99.9% SLO.');
    const panel = mountIncidentPanel({ onStart: vi.fn(), onAck: vi.fn(), onHint: vi.fn(), onEnd: vi.fn(), onPostmortem: vi.fn(), onTogglePause: vi.fn() });
    expect(panel.root.querySelector('[data-testid="incident-start"]')).not.toBeNull();
  });
});

describe('incident in the session (F4 AC6, AC10)', () => {
  let container: HTMLDivElement;
  beforeEach(() => {
    resetSessionStore();
    localStorage.removeItem('sdq-progress');
    container = document.createElement('div');
    document.body.append(container);
  });
  afterEach(() => {
    container.remove();
    localStorage.removeItem('sdq-progress');
    document.querySelectorAll('[data-testid="postmortem-form"]').forEach((x) => x.remove());
  });

  it('the interview mode has no incident entry at all', () => {
    mountPhaseNavigation(container, { problemId: 'url-shortener', mode: 'interview' });
    expect(container.querySelector('[data-testid="incident-setup"]')).toBeNull();
    expect(container.querySelector('[data-testid="canvas-tab-incident"]')).toBeNull();
  });

  it('lab entry starts a drill; quick chaos is locked while it runs; the progress event fires once', () => {
    const clock = manualClock();
    const nav = mountPhaseNavigation(container, { problemId: '__sandbox__', mode: 'sandbox', startIncident: true, incidentClock: clock, incidentSeed: 42 });
    expect(getGraph().nodes.length).toBeGreaterThan(0);
    expect(window.__GAME_STATE__.incident).toMatchObject({ status: 'calm', seed: 42 });
    expect(container.querySelector<HTMLElement>('[data-testid="canvas-tab-incident"]')!.hidden).toBe(false);
    clock.advance(12);
    expect(window.__GAME_STATE__.activeChaosEvent).toBe(window.__GAME_STATE__.incident!.eventId);
    const chips = [...container.querySelectorAll<HTMLButtonElement>('[data-testid^="quick-chaos-"]')].filter((b) => b.tagName === 'BUTTON');
    expect(chips.length).toBeGreaterThan(0);
    expect(chips.every((b) => b.disabled)).toBe(true);
    const before = getGraph();
    setGraph({ ...before, nodes: before.nodes.map((x) => (x.id === 'app' ? { ...x, replicas: 6 } : x)) });
    expect(container.querySelector('[data-testid="incident-timeline"]')!.textContent).toMatch(/réplicas 2 → 6/);
    container.querySelector<HTMLButtonElement>('[data-testid="incident-end"]')!.click();
    expect(window.__GAME_STATE__.incident!.status).toBe('ended');
    expect(window.__GAME_STATE__.activeChaosEvent).toBeNull();
    const form = document.querySelector('[data-testid="postmortem-form"]')!;
    expect(form).toBeTruthy();
    (form.querySelector('[data-testid="postmortem-summary"]') as HTMLTextAreaElement).value = 'x';
    form.querySelector<HTMLButtonElement>('[data-testid="postmortem-submit"]')!.click();
    expect(form.querySelector('[data-testid="postmortem-grade"]')!.textContent).toMatch(/^[SABCD]$/);
    form.querySelector<HTMLButtonElement>('[data-testid="postmortem-done"]')!.click();
    const stored = JSON.parse(localStorage.getItem('sdq-progress')!) as { incidents: Record<string, { xp: number }> };
    expect(Object.keys(stored.incidents)).toHaveLength(1);
    const xp = Object.values(stored.incidents)[0]!.xp;
    container.querySelector<HTMLButtonElement>('[data-testid="incident-postmortem"]')!.click();
    document.querySelector<HTMLButtonElement>('[data-testid="postmortem-close"]')!.click();
    expect(Object.values((JSON.parse(localStorage.getItem('sdq-progress')!) as typeof stored).incidents)[0]!.xp).toBe(xp);
    nav.destroy();
  });
});

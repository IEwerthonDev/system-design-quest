import type { ArchitectureGraph, RunState } from '@sdq/shared';
import type { RogueChange, RogueController } from '../../rogue/rogue-controller';
import { boonLabel, boonLeft, curseLabel, relicLabel } from '../../ui/rogue-format';
import { onRogueCard, ROGUE_CARD_EVENT, type RogueCardEventDetail } from '../../ui/rogue-offer';
import type { FxEvent, FxPoint, WaveBeat, WoundCause } from '../fx-events';

export interface RogueFxOptions {
  controller: RogueController;
  emit(event: FxEvent): void;
  /** Where the wave strip lives (its `data-phase` says when the result is on screen). */
  doc?: Document;
  timer?: { setTimeout(fn: () => void, ms: number): unknown; clearTimeout(handle: unknown): void };
}

const DEFAULT_WAVE_MS = 6000;

const center = (d: RogueCardEventDetail): FxPoint | null => (d.rect && (d.rect.width > 0 || d.rect.height > 0) ? { x: d.rect.left + d.rect.width / 2, y: d.rect.top + d.rect.height / 2 } : null);
const liveCenter = (d: RogueCardEventDetail): FxPoint | null => {
  const r = d.card?.getBoundingClientRect?.();
  return r && (r.width > 0 || r.height > 0) ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : center(d);
};

function nodeLabel(graph: ArchitectureGraph | null, id: string | null): string | null {
  if (!graph || !id) return null;
  return graph.nodes.find((n) => n.id === id)?.label ?? null;
}

/** Every part of the wave damage that took Integrity, biggest first (error budget, p99, cost). */
export function woundCauses(d: { budget: number; p99: number; cost: number }): WoundCause[] {
  const parts: WoundCause[] = [
    { cause: 'errors', damage: d.budget },
    { cause: 'latency', damage: d.p99 },
    { cause: 'cost', damage: d.cost },
  ];
  return parts.filter((p) => p.damage > 0).sort((a, b) => b.damage - a.damage);
}

/** What the run holds on the board right now, as effect events: used on mount (resumed run) and after each change. */
export function runMarks(prev: RunState | null, next: RunState, graph: ArchitectureGraph | null): FxEvent[] {
  const out: FxEvent[] = [];
  const hadCurse = new Map((prev?.curses ?? []).map((c) => [c.curseId, c]));
  const hasCurse = new Map(next.curses.map((c) => [c.curseId, c]));
  for (const [id, c] of hadCurse) if (!hasCurse.has(id)) out.push({ kind: 'rogue.curse.lifted', curseId: id, name: curseLabel(id), target: c.targetNodeId });
  for (const [id, c] of hasCurse) {
    const before = hadCurse.get(id);
    if (before && before.tier === c.tier && before.targetNodeId === c.targetNodeId) continue;
    out.push({ kind: 'rogue.curse.applied', curseId: id, name: curseLabel(id), tier: c.tier, target: c.targetNodeId, targetLabel: nodeLabel(graph, c.targetNodeId) });
  }
  const hadBoon = new Map((prev?.boons ?? []).map((b) => [b.boonId, b]));
  const hasBoon = new Map(next.boons.map((b) => [b.boonId, b]));
  const asNode = (target: string | null): string | null => (target && graph?.nodes.some((n) => n.id === target) ? target : null);
  for (const [id, b] of hadBoon) if (!hasBoon.has(id)) out.push({ kind: 'rogue.boon.expired', boonId: id, name: boonLabel(id), target: asNode(b.target) });
  for (const [id, b] of hasBoon) {
    if (hadBoon.has(id)) continue;
    const target = asNode(b.target);
    out.push({ kind: 'rogue.boon.applied', boonId: id, name: boonLabel(id), rarity: 'rare', target, targetLabel: nodeLabel(graph, target), lasts: boonLeft(b) });
  }
  return out;
}

/** The wave as beats on the board: which node runs hottest in each stretch, and which curses strike. */
export function waveBeats(state: RunState, segments: RunState['rounds'][number]['wave']['segments'], slo: { availability: number; p99Ms: number }): WaveBeat[] {
  const total = Math.max(1, segments[segments.length - 1]?.t1 ?? 60);
  const target = new Map(state.curses.map((c) => [c.curseId as string, c.targetNodeId]));
  return segments.map((seg) => ({
    at: seg.t0 / total,
    nodeId: seg.hottestId,
    pct: seg.hottestPct,
    strikes: seg.active.map((id) => target.get(id) ?? null).filter((id): id is string => id !== null),
    failing: seg.availability < slo.availability || seg.p99 > slo.p99Ms,
  }));
}

/** Translates the run (RunState transitions, offer cards, the wave strip) into `rogue.*` effect events. */
export function mountRogueFx(options: RogueFxOptions): { destroy(): void } {
  const c = options.controller;
  const doc = options.doc ?? document;
  const timer = options.timer ?? { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) };
  const handles = new Set<unknown>();
  const later = (fn: () => void, ms: number): void => {
    const h = timer.setTimeout(() => {
      handles.delete(h);
      fn();
    }, ms);
    handles.add(h);
  };
  let seen: RunState = c.state();
  let waveObserver: MutationObserver | null = null;
  const rarityOf = new Map<string, string>();

  const graphOf = (state: RunState): ArchitectureGraph | null => state.lastGraph ?? c.workingGraph();

  for (const e of runMarks(null, seen, graphOf(seen))) options.emit(e);

  const afterWave = (change: RogueChange, then: () => void): void => {
    const strip = doc.querySelector<HTMLElement>('[data-testid="rogue-wave"]');
    if (!strip || strip.dataset.phase !== 'play' || typeof MutationObserver !== 'function') return then();
    waveObserver?.disconnect();
    const obs = new MutationObserver(() => {
      if (strip.dataset.phase === 'play') return;
      obs.disconnect();
      if (waveObserver === obs) waveObserver = null;
      then();
    });
    obs.observe(strip, { attributes: true, attributeFilter: ['data-phase'] });
    waveObserver = obs;
    void change;
  };

  const onChange = (change: RogueChange): void => {
    const prev = seen;
    const next = change.state;
    seen = next;
    const graph = graphOf(next);
    const settle = (): void => {
      for (const e of runMarks(prev, next, graph)) {
        if (e.kind === 'rogue.boon.applied') e.rarity = rarityOf.get(e.boonId) ?? e.rarity;
        options.emit(e);
      }
      for (const ev of change.events) {
        if (ev.type === 'RelicGained') options.emit({ kind: 'rogue.relic.gained', relicId: ev.relicId, name: relicLabel(ev.relicId) });
        if (ev.type === 'RunBroken') options.emit({ kind: 'rogue.run.broken', score: ev.score });
        if (ev.type === 'RunCompleted') options.emit({ kind: 'rogue.run.victory', score: ev.score });
      }
    };
    if (change.cause !== 'seal') return settle();
    const record = next.rounds[next.rounds.length - 1];
    if (!record) return settle();
    const wave = record.wave;
    const strip = doc.querySelector<HTMLElement>('[data-testid="rogue-wave"]');
    const durationMs = Number.parseFloat(strip?.style.getPropertyValue('--rw-ms') ?? '') || DEFAULT_WAVE_MS;
    const labels = Object.fromEntries((graph?.nodes ?? []).map((n) => [n.id, n.label]));
    options.emit({ kind: 'rogue.wave.started', round: record.round, rps: wave.rps, durationMs, beats: waveBeats(prev, wave.segments, wave.slo), labels });
    afterWave(change, () => {
      if (wave.outcome === 'clean') options.emit({ kind: 'rogue.wave.cleared', round: record.round, points: record.points });
      else {
        const causes = woundCauses(wave.damage);
        /* a node is named only when it really ran out of room and errors or p99 hurt; cost has no culprit on the board */
        const gave = causes.some((x) => x.cause !== 'cost') && wave.peakNodeId !== null && wave.peakPct >= 85;
        options.emit({ kind: 'rogue.wave.wounded', round: record.round, damage: record.damage, causes, absorbed: Math.max(0, wave.damage.total - record.damage), culprit: gave ? wave.peakNodeId : null, culpritLabel: gave ? (nodeLabel(graph, wave.peakNodeId) ?? wave.bottleneckLabel) : null, pct: Math.round(wave.peakPct) });
      }
      settle();
    });
  };

  const unsubscribe = c.subscribe(onChange);
  const offs = [
    onRogueCard(ROGUE_CARD_EVENT.shown, (d) => {
      if (d.id && d.rarity) rarityOf.set(d.id, d.rarity);
      if (d.reducedMotion || d.delayMs <= 0) return options.emit({ kind: 'rogue.card.shown', offer: d.kind, index: d.index, rarity: d.rarity, center: liveCenter(d), delayMs: 0 });
      /* the card is still off its place while it is dealt: read where it landed */
      later(() => options.emit({ kind: 'rogue.card.shown', offer: d.kind, index: d.index, rarity: d.rarity, center: liveCenter(d), delayMs: 0 }), d.delayMs);
    }, doc),
    onRogueCard(ROGUE_CARD_EVENT.selected, (d) => options.emit({ kind: 'rogue.card.selected', offer: d.kind, index: d.index, rarity: d.rarity, center: center(d) }), doc),
    onRogueCard(ROGUE_CARD_EVENT.confirmed, (d) => options.emit({ kind: 'rogue.card.confirmed', offer: d.kind, id: d.id, index: d.index, rarity: d.rarity, center: center(d), delayMs: d.delayMs }), doc),
    onRogueCard(ROGUE_CARD_EVENT.declined, (d) => options.emit({ kind: 'rogue.offer.declined', offer: d.kind }), doc),
  ];

  return {
    destroy() {
      unsubscribe();
      for (const off of offs) off();
      for (const h of handles) timer.clearTimeout(h);
      handles.clear();
      waveObserver?.disconnect();
    },
  };
}

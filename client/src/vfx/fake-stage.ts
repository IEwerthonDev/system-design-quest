import type { FxPoint } from './fx-events';
import type { BoardMark, FxStage, MarkKind, NodeMark, StageAnchor, StageEdge, StageFade, StageMotion, StageNode } from './stage';

export interface FakeStage extends FxStage {
  motions: StageMotion[];
  fades: StageFade[];
  marks: Map<string, NodeMark>;
  boardMarks: Map<string, BoardMark>;
  said: { text: string; tone: string; topic?: string }[];
  retracted: string[];
  frames: number;
  lastSprites: number;
  packets: boolean;
}

/** Stage that only records: tests assert what the player would see, with no DOM and no pixels. */
export function createFakeStage(nodes: StageNode[] = [], edges: StageEdge[] = [], anchors: Partial<Record<StageAnchor, FxPoint>> = {}): FakeStage {
  const stage: FakeStage = {
    motions: [],
    fades: [],
    marks: new Map(),
    boardMarks: new Map(),
    said: [],
    retracted: [],
    frames: 0,
    lastSprites: 0,
    packets: false,
    node: (id) => nodes.find((n) => n.id === id) ?? null,
    nodes: () => nodes,
    edges: () => edges,
    toScreen: (p) => p,
    viewport: () => ({ x: 0, y: 0, w: 1000, h: 600 }),
    anchor: (name) => anchors[name] ?? null,
    setMark(nodeId, kind: MarkKind, mark) {
      if (mark) stage.marks.set(`${nodeId}:${kind}`, mark);
      else stage.marks.delete(`${nodeId}:${kind}`);
    },
    setBoardMark(kind, id, mark) {
      if (mark) stage.boardMarks.set(`${kind}:${id}`, mark);
      else stage.boardMarks.delete(`${kind}:${id}`);
    },
    announce: (text, tone, topic) => void stage.said.push(topic === undefined ? { text, tone } : { text, tone, topic }),
    retract: (text) => void stage.retracted.push(text),
    motion: (m) => void stage.motions.push(m),
    fade: (f) => void stage.fades.push(f),
    setPackets(on) {
      stage.packets = on;
    },
    render(sprites) {
      stage.frames += 1;
      stage.lastSprites = sprites.count;
    },
    setQuality: () => undefined,
  };
  return stage;
}

export function fakeNode(id: string, x: number, extra: Partial<StageNode> = {}): StageNode {
  return { id, label: id.toUpperCase(), rarity: 'normal', school: 'compute', source: false, box: { x, y: 100, w: 200, h: 80 }, ...extra };
}

export function fakeEdge(id: string, from: StageNode, to: StageNode): StageEdge {
  return { id, from: from.id, to: to.id, points: new Float32Array([from.box.x + from.box.w, 140, to.box.x, 140]) };
}

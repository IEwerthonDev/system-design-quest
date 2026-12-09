import type { ArchitectureGraph } from '@sdq/shared';

export const GRAPH_HISTORY_MAX = 50;

export interface GraphHistory<T = ArchitectureGraph> {
  push(graph: T): void;
  undo(): T | null;
  redo(): T | null;
  canUndo(): boolean;
  canRedo(): boolean;
  clear(): void;
}

function cloneGraph<T>(graph: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(graph);
  }
  return JSON.parse(JSON.stringify(graph)) as T;
}

/**
 * Snapshot history for architecture graphs (the canvas keeps the graph and its notes together, AD-126).
 * `push` records a new present state (previous present becomes undoable; redo clears).
 */
export function createGraphHistory<T = ArchitectureGraph>(maxDepth: number = GRAPH_HISTORY_MAX): GraphHistory<T> {
  const past: T[] = [];
  let present: T | null = null;
  const future: T[] = [];

  return {
    push(graph) {
      if (present !== null) {
        past.push(present);
        while (past.length > maxDepth) {
          past.shift();
        }
      }
      present = cloneGraph(graph);
      future.length = 0;
    },
    undo() {
      if (past.length === 0) {
        return null;
      }
      if (present !== null) {
        future.push(present);
      }
      present = past.pop()!;
      return cloneGraph(present);
    },
    redo() {
      if (future.length === 0) {
        return null;
      }
      if (present !== null) {
        past.push(present);
      }
      present = future.pop()!;
      return cloneGraph(present);
    },
    canUndo() {
      return past.length > 0;
    },
    canRedo() {
      return future.length > 0;
    },
    clear() {
      past.length = 0;
      future.length = 0;
      present = null;
    },
  };
}

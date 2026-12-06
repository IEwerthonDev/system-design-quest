import type { ArchitectureGraph } from '@sdq/shared';
import { getGraph, setGraph } from './session/session-store';
import { getGameState } from './test-hook';
import { getActiveCanvas } from './blueprint/blueprint-canvas';

export interface SdqE2eHooks {
  setGraph: (graph: ArchitectureGraph) => void;
  getGraph: () => ArchitectureGraph;
  getGameState: () => ReturnType<typeof getGameState>;
}

declare global {
  interface Window {
    __SDQ_E2E__?: SdqE2eHooks;
  }
}

/** Playwright roda contra o dev server; um build de teste liga com VITE_E2E_HOOKS=true. Produção nunca expõe. */
export function e2eHooksEnabled(env: { DEV?: boolean; VITE_E2E_HOOKS?: string }): boolean {
  return env.DEV === true || env.VITE_E2E_HOOKS === 'true';
}

/** Install browser hooks used by Playwright (DOM + graph). */
export function installE2eHooks(): void {
  window.__SDQ_E2E__ = {
    setGraph: (graph) => {
      const canvas = getActiveCanvas();
      if (canvas) canvas.setGraph(graph);
      else setGraph(graph);
    },
    getGraph,
    getGameState,
  };
}

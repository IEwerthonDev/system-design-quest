import type { RogueController, RogueStart } from '../rogue/rogue-controller';
import { replayStartOf } from '../rogue/rogue-start';
import { loadNickname } from '../storage/nickname';
import { rogueBlessingScreen } from './rogue-boon';
import { rogueCrossroadsScreen } from './rogue-crossroads';
import { renderRogueEnd, type RogueEndDeps } from './rogue-end';
import { isolateModal } from './rogue-interlude';

/**
 * Plug points for the screens between waves (T19 Encruzilhada, T29 Bênção, T21 fim). The session mounts the
 * screen that matches `controller.status()` into `host` and destroys it when the status changes.
 */
export interface RogueScreen {
  destroy(): void;
}

export interface RogueScreenContext {
  controller: RogueController;
  /** Starts another run (end screen). */
  restart(start: RogueStart): void;
  /** Back to the mission board (end screen). */
  exit(): void;
  /** Overrides prefers-reduced-motion for the offer animations (tests). */
  reducedMotion?: () => boolean;
}

export interface RogueScreens {
  crossroads(host: HTMLElement, ctx: RogueScreenContext): RogueScreen;
  blessing(host: HTMLElement, ctx: RogueScreenContext): RogueScreen;
  end(host: HTMLElement, ctx: RogueScreenContext): RogueScreen;
}

/** End of the run (T21 screen, RG-06.4): "Jogar de novo" replays the same seed and mode, "Quadro" goes back to the board. */
export function rogueEndScreen(deps: RogueEndDeps = {}, nickname: () => string | null = safeNickname): RogueScreens['end'] {
  return (host, ctx) => {
    const state = ctx.controller.state();
    const layer = document.createElement('div');
    layer.className = 'sdq-rogue-end-layer';
    layer.setAttribute('data-testid', 'rogue-end-layer');
    layer.style.cssText = 'position:fixed;inset:0;z-index:60;overflow:auto;overscroll-behavior:contain;background:var(--g-abyss)';
    host.append(layer);
    const release = isolateModal(layer);
    const handle = renderRogueEnd(
      layer,
      { state, log: ctx.controller.log(), nickname: nickname() },
      { onPlayAgain: () => ctx.restart(replayStartOf(state, deps.now?.() ?? new Date())), onBoard: () => ctx.exit() },
      deps,
    );
    layer.querySelector<HTMLElement>('#sdq-rend-title')?.setAttribute('tabindex', '-1');
    layer.querySelector<HTMLElement>('#sdq-rend-title')?.focus();
    return {
      destroy() {
        release();
        handle.destroy();
        layer.remove();
      },
    };
  };
}

function safeNickname(): string | null {
  try {
    return loadNickname();
  } catch {
    return null;
  }
}

/** Screens the session uses; swap an entry to plug the real screen in. */
export const ROGUE_SCREENS: RogueScreens = { crossroads: rogueCrossroadsScreen, blessing: rogueBlessingScreen, end: rogueEndScreen() };

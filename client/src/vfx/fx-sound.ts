import { playSound, playTones, type AudioContextLike, type Tone } from '../audio/sound';
import type { FxEvent } from './fx-events';

export interface FxSoundOptions {
  /** The player's "Sons" setting. */
  enabled: () => boolean;
  /** Injected for tests. */
  context?: AudioContextLike | null;
  now?: () => number;
}

const CRACK_GAP_MS = 3000;

const arpeggio = (freqs: number[], step: number, dur: number, gain = 0.06): Tone[] => freqs.map((freq, i) => ({ freq, at: i * step, dur, gain }));

function phrase(e: FxEvent): Tone[] | null {
  switch (e.kind) {
    case 'rogue.card.shown':
      return [{ freq: e.offer === 'curse' ? 196 : 392, dur: 0.05, gain: 0.025, type: 'triangle' }];
    case 'rogue.card.selected':
      return [{ freq: e.offer === 'curse' ? 330 : 660, dur: 0.07, gain: 0.04 }];
    case 'rogue.card.confirmed':
      return e.offer === 'curse' ? arpeggio([147, 98], 0.12, 0.3, 0.07) : arpeggio([440, 660, 880], 0.09, 0.2, 0.05);
    case 'rogue.curse.applied':
      return [
        { freq: 98, dur: 1.2, gain: 0.08 },
        { freq: 147, dur: 1.2, gain: 0.05 },
        { freq: 1400, at: 0.65, dur: 0.03, gain: 0.02, type: 'square' },
        { freq: 1200, at: 0.72, dur: 0.03, gain: 0.02, type: 'square' },
        { freq: 1000, at: 0.79, dur: 0.03, gain: 0.02, type: 'square' },
      ];
    case 'rogue.curse.lifted':
      return arpeggio([392, 523], 0.08, 0.16, 0.04);
    case 'rogue.boon.applied':
      return [
        { freq: 440, dur: 0.18, gain: 0.04 },
        { freq: 660, at: 0.18, dur: 0.18, gain: 0.04 },
        { freq: 880, at: 0.36, dur: 0.3, gain: 0.05 },
        { freq: 1760, at: 0.6, dur: 0.06, gain: 0.03 },
      ];
    case 'rogue.relic.gained':
      /* rings when the orb lands on the relic shelf (recipes: RELIC_DELAY_MS + flight) */
      return arpeggio([784, 1175], 0.1, 0.25, 0.04).map((tone) => ({ ...tone, at: (tone.at ?? 0) + 1.2 }));
    case 'rogue.wave.started':
      return [
        { freq: 60, dur: 0.22, gain: 0.1 },
        { freq: 60, at: 0.34, dur: 0.2, gain: 0.1 },
        { freq: 60, at: 0.58, dur: 0.18, gain: 0.1 },
      ];
    case 'rogue.wave.cleared':
      return arpeggio([523, 659, 784], 0.07, 0.22, 0.05);
    case 'rogue.wave.fixed':
      return arpeggio([440, 659], 0.07, 0.18, 0.04);
    case 'rogue.wave.strike':
      return [{ freq: 90, dur: 0.18, gain: 0.08 }];
    case 'rogue.wave.wounded':
      return arpeggio([220, 196, 147], 0.11, 0.26, 0.06);
    case 'rogue.run.victory':
      return arpeggio([523, 784, 1047], 0.14, 0.4, 0.06);
    case 'rogue.run.broken':
      return [
        { freq: 110, dur: 2, gain: 0.06 },
        { freq: 116, dur: 2, gain: 0.05 },
      ];
    case 'boss.entered':
      return [
        { freq: 55, dur: 0.6, gain: 0.1 },
        { freq: 82, at: 0.2, dur: 0.8, gain: 0.07 },
        { freq: 55, at: 0.9, dur: 0.5, gain: 0.1 },
      ];
    case 'boss.warning':
      return [
        { freq: 880, dur: 0.08, gain: 0.03, type: 'square' },
        { freq: 880, at: 0.2, dur: 0.08, gain: 0.03, type: 'square' },
      ];
    case 'boss.phase':
      return e.index > 0 ? [{ freq: 70, dur: 0.4, gain: 0.09 }] : null;
    case 'boss.slain':
      return arpeggio([392, 523, 659, 784, 1047], 0.1, 0.35, 0.06);
    case 'boss.prevailed':
      return arpeggio([196, 147, 110, 73], 0.14, 0.4, 0.06);
    case 'node.down':
      return arpeggio([220, 150, 80], 0.1, 0.22, 0.06);
    case 'mission.victory':
      return [
        { freq: 131, dur: 1.4, gain: 0.06 },
        ...arpeggio(e.boss ? [392, 523, 659, 784, 1047] : [523, 659, 784, 1047], 0.12, 0.45, 0.06),
        { freq: 1568, at: e.boss ? 0.62 : 0.5, dur: 0.5, gain: 0.03 },
      ];
    case 'mission.loot': {
      const freq = Math.round(587 * 2 ** (Math.min(e.index, 12) / 12));
      const tones: Tone[] = [{ freq, dur: 0.14, gain: 0.04 }];
      if (e.rarity === 'unique' || e.rarity === 'rare') tones.push({ freq: freq * 2, at: 0.08, dur: 0.2, gain: 0.025 });
      return tones;
    }
    case 'progress.levelup':
      return arpeggio([523, 659, 784, 1047], 0.08, 0.2, 0.05);
    case 'progress.achievement':
      return [{ freq: 1318, dur: 0.6, gain: 0.04 }];
    default:
      return null;
  }
}

/**
 * One synthesized sound per effect (VFX.md §2, VFX-14), behind the player's sound setting. Invocação and conexão
 * play the game's `place` / `connect`.
 */
export function createFxSound(options: FxSoundOptions): (event: FxEvent) => void {
  const now = options.now ?? (() => Date.now());
  let lastCrack = -Infinity;
  return (event) => {
    if (!options.enabled()) return;
    const ctx = options.context !== undefined ? { context: options.context } : {};
    if (event.kind === 'node.summoned') return playSound('place', ctx);
    if (event.kind === 'edge.created') return playSound('connect', ctx);
    if (event.kind === 'node.heat') {
      if (event.level !== 'hot' && event.level !== 'saturated') return;
      if (now() - lastCrack < CRACK_GAP_MS) return;
      lastCrack = now();
      return playTones([{ freq: 180, dur: 0.06, gain: 0.05, type: 'square' }], ctx);
    }
    const tones = phrase(event);
    if (tones) playTones(tones, ctx);
  };
}

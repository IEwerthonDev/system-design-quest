import { MQ } from '../ui/breakpoints';

/** Everything animated here is `transform`, `opacity` or `stroke-dashoffset` (VFX.md §1.5). No pulse is faster than 1 Hz. */
export const FX_STYLES = `
  .sdq-fx-world { position: absolute; left: 0; top: 0; width: 0; height: 0; pointer-events: none; z-index: 6; }
  .sdq-fx-world > * { position: absolute; pointer-events: none; }
  .sdq-fx-canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 7; }
  .sdq-fx-screen { position: fixed; inset: 0; pointer-events: none; z-index: 9000; overflow: hidden; contain: strict; }
  .sdq-fx-screen > * { position: absolute; pointer-events: none; }
  .sdq-fx-screen > canvas { inset: 0; width: 100%; height: 100%; }
  .sdq-fx-packets circle[data-edge-id] { display: none; }

  .sdq-fx-status {
    position: absolute; z-index: 19; left: 12px; bottom: 68px; max-width: min(520px, calc(100% - 24px)); box-sizing: border-box;
    display: flex; align-items: flex-start; gap: 8px; padding: 8px 12px; pointer-events: none;
    background: color-mix(in srgb, var(--g-crypt) 94%, transparent); border: 1px solid var(--g-line-rune); border-left: 3px solid var(--g-arcane);
    border-radius: var(--g-r-ctl, 4px); color: var(--g-bone); font: 500 14px/1.35 var(--g-font-body); opacity: 0; transition: opacity 150ms linear;
  }
  .sdq-fx-status[data-on] { opacity: 1; }
  .sdq-fx-status[data-tone="good"] { border-left-color: var(--g-ok); }
  .sdq-fx-status[data-tone="bad"] { border-left-color: var(--g-hot); }
  .sdq-fx-status b { flex: none; font: 700 12px/1.6 var(--g-font-mono); letter-spacing: 0.04em; text-transform: uppercase; color: var(--g-arcane); }
  .sdq-fx-status[data-tone="good"] b { color: var(--g-ok); }
  .sdq-fx-status[data-tone="bad"] b { color: var(--g-hot); }
  @media (max-width: 900px) and (orientation: portrait) { .sdq-fx-status { left: 8px; right: 8px; bottom: 76px; max-width: none; font-size: 13px; } }
  @media ${MQ.landscape} { .sdq-fx-status { bottom: 8px; } }

  .sdq-fx-marks { position: absolute; inset: 0; pointer-events: none; z-index: 3; }
  .sdq-fx-marks > * { position: absolute; }
  .sdq-fx-marks { --fx-k: 1; }
  .sdq-blueprint--far .sdq-fx-marks { --fx-k: 1.7; }

  .sdq-fx-curse { inset: -7px; border: 1.5px dashed var(--g-hot); border-radius: 7px; }
  .sdq-fx-curse__seal {
    position: absolute; left: -13px; top: -13px; width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center;
    background: var(--g-hot-night); border: 1.5px solid var(--g-hot); color: var(--g-hot); font: 700 11px/1 var(--g-font-mono);
    transform: scale(var(--fx-k)); transform-origin: 60% 60%;
  }
  .sdq-fx-curse__seal svg { position: absolute; inset: 3px; width: 22px; height: 22px; opacity: 0.4; }
  .sdq-fx-curse__seal b { position: relative; color: var(--g-bone); }
  .sdq-fx-curse__ring { position: absolute; left: -13px; top: -13px; width: 30px; height: 30px; border-radius: 50%; border: 2px solid var(--g-hot); opacity: 0; }
  .sdq-fx-curse__name {
    position: absolute; left: calc(14px + 10px * var(--fx-k)); bottom: calc(100% + 1px); max-width: calc(100% - 30px); padding: 3px 6px; border-radius: 3px; background: var(--g-hot-night); border: 1px solid var(--g-hot);
    color: var(--g-hot); font: 700 calc(12px * var(--fx-k))/1 var(--g-font-body); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .sdq-fx-boon { inset: -6px; border: 1.5px solid var(--g-unique); border-radius: 7px; }
  .sdq-fx-boon__glow { position: absolute; inset: 0; border-radius: 6px; background: radial-gradient(ellipse at 50% 100%, color-mix(in srgb, var(--g-rare) 34%, transparent), transparent 70%); opacity: 0.75; }
  .sdq-fx-boon__badge {
    position: absolute; right: -11px; top: calc(-12px * var(--fx-k)); height: calc(24px * var(--fx-k)); max-width: calc(100% - 30px); display: inline-flex; align-items: center; gap: 4px; padding: 0 7px 0 5px; border-radius: 12px;
    background: color-mix(in srgb, var(--g-unique) 16%, var(--g-crypt)); border: 1px solid var(--g-unique); color: var(--g-rare); font: 700 calc(12px * var(--fx-k))/1 var(--g-font-body); white-space: nowrap; overflow: hidden;
  }
  .sdq-fx-boon__badge svg { flex: none; width: 14px; height: 14px; }
  .sdq-fx-marks[data-cursed] .sdq-fx-boon__badge { top: auto; bottom: calc(-12px * var(--fx-k)); }

  .sdq-fx-heat { inset: 0; border-radius: inherit; overflow: hidden; }
  .sdq-fx-heat__fill { position: absolute; inset: 0; background: linear-gradient(to top, color-mix(in srgb, var(--g-warn) 16%, transparent), transparent 60%); opacity: var(--fx-heat, 0); transition: opacity 320ms linear; }
  .sdq-fx-heat[data-level="hot"] .sdq-fx-heat__fill, .sdq-fx-heat[data-level="saturated"] .sdq-fx-heat__fill { background: linear-gradient(to top, color-mix(in srgb, var(--g-hot) 16%, transparent), transparent 65%); }
  .sdq-fx-cracks { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
  .sdq-fx-cracks path { fill: none; stroke-linecap: round; stroke-linejoin: round; }
  .sdq-fx-cracks .c-under { stroke: var(--g-abyss); stroke-width: 2.4; opacity: 0.7; }
  .sdq-fx-cracks .c-line { stroke: var(--g-hot); stroke-width: 1.1; opacity: 0.85; }
  .sdq-fx-edge { inset: -2px; border: 2px solid var(--g-hot); border-radius: 6px; }
  .sdq-fx-edge[data-level="warm"] { border-color: var(--g-warn); border-width: 1px; }
  .sdq-fx-flag {
    right: 6px; top: auto; bottom: calc(100% - 6px); padding: 4px 7px; border: 1px solid currentColor; border-radius: var(--g-r-ctl, 4px);
    background: var(--g-hot-night); color: var(--g-hot); font: 700 calc(13px * var(--fx-k))/1 var(--g-font-body); white-space: nowrap;
    max-width: calc(100% + 64px); box-sizing: border-box; display: flex;
  }
  .sdq-fx-flag__word { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .sdq-fx-flag > b { flex: none; font: inherit; }
  .sdq-blueprint--far .sdq-fx-flag__word { display: none; }
  .sdq-fx-marks[data-cursed] .sdq-fx-flag:not(.sdq-fx-flag--wound) { bottom: calc(100% + 5px + 18px * var(--fx-k)); }
  .sdq-fx-flag[data-level="warm"] { color: var(--g-warn); background: var(--g-crypt); }
  .sdq-fx-flag--wound { bottom: auto; top: calc(100% - 6px); }
  /* the drawing runs left to right and the gap before a card belongs to the card before it, so the queue waits under the card */
  .sdq-fx-queue { left: 0; top: calc(100% + 6px); display: flex; align-items: center; gap: 3px; white-space: nowrap; }
  .sdq-fx-queue i { width: 7px; height: 7px; background: var(--g-warn); transform: rotate(45deg); opacity: 0.9; }
  .sdq-fx-queue b { margin-right: 6px; padding: 2px 5px; border-radius: 3px; background: var(--g-crypt); border: 1px solid var(--g-warn); color: var(--g-warn); font: 600 calc(12px * var(--fx-k))/1.2 var(--g-font-mono); }
  .sdq-fx-queue__short, .sdq-blueprint--far .sdq-fx-queue__full, .sdq-blueprint--far .sdq-fx-queue i { display: none; }
  .sdq-blueprint--far .sdq-fx-queue__short { display: inline; }
  @media ${MQ.touch} {
    .sdq-fx-queue { top: calc(100% + 18px); }
    .sdq-blueprint--far .sdq-fx-queue { top: calc(100% + 24px); }
  }
  /* standing phone: the drawing runs top to bottom and the left of a card is the screen edge, so the queue waits on the right */
  @media (max-width: 900px) and (orientation: portrait) {
    .sdq-fx-queue, .sdq-blueprint--far .sdq-fx-queue { left: calc(100% + 10px); top: 50%; transform: translateY(-50%); flex-direction: row-reverse; }
    .sdq-fx-queue b { margin-right: 0; margin-left: 6px; }
  }
  .sdq-fx-down { inset: -1px; border: 1px dashed var(--g-dust); border-radius: 5px; background: color-mix(in srgb, var(--g-abyss) 62%, transparent); }

  .sdq-fx-board { position: absolute; inset: 0; pointer-events: none; z-index: 8; }
  .sdq-fx-board > * { position: absolute; pointer-events: none; }
  .sdq-fx-board__frame { inset: 4px; border-radius: 6px; }
  .sdq-fx-board__frame[data-kind="boon"] { border: 1px solid color-mix(in srgb, var(--g-unique) 70%, transparent); background: radial-gradient(ellipse at 50% 50%, transparent 62%, color-mix(in srgb, var(--g-rare) 12%, transparent)); }
  .sdq-fx-board__frame[data-kind="curse"] { inset: 9px; border: 1px dashed color-mix(in srgb, var(--g-hot) 70%, transparent); }
  .sdq-fx-board__labels { right: 12px; bottom: 68px; display: grid; gap: 4px; justify-items: end; }
  .sdq-fx-board__label { padding: 3px 8px; border-radius: 3px; background: var(--g-crypt); font: 700 12px/1.3 var(--g-font-body); white-space: nowrap; }
  .sdq-fx-board__label[data-kind="boon"] { border: 1px solid var(--g-unique); color: var(--g-rare); }
  .sdq-fx-board__label[data-kind="curse"] { border: 1px solid var(--g-hot); color: var(--g-hot); }
  @media (max-width: 900px) and (orientation: portrait) { .sdq-fx-board__labels { bottom: auto; top: 8px; right: 8px; } }
  .sdq-blueprint-host[data-fx-ended="broken"] .sdq-blueprint-world { filter: grayscale(1) brightness(0.55); }

  .sdq-fx-ring { border-radius: 50%; border: 1.5px solid var(--fx-c, var(--g-arcane-hi)); opacity: 0; }
  .sdq-fx-summon { overflow: visible; color: var(--fx-c, var(--g-normal)); }
  .sdq-fx-thread { overflow: visible; left: 0; top: 0; width: 1px; height: 1px; }
  .sdq-fx-thread path { fill: none; stroke: var(--g-arcane-hi); stroke-width: 2.5; stroke-linecap: round; }
  .sdq-fx-shard { background: var(--g-crypt); border: 1px solid var(--g-line-rune); opacity: 0; }
  .sdq-fx-seal { width: 76px; height: 76px; margin: -38px 0 0 -38px; border-radius: 50%; display: grid; place-items: center; background: var(--g-hot-night); border: 2px solid var(--g-hot); color: var(--g-hot); opacity: 0; }
  .sdq-fx-seal svg { position: absolute; inset: 8px; width: 60px; height: 60px; opacity: 0.45; }
  .sdq-fx-seal b { position: relative; font: 700 22px/1 var(--g-font-mono); color: var(--g-bone); }
  .sdq-fx-seal[data-offer="boon"] { background: color-mix(in srgb, var(--g-unique) 22%, var(--g-crypt)); border-color: var(--g-unique); color: var(--g-rare); }
  .sdq-fx-orb { width: 34px; height: 34px; margin: -17px 0 0 -17px; border-radius: 50%; background: radial-gradient(circle, white 0 12%, var(--fx-c, var(--g-rare)) 34%, transparent 70%); opacity: 0; }
  .sdq-fx-glint { border: 2px solid var(--fx-c, var(--g-arcane-hi)); border-radius: 10px; opacity: 0; }
  .sdq-fx-vignette { opacity: 0; background: radial-gradient(ellipse at 50% 50%, transparent 52%, color-mix(in srgb, var(--g-abyss) 92%, transparent)); }
  .sdq-fx-vignette[data-tone="hot"] { background: radial-gradient(ellipse at 50% 50%, transparent 55%, color-mix(in srgb, var(--g-abyss) 85%, transparent) 88%, color-mix(in srgb, var(--g-hot) 35%, color-mix(in srgb, var(--g-abyss) 90%, transparent))); }
  .sdq-fx-sweep { top: 0; bottom: 0; width: 34%; background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--g-arcane-hi) 18%, transparent) 60%, color-mix(in srgb, var(--g-arcane-hi) 30%, transparent) 96%, transparent); opacity: 0; }
  .sdq-fx-float { margin: -10px 0 0 0; font: 700 18px/1 var(--g-font-mono); white-space: nowrap; opacity: 0; text-shadow: 0 1px 0 var(--g-abyss); }
  .sdq-fx-rays { position: absolute; left: 50%; top: 50%; width: 320px; height: 320px; margin: -160px 0 0 -160px; border-radius: 50%; z-index: -1; pointer-events: none;
    background: repeating-conic-gradient(color-mix(in srgb, var(--g-unique) 22%, transparent) 0 6deg, transparent 6deg 18deg);
    -webkit-mask-image: radial-gradient(circle, black 18%, transparent 68%); mask-image: radial-gradient(circle, black 18%, transparent 68%); opacity: 0.8; }

  @media (prefers-reduced-motion: no-preference) {
    html:not([data-reduce-motion]) .sdq-fx-curse__ring { animation: sdq-fx-curse-ring 1.9s cubic-bezier(.22,1,.36,1) infinite; }
    html:not([data-reduce-motion]) .sdq-fx-curse { animation: sdq-fx-breathe 1.9s ease-in-out infinite; }
    html:not([data-reduce-motion]) .sdq-fx-boon__glow { animation: sdq-fx-breathe 2.8s ease-in-out infinite; }
    html:not([data-reduce-motion]) .sdq-fx-board__frame { animation: sdq-fx-breathe 3.2s ease-in-out infinite; }
    html:not([data-reduce-motion]) .sdq-fx-rays { animation: sdq-fx-spin 24s linear infinite; }
  }
  @keyframes sdq-fx-curse-ring { 0% { transform: scale(1); opacity: 0.75; } 70%, 100% { transform: scale(2.3); opacity: 0; } }
  @keyframes sdq-fx-breathe { 0%, 100% { opacity: 1; } 50% { opacity: 0.55; } }
  @keyframes sdq-fx-spin { to { transform: rotate(360deg); } }
`;

/** Choice made in Configurações when the system does not ask for reduced motion: CSS animations and transitions stop. */
export const REDUCE_MOTION_CSS = `
  html[data-reduce-motion] *, html[data-reduce-motion] *::before, html[data-reduce-motion] *::after {
    animation-duration: 0.01ms !important; animation-delay: 0s !important; animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important; transition-delay: 0s !important; scroll-behavior: auto !important;
  }
`;

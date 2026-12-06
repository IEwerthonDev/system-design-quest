import { MQ } from './breakpoints';

/**
 * Styles of the offer between waves: the Encruzilhada and the Bênção as cards over the canvas. The board stays
 * visible behind a dimmed, blurred veil; the frame colour comes from the kind (curse = blood, Bênção = gold).
 * Motion only on transform/opacity; reduced motion keeps short fades.
 */
export const INTERLUDE_CSS = `
  .sdq-ri { --frame: var(--g-hot); --frame-night: var(--g-hot-night); --frame-ink: var(--g-ink); --stagger: 90ms; position: fixed; inset: 0; z-index: 60; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; color: var(--g-bone); font: 15px/1.45 var(--g-font-body); isolation: isolate; }
  .sdq-ri[data-kind="blessing"] { --frame: var(--g-unique); --frame-night: color-mix(in srgb, var(--g-unique) 13%, var(--g-crypt)); --stagger: 70ms; }
  .sdq-ri * { box-sizing: border-box; }
  .sdq-ri h1, .sdq-ri h2, .sdq-ri p, .sdq-ri ol, .sdq-ri dl, .sdq-ri dd { margin: 0; }
  .sdq-ri__veil { position: absolute; inset: 0; z-index: -1; background: color-mix(in srgb, var(--g-abyss) 92%, transparent); }
  @supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
    .sdq-ri__veil { background: color-mix(in srgb, var(--g-abyss) 72%, transparent); -webkit-backdrop-filter: blur(5px) saturate(0.6); backdrop-filter: blur(5px) saturate(0.6); }
    .sdq-ri[data-kind="blessing"] .sdq-ri__veil { background: color-mix(in srgb, var(--g-abyss) 62%, transparent); -webkit-backdrop-filter: blur(3px) saturate(0.75); backdrop-filter: blur(3px) saturate(0.75); }
  }

  .sdq-ri__bar { display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 0 20px; background: color-mix(in srgb, var(--g-crypt) 86%, transparent); border-bottom: 1px solid var(--g-line-iron); }
  .sdq-ri__bar-title { min-width: 0; flex: 1; }
  .sdq-ri__bar-title b { display: block; font: 700 16px/1.15 var(--g-font-body); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sdq-ri__bar-title small { font: 500 13px var(--g-font-body); color: var(--g-dust); }
  .sdq-ri__hud { display: flex; align-items: center; gap: 20px; }
  .sdq-ri__hud-item { display: grid; gap: 3px; min-width: 120px; }
  .sdq-ri__hud-k { display: flex; justify-content: space-between; gap: 8px; font: 500 13px var(--g-font-body); color: var(--g-dust); white-space: nowrap; }
  .sdq-ri__hud-k b { font: 600 13px var(--g-font-mono); color: var(--g-bone); font-variant-numeric: tabular-nums; }
  .sdq-ri__meter { height: 4px; background: var(--g-stone-hi); border-radius: 2px; overflow: hidden; }
  .sdq-ri__meter span { display: block; height: 100%; background: var(--c, var(--g-ok)); }

  .sdq-ri__scroll { overflow: auto; overscroll-behavior: contain; }
  .sdq-ri__main { width: min(1240px, 100% - 48px); min-height: 100%; margin: 0 auto; padding: 22px 0 18px; display: grid; gap: 14px; align-content: center; }
  .sdq-ri__intro { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px 32px; align-items: end; }
  .sdq-ri__intro h1 { font: 700 38px/1.05 var(--g-font-display); }
  .sdq-ri__intro h1:focus, .sdq-ri__intro h1:focus-visible { outline: none; box-shadow: none; }
  .sdq-ri__lead { font-size: 16px; color: var(--g-ash); max-width: 72ch; }
  .sdq-ri__sublead { font-size: 15px; color: var(--g-dust); max-width: 72ch; margin-top: 2px !important; }
  .sdq-ri__active { display: flex; flex-wrap: wrap; gap: 6px 8px; align-items: center; justify-content: flex-end; font-size: 14px; color: var(--g-dust); max-width: 520px; }
  .sdq-ri__chip { display: inline-flex; align-items: center; gap: 6px; min-height: 30px; padding: 2px 10px 2px 8px; border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); background: var(--g-crypt); color: var(--g-bone); font-size: 14px; white-space: nowrap; }
  .sdq-ri__chip svg { width: 16px; height: 16px; color: var(--g-hot); flex: none; }
  .sdq-ri__chip[data-kind="boon"] svg { color: var(--g-unique); }

  .sdq-ri__cards { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; padding-top: 14px; align-items: stretch; }
  .sdq-ri__cards[data-count="2"] { grid-template-columns: repeat(2, minmax(0, 400px)); justify-content: center; }
  .sdq-ri__cards[data-count="1"] { grid-template-columns: minmax(0, 440px); justify-content: center; }
  .sdq-ri__dots { display: none; justify-content: center; gap: 4px; }
  .sdq-ri__dots button { width: 24px; height: 24px; padding: 0; border: 0; background: none; display: grid; place-items: center; cursor: pointer; }
  .sdq-ri__dots button::before { content: ''; width: 8px; height: 8px; transform: rotate(45deg); border: 1px solid var(--g-line-rune); }
  .sdq-ri__dots button[data-on]::before { background: var(--g-bone); border-color: var(--g-bone); }
  .sdq-ri__dots button[data-picked]::before { border-color: var(--frame); box-shadow: 0 0 0 2px color-mix(in srgb, var(--frame) 45%, transparent); }
  .sdq-ri__after { display: grid; gap: 10px; }
  .sdq-ri__note { font-size: 14px; color: var(--g-ash); text-align: center; }
  .sdq-ri__note:empty { display: none; }

  .sdq-rc { --rc: var(--g-normal); position: relative; display: flex; flex-direction: column; gap: 10px; padding: 0 16px 14px; min-width: 0; background: var(--g-crypt); border: 1px solid color-mix(in srgb, var(--frame) 38%, var(--g-line-iron)); border-radius: var(--g-r-panel); box-shadow: var(--g-float); cursor: pointer; text-align: left; transition: transform 240ms var(--g-ease), opacity 200ms ease-out; }
  .sdq-rc::before { content: ''; position: absolute; inset: 5px; border: 1px solid color-mix(in srgb, var(--frame) 14%, transparent); border-radius: 2px; pointer-events: none; }
  .sdq-rc::after { content: ''; position: absolute; top: -6px; left: 50%; width: 10px; height: 10px; margin-left: -5px; transform: rotate(45deg); background: var(--g-crypt); border: 1px solid var(--frame); }
  .sdq-rc[data-rarity="magic"] { --rc: var(--g-magic); }
  .sdq-rc[data-rarity="rare"] { --rc: var(--g-rare); }
  .sdq-rc[data-rarity="unique"], .sdq-rc[data-rarity="legendary"] { --rc: var(--g-unique); }
  .sdq-rc:focus-visible { outline: 2px solid transparent; box-shadow: var(--g-focus), var(--g-float); }
  @media (hover: hover) { .sdq-rc:hover { transform: translateY(-6px); border-color: color-mix(in srgb, var(--frame) 70%, var(--g-line-iron)); } }
  .sdq-rc:focus-visible { transform: translateY(-6px); }
  .sdq-rc[aria-checked="true"] { transform: translateY(-10px); border-color: var(--frame); box-shadow: 0 0 0 1px var(--frame), var(--g-float); }
  .sdq-rc[aria-checked="true"]:focus-visible { box-shadow: 0 0 0 1px var(--frame), var(--g-focus), var(--g-float); }
  .sdq-ri__cards[data-picked] .sdq-rc[aria-checked="false"] { opacity: 0.66; }
  .sdq-ri__cards[data-picked] .sdq-rc[aria-checked="false"]:hover, .sdq-ri__cards[data-picked] .sdq-rc[aria-checked="false"]:focus-visible { opacity: 1; }
  .sdq-rc__picked { display: none; position: absolute; top: -13px; right: 14px; z-index: 1; align-items: center; gap: 4px; padding: 3px 8px; font: 700 13px var(--g-font-body); color: var(--frame-ink); background: var(--frame); border-radius: var(--g-r-ctl); }
  .sdq-rc__picked svg { width: 16px; height: 16px; }
  .sdq-rc[aria-checked="true"] .sdq-rc__picked { display: inline-flex; }

  .sdq-rc__head { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 12px; align-items: center; margin: 0 -16px; padding: 18px 16px 12px; background: var(--frame-night); border-bottom: 1px solid color-mix(in srgb, var(--frame) 28%, transparent); border-radius: var(--g-r-panel) var(--g-r-panel) 0 0; }
  .sdq-rc__sigil { grid-row: span 2; width: 46px; height: 46px; display: grid; place-items: center; border-radius: 50%; background: var(--g-abyss); border: 1px solid color-mix(in srgb, var(--rc) 60%, transparent); color: var(--rc); }
  .sdq-rc__sigil svg { width: 26px; height: 26px; }
  .sdq-rc__name { font: 700 21px/1.15 var(--g-font-body); color: var(--rc); text-wrap: balance; }
  .sdq-rc__meta { font: 500 13px/1.3 var(--g-font-body); color: var(--g-ash); }
  .sdq-ri-rar { display: inline-flex; align-items: center; gap: 3px; color: var(--rc, var(--g-normal)); }
  .sdq-ri-rar__icon { width: 14px; height: 14px; flex: none; }
  .sdq-rc__row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font: 500 14px var(--g-font-body); color: var(--g-ash); }
  .sdq-rc__pips { display: inline-flex; gap: 4px; }
  .sdq-rc__pips i { width: 9px; height: 9px; transform: rotate(45deg); border: 1px solid var(--g-line-rune); }
  .sdq-rc__pips i.on { background: var(--g-hot); border-color: var(--g-hot); }
  .sdq-rc__waves { display: inline-flex; gap: 3px; }
  .sdq-rc__waves i { min-width: 20px; height: 20px; padding: 0 3px; display: inline-grid; place-items: center; font: 600 12px var(--g-font-mono); font-style: normal; color: var(--g-dust); border: 1px solid var(--g-line-iron); border-radius: 3px; }
  .sdq-rc__waves i.on { color: var(--g-ink); background: var(--g-unique); border-color: var(--g-unique); }
  .sdq-rc__target { margin-left: auto; font: 500 13px var(--g-font-mono); color: var(--g-ash); white-space: nowrap; }

  .sdq-rc__body { display: grid; gap: 6px; align-content: start; }
  .sdq-rc__hits { display: flex; align-items: baseline; gap: 8px; font: 500 13px/1.2 var(--g-font-body); color: var(--g-dust); }
  .sdq-rc__hits b { padding: 1px 6px; border: 1px solid color-mix(in srgb, var(--frame) 55%, transparent); border-radius: var(--g-r-ctl); font: 600 12px/1.3 var(--g-font-mono); color: var(--g-bone); }
  .sdq-rc__effect { font-size: 16px; line-height: 1.42; color: var(--g-bone); }
  .sdq-rc__impact { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 10px; align-items: start; padding: 9px 12px; border-radius: var(--g-r-panel); background: var(--g-stone); }
  .sdq-rc__impact svg { width: 20px; height: 20px; margin-top: 1px; color: var(--g-ok); }
  .sdq-rc__impact b { font-weight: 700; font-size: 15px; color: var(--g-ok); }
  .sdq-rc__impact span { grid-column: 2; font-size: 14px; color: var(--g-ash); }
  .sdq-rc__impact[data-state="hot"] { background: var(--g-hot-night); }
  .sdq-rc__impact[data-state="hot"] svg, .sdq-rc__impact[data-state="hot"] b { color: var(--g-hot); }
  .sdq-rc__impact[data-state="info"] svg, .sdq-rc__impact[data-state="info"] b { color: var(--g-arcane-hi); }
  .sdq-rc__impact .was { color: var(--g-hot); }
  .sdq-rc__real { font-size: 14px; line-height: 1.42; color: var(--g-ash); padding-top: 8px; border-top: 1px dashed var(--g-line-iron); }
  .sdq-rc__real b { display: flex; align-items: center; gap: 7px; font: 700 13px var(--g-font-body); color: var(--g-bone); }
  .sdq-rc__real b::before { content: ''; width: 6px; height: 6px; transform: rotate(45deg); background: var(--frame); flex: none; }
  .sdq-rc__facts { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 3px 12px; font-size: 13px; line-height: 1.35; }
  .sdq-rc__facts dt { color: var(--g-dust); }
  .sdq-rc__facts dd { color: var(--g-ash); }
  .sdq-rc__foot { display: flex; align-items: center; gap: 10px; margin-top: auto; padding-top: 10px; border-top: 1px solid var(--g-line-iron); font-size: 15px; }
  .sdq-rc__foot svg { width: 22px; height: 22px; flex: none; color: var(--g-unique); }
  .sdq-rc__foot-k { color: var(--g-dust); }

  .sdq-ri__more { justify-self: center; width: min(100%, 980px); }
  .sdq-ri__more > summary { list-style: none; cursor: pointer; width: max-content; margin: 0 auto; min-height: 36px; display: flex; align-items: center; gap: 6px; padding: 0 10px; font: 600 14px var(--g-font-body); color: var(--g-ash); border-radius: var(--g-r-ctl); }
  .sdq-ri__more > summary::-webkit-details-marker { display: none; }
  .sdq-ri__more > summary::before { content: ''; width: 7px; height: 7px; border-right: 1.5px solid currentColor; border-bottom: 1.5px solid currentColor; transform: rotate(-45deg); transition: transform 160ms var(--g-ease); }
  .sdq-ri__more[open] > summary::before { transform: rotate(45deg); }
  .sdq-ri__more > summary:hover { color: var(--g-bone); }
  .sdq-ri__more > summary:focus-visible { outline: 2px solid transparent; box-shadow: var(--g-focus); }
  .sdq-ri__track { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 8px 24px; align-items: center; margin-top: 8px; padding: 14px 16px; background: var(--g-crypt); border: 1px solid var(--g-line-iron); border-radius: var(--g-r-panel); }
  .sdq-ri__track h2 { font: 700 16px/1.2 var(--g-font-body); }
  .sdq-ri__track-note { grid-column: 1 / -1; font-size: 14px; color: var(--g-ash); }
  .sdq-ri__rounds { list-style: none; padding: 0; display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 6px; }
  .sdq-ri__rounds li { position: relative; display: grid; gap: 4px; justify-items: center; padding: 8px 0 6px; border: 1px solid var(--g-line-iron); border-radius: var(--g-r-ctl); font: 500 13px var(--g-font-body); color: var(--g-dust); }
  .sdq-ri__rounds li .n { font: 600 13px var(--g-font-mono); color: var(--g-bone); }
  .sdq-ri__rounds li[data-state="clean"] { border-color: color-mix(in srgb, var(--g-ok) 55%, transparent); }
  .sdq-ri__rounds li[data-state="clean"] .w { color: var(--g-ok); }
  .sdq-ri__rounds li[data-state="wounded"] { border-color: color-mix(in srgb, var(--g-hot) 60%, transparent); background: var(--g-hot-night); }
  .sdq-ri__rounds li[data-state="wounded"] .w { color: var(--g-hot); }
  .sdq-ri__rounds li[data-state="next"] { border: 2px solid var(--g-arcane); color: var(--g-bone); }
  .sdq-ri__rounds li[data-cross]::after { content: ''; position: absolute; right: -7px; top: 50%; width: 8px; height: 8px; transform: translate(0, -50%) rotate(45deg); background: var(--g-crypt); border: 1px solid var(--g-arcane); z-index: 1; }
  .sdq-ri__rounds li[data-boon]::before { content: ''; position: absolute; top: -5px; left: 50%; width: 8px; height: 8px; transform: translateX(-50%); border-radius: 50%; background: var(--g-crypt); border: 1px solid var(--g-unique); }

  .sdq-ri__foot { display: flex; align-items: center; gap: 16px; padding: 12px 24px calc(12px + env(safe-area-inset-bottom, 0px)); background: color-mix(in srgb, var(--g-crypt) 92%, transparent); border-top: 1px solid var(--g-line-iron); }
  .sdq-ri__exit { display: flex; align-items: center; gap: 12px; min-width: 0; }
  .sdq-ri__exit p { font-size: 14px; color: var(--g-ash); max-width: 32ch; }
  .sdq-ri__exit p b, .sdq-ri__risk b { color: var(--g-bone); font-family: var(--g-font-mono); font-weight: 600; }
  .sdq-ri .sdq-ri__risk { margin-left: auto; font-size: 14px; color: var(--g-ash); text-align: right; max-width: 42ch; }
  .sdq-ri__btn { min-height: 44px; padding: 0 16px; border-radius: var(--g-r-ctl); border: 1px solid var(--g-line-rune); background: none; color: var(--g-bone); font: 700 15px var(--g-font-body); cursor: pointer; white-space: nowrap; flex: none; }
  .sdq-ri__btn:hover:not(:disabled) { border-color: var(--g-ash); background: var(--g-stone); }
  .sdq-ri__btn:focus-visible { outline: 2px solid transparent; box-shadow: var(--g-focus); }
  .sdq-ri__btn--primary { min-height: 52px; padding: 0 24px; font-size: 17px; background: var(--g-parchment); border-color: var(--g-parchment); color: var(--g-ink); }
  .sdq-ri__btn--primary:hover:not(:disabled) { background: var(--g-parchment-hi); border-color: var(--g-parchment-hi); }
  .sdq-ri__btn:disabled { opacity: 0.55; cursor: not-allowed; }
  .sdq-ri__peek { display: inline-flex; align-items: center; gap: 8px; touch-action: none; user-select: none; -webkit-user-select: none; }
  .sdq-ri__peek svg { width: 18px; height: 18px; flex: none; }
  .sdq-ri__peek[aria-pressed="true"] { border-color: var(--frame); background: var(--g-crypt); }

  .sdq-ri__veil, .sdq-ri__bar, .sdq-ri__scroll, .sdq-ri__foot > * { transition: opacity 180ms var(--g-ease); }
  .sdq-ri[data-peek] { pointer-events: none; }
  body:has(.sdq-ri:not([data-peek])) .sdq-rwave { visibility: hidden; }
  .sdq-ri[data-peek] .sdq-ri__veil, .sdq-ri[data-peek] .sdq-ri__bar, .sdq-ri[data-peek] .sdq-ri__scroll, .sdq-ri[data-peek] .sdq-ri__foot > :not(.sdq-ri__peek) { opacity: 0; }
  .sdq-ri[data-peek] .sdq-ri__foot { background: transparent; border-color: transparent; }
  .sdq-ri[data-peek] .sdq-ri__peek { pointer-events: auto; }
  .sdq-ri[data-leaving] { pointer-events: none; }

  @keyframes sdq-ri-fade { from { opacity: 0; } }
  @keyframes sdq-rc-deal { from { opacity: 0; transform: translateY(44px) scale(0.94); } }
  @media (prefers-reduced-motion: no-preference) {
    .sdq-ri[data-enter] .sdq-ri__veil { animation: sdq-ri-fade 320ms ease-out backwards; }
    .sdq-ri[data-enter] .sdq-ri__intro, .sdq-ri[data-enter] .sdq-ri__bar, .sdq-ri[data-enter] .sdq-ri__foot { animation: sdq-ri-fade 260ms ease-out 80ms backwards; }
    .sdq-ri[data-enter] .sdq-rc { animation: sdq-rc-deal 460ms var(--g-ease) backwards; animation-delay: calc(160ms + var(--i, 0) * var(--stagger)); }
  }
  @media (prefers-reduced-motion: reduce) {
    .sdq-ri[data-enter] .sdq-ri__veil, .sdq-ri[data-enter] .sdq-rc { animation: sdq-ri-fade 150ms linear backwards; }
    .sdq-rc, .sdq-rc:hover, .sdq-rc:focus-visible, .sdq-rc[aria-checked="true"] { transform: none !important; transition: opacity 150ms linear; }
    .sdq-ri__more > summary::before { transition: none; }
  }

  @media (max-width: 1100px) and (min-height: 501px) {
    .sdq-ri__intro { grid-template-columns: minmax(0, 1fr); }
    .sdq-ri__active { justify-content: flex-start; max-width: none; }
    .sdq-ri__cards { gap: 12px; }
    .sdq-rc { padding: 0 12px 12px; gap: 8px; }
    .sdq-rc__head { margin: 0 -12px; padding: 16px 12px 10px; }
    .sdq-rc__name { font-size: 19px; }
    .sdq-rc__effect { font-size: 15px; }
  }
  @media ${MQ.touch} {
    .sdq-ri__bar { padding: 0 12px; gap: 8px; }
    .sdq-ri__hud { gap: 12px; }
    .sdq-ri__hud-item { min-width: 0; }
    .sdq-ri__d-only { display: none !important; }
    .sdq-ri__main { width: calc(100% - 24px); padding: 14px 0 10px; gap: 10px; align-content: start; }
    .sdq-ri__intro h1 { font-size: 30px; }
    .sdq-ri__lead { font-size: 15px; }
    .sdq-ri__track { grid-template-columns: minmax(0, 1fr); padding: 12px; }
    .sdq-ri__rounds { grid-template-columns: repeat(5, minmax(0, 1fr)); row-gap: 10px; }
    .sdq-ri__rounds li[data-cross]:nth-child(5)::after { display: none; }
    .sdq-ri__foot { flex-wrap: wrap; gap: 8px; padding: 10px 12px calc(10px + env(safe-area-inset-bottom, 0px)); }
    .sdq-ri .sdq-ri__risk { display: none; }
    .sdq-ri__exit { order: 2; flex: 1; min-width: 0; }
    .sdq-ri__exit p { font-size: 13px; }
    .sdq-ri__peek { order: 3; }
    .sdq-ri__btn--primary { order: 1; width: 100%; }
  }
  @media (max-width: 720px) and (min-height: 501px) {
    .sdq-ri__lead { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .sdq-ri__intro { order: 0; }
    .sdq-ri__dots { order: 1; margin-bottom: -8px; }
    .sdq-ri__cards { order: 2; }
    .sdq-ri__after { order: 3; }
    .sdq-ri__sublead, .sdq-ri__active { display: none; }
    .sdq-ri__cards, .sdq-ri__cards[data-count="2"], .sdq-ri__cards[data-count="1"] { display: flex; gap: 12px; margin: 0 -12px; padding: 16px 8% 14px; overflow-x: auto; overscroll-behavior-x: contain; scroll-snap-type: x mandatory; scroll-padding: 0 8%; scrollbar-width: none; }
    .sdq-ri__cards::-webkit-scrollbar { display: none; }
    .sdq-rc { flex: 0 0 84%; scroll-snap-align: center; scroll-snap-stop: always; }
    .sdq-ri__cards[data-count="1"] .sdq-rc { flex-basis: 100%; }
    .sdq-ri__dots { display: flex; }
    .sdq-ri__cards[data-count="1"] + .sdq-ri__dots { display: none; }
    .sdq-ri__exit .sdq-ri__btn { padding: 0 12px; }
    .sdq-ri__exit p { display: none; }
  }
  @media ${MQ.landscape} {
    .sdq-ri__bar { min-height: 40px; padding: 0 max(12px, env(safe-area-inset-right)) 0 max(12px, env(safe-area-inset-left)); }
    .sdq-ri__bar-title small { display: none; }
    .sdq-ri__main { width: auto; margin: 0 max(12px, env(safe-area-inset-right)) 0 max(12px, env(safe-area-inset-left)); padding: 6px 0 8px; gap: 4px; }
    .sdq-ri__intro h1 { font-size: 22px; }
    .sdq-ri__lead { font-size: 13px; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; max-width: none; }
    .sdq-ri__sublead, .sdq-ri__active, .sdq-ri__more, .sdq-ri__note, .sdq-ri__dots { display: none; }
    .sdq-ri__cards, .sdq-ri__cards[data-count="2"] { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; padding-top: 10px; }
    .sdq-ri__cards[data-count="2"] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .sdq-rc { padding: 0 10px 8px; gap: 6px; max-height: calc(100dvh - 160px); overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
    .sdq-rc[aria-checked="true"], .sdq-rc:focus-visible, .sdq-rc:hover { transform: translateY(-4px); }
    .sdq-rc::after { display: none; }
    .sdq-rc__head { margin: 0 -10px; padding: 8px 10px 6px; grid-template-columns: minmax(0, 1fr); }
    .sdq-rc__sigil { display: none; }
    .sdq-rc__picked { top: 6px; right: 6px; padding: 2px 6px; font-size: 12px; }
    .sdq-rc__impact span { display: none; }
    .sdq-rc__hits { font-size: 12px; }
    .sdq-rc__name { font-size: 16px; }
    .sdq-rc__meta, .sdq-rc__row { font-size: 12px; }
    .sdq-rc__target { flex-basis: 100%; margin-left: 0; }
    .sdq-rc__effect { font-size: 13px; line-height: 1.35; }
    .sdq-rc__facts { font-size: 12px; gap: 2px 8px; }
    .sdq-rc__impact { padding: 5px 8px; }
    .sdq-rc__impact b { font-size: 13px; }
    .sdq-rc__real { font-size: 12px; line-height: 1.35; }
    .sdq-rc__real b { font-size: 12px; }
    .sdq-rc__foot { padding-top: 6px; font-size: 13px; }
    .sdq-ri__foot { flex-wrap: nowrap; gap: 10px; padding: 6px max(12px, env(safe-area-inset-right)) max(6px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); }
    .sdq-ri__exit { order: 0; flex: 0 1 auto; }
    .sdq-ri__exit p { display: none; }
    .sdq-ri__peek { order: 1; }
    .sdq-ri__btn--primary { order: 2; width: auto; margin-left: auto; min-width: 220px; min-height: 44px; }
  }
`;

import { getLocale, LOCALE_CHANGE_EVENT, setLocale, type Locale } from '../i18n/locale';
import { t } from '../i18n/t';
import { loadPreferences, setSoundEnabled, type UserPreferences } from '../storage/preferences';
import { cvdStatesChoice, effectivePalette, PALETTE_CHANGE_EVENT, setCvdStates, setPalette } from '../theme/palette-preference';
import { PALETTE_IDS, paletteColors, type PaletteId } from '../theme/palettes';
import { fxQualityChoice, isReducedMotion, MOTION_CHANGE_EVENT, setFxQuality, setReduceMotion, type FxQualityChoice } from '../vfx/motion';

export interface SettingsPanelCallbacks {
  onSoundChange?: (preferences: UserPreferences) => void;
  onMotionChange?: (reduce: boolean) => void;
  onLocaleChange?: (locale: Locale) => void;
  storage?: Storage;
  /** When set, the open button is mounted here instead of fixed FAB. */
  anchor?: HTMLElement;
}

export interface SettingsPanel {
  root: HTMLElement;
  open(): void;
  close(): void;
  isOpen(): boolean;
  setVisible(visible: boolean): void;
}

function injectSettingsStyles(): void {
  if (document.getElementById('sdq-settings-styles')) {
    return;
  }
  const style = document.createElement('style');
  style.id = 'sdq-settings-styles';
  style.textContent = `
    .sdq-settings-fab {
      position: fixed;
      top: 12px;
      right: 12px;
      z-index: 60;
      border: 1px solid var(--sdq-hover-bg);
      background: var(--sdq-bg);
      color: var(--sdq-text);
      border-radius: var(--sdq-radius-sm);
      padding: 8px 12px;
      cursor: pointer;
      font: 600 13px var(--sdq-font);
    }
    @media (max-width: 768px) {
      .sdq-settings-fab {
        top: calc(6px + env(safe-area-inset-top, 0px));
        right: 10px;
        padding: 6px 10px;
        font-size: 13px;
        border-radius: var(--sdq-radius);
        border-color: var(--sdq-border-strong);
        background: var(--sdq-bg-elevated);
      }
    }
    .sdq-settings-btn--in-header {
      position: static;
      flex-shrink: 0;
      min-height: 36px;
      padding: 6px 12px;
      border: 1px solid var(--sdq-border);
      background: var(--sdq-bg-elevated);
      color: var(--sdq-text-muted);
      border-radius: var(--sdq-radius-sm);
      font: 500 13px var(--sdq-font);
      cursor: pointer;
      touch-action: manipulation;
    }
    .sdq-settings-btn--in-header:hover {
      color: var(--sdq-text);
      border-color: var(--sdq-border-strong);
    }
    .sdq-settings-panel {
      position: fixed;
      top: 52px;
      right: 12px;
      z-index: 61;
      width: min(320px, calc(100vw - 24px));
      background: var(--sdq-bg);
      border: 1px solid var(--sdq-hover-bg);
      border-radius: var(--sdq-radius);
      padding: 14px;
      color: var(--sdq-text);
      font: 14px system-ui, sans-serif;
      box-shadow: var(--sdq-shadow);
    }
    .sdq-settings-panel--anchored {
      position: absolute;
      top: calc(100% + 8px);
      right: 0;
      left: auto;
    }
    .sdq-settings-panel[hidden] { display: none !important; }
    .sdq-settings-root[hidden] { display: none !important; }
    .sdq-settings-panel h2 {
      margin: 0 0 12px;
      font-size: 15px;
    }
    .sdq-settings-panel__row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 10px;
      min-height: 36px;
    }
    .sdq-settings-panel__row:last-child { margin-bottom: 0; }
    .sdq-settings-panel__row input[type="checkbox"] { width: 20px; height: 20px; flex: none; accent-color: var(--g-arcane); }
    .sdq-settings-panel { max-height: calc(100dvh - 72px); overflow-y: auto; }
    .sdq-settings-palette { border: 0; margin: 0 0 10px; padding: 0; min-width: 0; }
    .sdq-settings-palette legend { padding: 0; margin-bottom: 6px; font-weight: 600; }
    .sdq-settings-palette__grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .sdq-palette-card {
      position: relative; display: grid; gap: 6px; padding: 6px; min-height: 44px; cursor: pointer;
      border: 1px solid var(--g-line-iron); border-radius: var(--g-r-panel); background: var(--g-crypt);
      transition: border-color 150ms var(--g-ease), background-color 150ms var(--g-ease);
    }
    .sdq-palette-card:hover { border-color: var(--g-arcane-hi); background: var(--g-stone-hi); }
    .sdq-palette-card:has(input:checked) { border-color: var(--g-arcane); background: var(--g-arcane-night); }
    .sdq-palette-card:has(input:focus-visible) { box-shadow: var(--g-focus); }
    .sdq-palette-card input { position: absolute; opacity: 0; width: 1px; height: 1px; margin: 0; }
    .sdq-palette-card__name { font: 600 13px var(--g-font-body); color: var(--g-bone); }
    .sdq-palette-card:has(input:checked) .sdq-palette-card__name::after { content: ' ✓'; color: var(--g-arcane); }
    .sdq-palette-sample {
      display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 4px; height: 36px; padding: 5px;
      border-radius: var(--g-r-ctl); background: var(--g-abyss); border: 1px solid var(--g-line-iron);
    }
    .sdq-palette-sample__tile { display: grid; gap: 3px; padding: 3px; height: 100%; box-sizing: border-box; background: var(--g-stone); border: 1px solid var(--g-line-rune); border-radius: 2px; }
    .sdq-palette-sample__text { height: 3px; width: 70%; background: var(--g-bone); border-radius: 1px; }
    .sdq-palette-sample__accent { height: 3px; width: 40%; background: var(--g-arcane); border-radius: 1px; }
    .sdq-palette-sample__states { display: grid; gap: 2px; }
    .sdq-palette-sample__states i { display: block; width: 14px; height: 6px; border-radius: 1px; }
    .sdq-palette-sample__states i:nth-child(1) { background: var(--g-ok); }
    .sdq-palette-sample__states i:nth-child(2) { background: var(--g-warn); }
    .sdq-palette-sample__states i:nth-child(3) { background: var(--g-hot); }
    .sdq-settings-palette__hint { margin: 6px 0 0; }
    @media (prefers-reduced-motion: reduce) { .sdq-palette-card { transition: none; } }
    html[data-reduce-motion] .sdq-palette-card { transition: none; }
    .sdq-settings-panel__text { display: grid; gap: 2px; min-width: 0; }
    .sdq-settings-panel__hint { font-size: 13px; line-height: 1.35; color: var(--sdq-text-muted); }
    .sdq-settings-panel__row select {
      min-height: 36px; padding: 4px 8px; border-radius: var(--sdq-radius-sm); border: 1px solid var(--sdq-border-strong);
      background: var(--sdq-bg-elevated); color: var(--sdq-text); font: 500 14px var(--sdq-font);
    }
  `;
  document.head.appendChild(style);
}

export function mountSettingsPanel(
  parent: HTMLElement,
  callbacks: SettingsPanelCallbacks,
): SettingsPanel {
  injectSettingsStyles();
  const storage = callbacks.storage;
  const inline = Boolean(callbacks.anchor);

  const openBtn = document.createElement('button');
  openBtn.type = 'button';
  openBtn.className = inline ? 'sdq-settings-btn--in-header' : 'sdq-settings-fab';
  openBtn.setAttribute('data-testid', 'settings-open');
  openBtn.textContent = t('settings.title');

  const panel = document.createElement('div');
  panel.className = inline ? 'sdq-settings-panel sdq-settings-panel--anchored' : 'sdq-settings-panel';
  panel.setAttribute('data-testid', 'settings-panel');
  panel.hidden = true;

  const title = document.createElement('h2');
  title.textContent = t('settings.title');

  const soundRow = document.createElement('div');
  soundRow.className = 'sdq-settings-panel__row';
  const soundLabel = document.createElement('label');
  soundLabel.htmlFor = 'sdq-sound-toggle';
  soundLabel.textContent = t('settings.sound');
  const soundToggle = document.createElement('input');
  soundToggle.type = 'checkbox';
  soundToggle.id = 'sdq-sound-toggle';
  soundToggle.setAttribute('data-testid', 'settings-sound-toggle');
  soundToggle.checked = loadPreferences(storage).soundEnabled;
  soundRow.append(soundLabel, soundToggle);

  const motionRow = document.createElement('div');
  motionRow.className = 'sdq-settings-panel__row';
  const motionText = document.createElement('div');
  motionText.className = 'sdq-settings-panel__text';
  const motionLabel = document.createElement('label');
  motionLabel.htmlFor = 'sdq-motion-toggle';
  const motionHint = document.createElement('span');
  motionHint.className = 'sdq-settings-panel__hint';
  motionHint.id = 'sdq-motion-hint';
  motionText.append(motionLabel, motionHint);
  const motionToggle = document.createElement('input');
  motionToggle.type = 'checkbox';
  motionToggle.id = 'sdq-motion-toggle';
  motionToggle.setAttribute('aria-describedby', motionHint.id);
  motionToggle.setAttribute('data-testid', 'settings-motion-toggle');
  motionToggle.checked = isReducedMotion(storage);
  motionRow.append(motionText, motionToggle);

  const fxRow = document.createElement('div');
  fxRow.className = 'sdq-settings-panel__row';
  const fxLabel = document.createElement('label');
  fxLabel.htmlFor = 'sdq-fx-select';
  const fxSelect = document.createElement('select');
  fxSelect.id = 'sdq-fx-select';
  fxSelect.setAttribute('data-testid', 'settings-fx-select');
  const fxOptions = (['auto', 'high', 'medium', 'low', 'off'] as const).map((value) => {
    const option = document.createElement('option');
    option.value = value;
    fxSelect.append(option);
    return option;
  });
  fxSelect.value = fxQualityChoice(storage);
  fxRow.append(fxLabel, fxSelect);

  const localeRow = document.createElement('div');
  localeRow.className = 'sdq-settings-panel__row';
  const localeLabel = document.createElement('label');
  localeLabel.htmlFor = 'sdq-locale-select';
  const localeSelect = document.createElement('select');
  localeSelect.id = 'sdq-locale-select';
  localeSelect.setAttribute('data-testid', 'settings-locale-select');
  for (const [value, name, lang] of [['pt-BR', 'Português (Brasil)', 'pt-BR'], ['en', 'English', 'en']] as const) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = name;
    option.lang = lang;
    localeSelect.append(option);
  }
  const readLocale = (): Locale => {
    try {
      return getLocale(storage);
    } catch {
      return 'pt-BR';
    }
  };
  localeSelect.value = readLocale();
  localeRow.append(localeLabel, localeSelect);

  const paletteGroup = document.createElement('fieldset');
  paletteGroup.className = 'sdq-settings-palette';
  paletteGroup.setAttribute('role', 'radiogroup');
  paletteGroup.setAttribute('data-testid', 'settings-palette');
  const paletteLegend = document.createElement('legend');
  const paletteHint = document.createElement('p');
  paletteHint.className = 'sdq-settings-panel__hint sdq-settings-palette__hint';
  paletteHint.id = 'sdq-palette-hint';
  paletteGroup.setAttribute('aria-describedby', paletteHint.id);
  const paletteGrid = document.createElement('div');
  paletteGrid.className = 'sdq-settings-palette__grid';
  const paletteCards = PALETTE_IDS.map((id) => {
    const card = document.createElement('label');
    card.className = 'sdq-palette-card';
    card.setAttribute('data-palette-option', id);
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'sdq-palette';
    input.value = id;
    input.setAttribute('data-testid', `settings-palette-${id}`);
    const sample = document.createElement('span');
    sample.className = 'sdq-palette-sample';
    sample.setAttribute('aria-hidden', 'true');
    const tile = document.createElement('span');
    tile.className = 'sdq-palette-sample__tile';
    tile.append(Object.assign(document.createElement('span'), { className: 'sdq-palette-sample__text' }), Object.assign(document.createElement('span'), { className: 'sdq-palette-sample__accent' }));
    const states = document.createElement('span');
    states.className = 'sdq-palette-sample__states';
    states.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
    sample.append(tile, states);
    const name = document.createElement('span');
    name.className = 'sdq-palette-card__name';
    card.append(input, sample, name);
    paletteGrid.append(card);
    return { id, input, sample, name };
  });
  paletteGroup.append(paletteLegend, paletteGrid, paletteHint);

  const cvdRow = document.createElement('div');
  cvdRow.className = 'sdq-settings-panel__row';
  const cvdText = document.createElement('div');
  cvdText.className = 'sdq-settings-panel__text';
  const cvdLabel = document.createElement('label');
  cvdLabel.htmlFor = 'sdq-cvd-toggle';
  const cvdHint = document.createElement('span');
  cvdHint.className = 'sdq-settings-panel__hint';
  cvdHint.id = 'sdq-cvd-hint';
  cvdText.append(cvdLabel, cvdHint);
  const cvdToggle = document.createElement('input');
  cvdToggle.type = 'checkbox';
  cvdToggle.id = 'sdq-cvd-toggle';
  cvdToggle.setAttribute('aria-describedby', cvdHint.id);
  cvdToggle.setAttribute('data-testid', 'settings-cvd-toggle');
  cvdRow.append(cvdText, cvdToggle);

  /* Cada amostra pinta com as cores da própria paleta (de palettes.ts), não com as da página. */
  const syncPalette = (): void => {
    const current = effectivePalette(storage);
    const cvd = cvdStatesChoice(storage);
    cvdToggle.checked = cvd;
    for (const card of paletteCards) {
      card.input.checked = card.id === current;
      for (const [token, value] of Object.entries(paletteColors(card.id, cvd))) card.sample.style.setProperty(`--g-${token}`, value);
    }
    paletteHint.textContent = t(`settings.palette.${current}.hint`, undefined, storage);
  };

  const paint = (): void => {
    paletteLegend.textContent = t('settings.palette', undefined, storage);
    for (const card of paletteCards) card.name.textContent = t(`settings.palette.${card.id}`, undefined, storage);
    cvdLabel.textContent = t('settings.cvdStates', undefined, storage);
    cvdHint.textContent = t('settings.cvdStatesHint', undefined, storage);
    syncPalette();
    openBtn.textContent = t('settings.title', undefined, storage);
    title.textContent = t('settings.title', undefined, storage);
    soundLabel.textContent = t('settings.sound', undefined, storage);
    motionLabel.textContent = t('settings.motion', undefined, storage);
    motionHint.textContent = t('settings.motionHint', undefined, storage);
    localeLabel.textContent = t('settings.language', undefined, storage);
    fxLabel.textContent = t('settings.fx', undefined, storage);
    for (const option of fxOptions) option.textContent = t(`settings.fx.${option.value}`, undefined, storage);
    localeSelect.value = readLocale();
  };
  paint();
  const onMotionEvent = (): void => {
    motionToggle.checked = isReducedMotion(storage);
    fxSelect.value = fxQualityChoice(storage);
  };
  const onLocaleEvent = (): void => {
    if (!root.isConnected) {
      window.removeEventListener(LOCALE_CHANGE_EVENT, onLocaleEvent);
      window.removeEventListener(MOTION_CHANGE_EVENT, onMotionEvent);
      window.removeEventListener(PALETTE_CHANGE_EVENT, syncPalette);
      return;
    }
    paint();
  };

  panel.append(title, paletteGroup, cvdRow, soundRow, motionRow, fxRow, localeRow);

  const root = document.createElement('div');
  root.className = 'sdq-settings-root';
  root.setAttribute('data-testid', 'settings-root');
  root.style.position = inline ? 'relative' : '';
  root.append(openBtn, panel);

  if (inline && callbacks.anchor) {
    callbacks.anchor.append(root);
  } else {
    parent.appendChild(root);
  }

  let open = false;

  const setOpen = (next: boolean): void => {
    open = next;
    panel.hidden = !next;
  };

  openBtn.addEventListener('click', () => {
    setOpen(!open);
  });

  soundToggle.addEventListener('change', () => {
    const prefs = setSoundEnabled(soundToggle.checked, storage);
    callbacks.onSoundChange?.(prefs);
  });
  motionToggle.addEventListener('change', () => {
    setReduceMotion(motionToggle.checked, storage);
    callbacks.onMotionChange?.(motionToggle.checked);
  });
  fxSelect.addEventListener('change', () => setFxQuality(fxSelect.value as FxQualityChoice, storage));
  localeSelect.addEventListener('change', () => {
    const next = localeSelect.value as Locale;
    setLocale(next, storage);
    callbacks.onLocaleChange?.(next);
  });
  for (const card of paletteCards) card.input.addEventListener('change', () => card.input.checked && setPalette(card.id as PaletteId, storage));
  cvdToggle.addEventListener('change', () => setCvdStates(cvdToggle.checked, storage));
  window.addEventListener(LOCALE_CHANGE_EVENT, onLocaleEvent);
  window.addEventListener(MOTION_CHANGE_EVENT, onMotionEvent);
  window.addEventListener(PALETTE_CHANGE_EVENT, syncPalette);

  return {
    root,
    open: () => setOpen(true),
    close: () => setOpen(false),
    isOpen: () => open,
    setVisible(visible) {
      root.hidden = !visible;
      if (!visible) {
        setOpen(false);
      }
    },
  };
}

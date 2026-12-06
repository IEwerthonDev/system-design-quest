import { getLocale, LOCALE_CHANGE_EVENT, setLocale, type Locale } from '../i18n/locale';
import { t } from '../i18n/t';
import { loadPreferences, setSoundEnabled, type UserPreferences } from '../storage/preferences';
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
    .sdq-settings-panel__row input[type="checkbox"] { width: 20px; height: 20px; flex: none; accent-color: var(--g-arcane, #c493ea); }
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

  const paint = (): void => {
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
      return;
    }
    paint();
  };

  panel.append(title, soundRow, motionRow, fxRow, localeRow);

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
  window.addEventListener(LOCALE_CHANGE_EVENT, onLocaleEvent);
  window.addEventListener(MOTION_CHANGE_EVENT, onMotionEvent);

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

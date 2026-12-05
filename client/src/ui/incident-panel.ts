import { getChaosEvent, INCIDENT_EVENT_POOL, type ChaosEventId, type IncidentState, type TimelineEntry } from '@sdq/shared';
import { t } from '../i18n/t';
import { getLocale } from '../i18n/locale';
import { uiIcon } from '../theme/runes';
import { availabilityGap, formatAvailability } from './format-availability';

export function formatGameTime(t: number): string {
  const s = Math.max(0, Math.round(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function eventLabel(id: ChaosEventId): string {
  const def = getChaosEvent(id);
  return getLocale() === 'en' ? (def?.labelEn ?? id) : (def?.labelPt ?? id);
}

function num(v: number, digits = 0): string {
  return new Intl.NumberFormat(getLocale() === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v);
}

/** Timeline text at render time, in the active locale (AD-054). */
export function timelineText(entry: TimelineEntry): string {
  const v = entry.vars;
  let text = t(entry.textKey);
  const event = getLocale() === 'en' ? String(v.eventEn ?? '') : String(v.eventPt ?? '');
  const field = typeof v.field === 'string' ? (() => {
    const key = `incident.field.${v.field}`;
    const label = t(key);
    return label === key ? v.field : label;
  })() : '';
  const replacements: Record<string, string> = {
    event,
    target: String(v.target ?? ''),
    label: String(v.label ?? ''),
    from: String(v.from ?? ''),
    to: String(v.to ?? ''),
    field,
    availability: typeof v.availability === 'number' ? num(v.availability, 2) : '',
    target_: '',
    p99: typeof v.p99 === 'number' ? num(v.p99, 0) : '',
    ttm: typeof v.ttm === 'number' ? formatGameTime(v.ttm) : '',
  };
  if (entry.kind === 'alert') replacements.target = typeof v.target === 'number' ? num(v.target, entry.textKey.endsWith('Latency') ? 0 : 1) : String(v.target ?? '');
  for (const [k, val] of Object.entries(replacements)) text = text.split(`{${k}}`).join(val);
  return text;
}

export function severityOf(state: IncidentState): 'SEV-1' | 'SEV-2' | 'SEV-3' {
  const after = state.ticks.filter((k) => k.t >= state.scenario.onsetAt);
  const min = after.length ? Math.min(...after.map((k) => k.availability)) : 100;
  if (min < 95) return 'SEV-1';
  if (min < state.scenario.slo.availabilityTarget) return 'SEV-2';
  return 'SEV-3';
}

export interface IncidentPanelCallbacks {
  onStart(eventId: ChaosEventId | undefined): void;
  onAck(): void;
  onHint(): void;
  onEnd(): void;
  onPostmortem(): void;
  onTogglePause(): void;
}

export interface IncidentPanel {
  root: HTMLElement;
  render(state: IncidentState | null, opts?: { paused?: boolean; canStart?: boolean }): void;
  destroy(): void;
}

function injectStyles(): void {
  if (document.getElementById('sdq-incident-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-incident-styles';
  style.textContent = `
    .sdq-incident { display: grid; gap: 14px; font-family: var(--g-font-body); color: var(--g-bone); }
    .sdq-incident__head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .sdq-incident__head h3 { margin: 0; font: 700 20px var(--g-font-body); }
    .sdq-incident__sev { padding: 2px 8px; border: 1px solid var(--g-hot); border-radius: var(--g-r-ctl); font: 600 13px var(--g-font-mono); color: var(--g-hot); }
    .sdq-incident__sev[data-sev="SEV-3"] { border-color: var(--g-warn); color: var(--g-warn); }
    .sdq-incident__status { margin: 0; font-size: 14px; color: var(--g-ash); }
    .sdq-incident__tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .sdq-incident__tile { padding: 10px 12px; background: var(--g-stone); border-radius: var(--g-r-panel); }
    .sdq-incident__tile span { display: block; font-size: 13px; color: var(--g-ash); }
    .sdq-incident__tile b { display: block; font: 600 22px/1.2 var(--g-font-mono); color: var(--g-bone); font-variant-numeric: tabular-nums; }
    .sdq-incident__tile b[data-bad="true"] { color: var(--g-hot); }
    .sdq-incident__tile small { font: 500 12px var(--g-font-mono); color: var(--g-dust); }
    .sdq-incident__budget { height: 4px; margin-top: 6px; border-radius: 2px; background: var(--g-stone-hi); overflow: hidden; }
    .sdq-incident__budget span { display: block; height: 100%; background: var(--g-warn); }
    .sdq-incident__timeline { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
    .sdq-incident__timeline li { display: grid; grid-template-columns: 16px minmax(0, 1fr); gap: 2px 10px; }
    .sdq-incident__timeline li::before { content: ""; width: 9px; height: 9px; margin-top: 4px; transform: rotate(45deg); border: 1.5px solid var(--g-line-rune); grid-row: span 2; }
    .sdq-incident__timeline li[data-kind="incident"]::before, .sdq-incident__timeline li[data-kind="alert"]::before { border-color: var(--g-hot); }
    .sdq-incident__timeline li[data-kind="action"]::before { border-color: var(--g-arcane); }
    .sdq-incident__timeline li[data-kind="recover"]::before { border-color: var(--g-ok); background: var(--g-ok); }
    .sdq-incident__timeline time { font: 500 12px var(--g-font-mono); color: var(--g-dust); }
    .sdq-incident__timeline p { margin: 0; font-size: 15px; line-height: 1.4; }
    .sdq-incident__actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .sdq-incident__actions .sdq-btn { flex: 1 1 auto; }
    .sdq-incident__seed { margin: 0; font: 500 12px var(--g-font-mono); color: var(--g-dust); }
    .sdq-incident__setup { display: grid; gap: 10px; }
    .sdq-incident__setup label { display: grid; gap: 4px; font-size: 14px; color: var(--g-ash); }
    .sdq-incident__setup select { min-height: var(--g-touch); padding: 0 10px; background: var(--g-stone); color: var(--g-bone); border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); font: 500 15px var(--g-font-body); }
    .sdq-incident__setup p { margin: 0; font-size: 14px; line-height: 1.45; color: var(--g-ash); }
    .sdq-incident-banner { position: fixed; top: calc(var(--cv-top) + var(--cv-hud, 0px)); left: var(--cv-left); right: var(--cv-right); height: var(--cv-incident, 40px); z-index: 13; display: flex; align-items: center; gap: 10px; padding: 0 16px; background: var(--g-hot-night); border-bottom: 1px solid var(--g-hot); color: var(--g-bone); font: 500 15px var(--g-font-body); cursor: pointer; border-left: 0; border-right: 0; border-top: 0; text-align: left; width: auto; }
    .sdq-incident-banner[hidden] { display: none; }
    .sdq-incident-banner svg { width: 18px; height: 18px; color: var(--g-hot); flex: none; }
    .sdq-incident-banner b { font-weight: 700; }
    .sdq-incident-banner__text { flex: 1; min-width: 0; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-height: 1.25; overflow-wrap: anywhere; }
    @media (max-width: 520px) { html.sdq-incident-on { --cv-incident: 56px; } .sdq-incident-banner { font-size: 14px; padding: 0 12px; } }
    .sdq-incident-banner time { font: 600 15px var(--g-font-mono); }
    .sdq-incident-banner[data-status="mitigated"] { background: var(--g-crypt); border-bottom-color: var(--g-ok); }
    .sdq-incident-banner[data-status="mitigated"] svg { color: var(--g-ok); }
    html.sdq-incident-on #blueprint-root { top: calc(var(--cv-top) + var(--cv-hud, 0px) + var(--cv-incident, 40px)) !important; }
    .sdq-node[data-cursed="true"] { box-shadow: 0 0 0 2px var(--g-hot) !important; }
  `;
  document.head.append(style);
}

export function mountIncidentPanel(cb: IncidentPanelCallbacks): IncidentPanel {
  injectStyles();
  const root = document.createElement('section');
  root.className = 'sdq-incident';
  root.setAttribute('data-testid', 'incident-panel');

  const render: IncidentPanel['render'] = (state, opts = {}) => {
    root.replaceChildren();
    if (!state) {
      const setup = document.createElement('div');
      setup.className = 'sdq-incident__setup';
      const h = document.createElement('h3');
      h.textContent = t('incident.title');
      h.style.margin = '0';
      h.style.font = '700 20px var(--g-font-body)';
      const p = document.createElement('p');
      p.textContent = opts.canStart === false ? t('incident.needGraph') : t('incident.startHint');
      const label = document.createElement('label');
      const span = document.createElement('span');
      span.textContent = t('incident.pick');
      const select = document.createElement('select');
      select.setAttribute('data-testid', 'incident-event');
      const random = document.createElement('option');
      random.value = '';
      random.textContent = t('incident.random');
      select.append(random);
      for (const id of INCIDENT_EVENT_POOL) {
        const o = document.createElement('option');
        o.value = id;
        o.textContent = eventLabel(id);
        select.append(o);
      }
      label.append(span, select);
      const start = document.createElement('button');
      start.type = 'button';
      start.className = 'sdq-btn';
      start.setAttribute('data-testid', 'incident-start');
      start.textContent = t('incident.start');
      start.disabled = opts.canStart === false;
      start.addEventListener('click', () => cb.onStart((select.value || undefined) as ChaosEventId | undefined));
      setup.append(h, p, label, start);
      root.append(setup);
      return;
    }
    const sc = state.scenario;
    const head = document.createElement('div');
    head.className = 'sdq-incident__head';
    const h = document.createElement('h3');
    h.textContent = eventLabel(sc.eventId);
    const sev = document.createElement('span');
    sev.className = 'sdq-incident__sev';
    const sevText = severityOf(state);
    sev.dataset.sev = sevText;
    sev.textContent = sevText;
    head.append(h, sev);
    const status = document.createElement('p');
    status.className = 'sdq-incident__status';
    status.setAttribute('data-testid', 'incident-status');
    status.setAttribute('aria-live', 'polite');
    status.textContent =
      state.status === 'calm'
        ? t('incident.calm').replace('{s}', String(sc.onsetAt).padStart(2, '0'))
        : `${t(`incident.status.${state.status}`)} · T+${formatGameTime(Math.max(0, state.t - sc.onsetAt))}`;

    const last = state.ticks.at(-1);
    const tiles = document.createElement('div');
    tiles.className = 'sdq-incident__tiles';
    const tile = (label: string, value: string, small: string, bad: boolean, id: string): HTMLElement => {
      const el = document.createElement('div');
      el.className = 'sdq-incident__tile';
      el.setAttribute('data-testid', `incident-tile-${id}`);
      const s = document.createElement('span');
      s.textContent = label;
      const b = document.createElement('b');
      b.textContent = value;
      b.dataset.bad = String(bad);
      const sm = document.createElement('small');
      sm.textContent = small;
      el.append(s, b, sm);
      return el;
    };
    tiles.append(
      (() => {
        const target = sc.slo.availabilityTarget;
        const f = last ? formatAvailability(last.availability, target) : null;
        const gap = last ? availabilityGap(last.availability, target) : '';
        const sloText = t('incident.slo').replace('{v}', f?.slo ?? `${num(target, 1)}%`);
        return tile(t('incident.availability'), f?.value ?? '—', gap ? `${sloText} · ${gap}` : sloText, !!last && last.availability < target, 'availability');
      })(),
      tile(t('incident.p99'), last ? `${num(last.p99)} ms` : '—', t('incident.slo').replace('{v}', `${num(sc.slo.latencyP99TargetMs)} ms`), !!last && last.p99 > sc.slo.latencyP99TargetMs, 'p99'),
      tile(t('incident.failed'), num(Math.round(state.failedRequests)), t('incident.since').replace('{t}', formatGameTime(sc.onsetAt)), state.failedRequests > 0, 'failed'),
    );
    const budgetPct = state.errorBudgetUsedPct;
    const budgetText = budgetPct > 999 ? '>999%' : `${num(Math.round(budgetPct))}%`;
    const budgetTile = tile(t('incident.errorBudget'), budgetText, '', budgetPct > 100, 'budget');
    budgetTile.querySelector('small')!.remove();
    const bar = document.createElement('div');
    bar.className = 'sdq-incident__budget';
    bar.setAttribute('aria-hidden', 'true');
    const fill = document.createElement('span');
    fill.style.width = `${Math.min(100, state.errorBudgetUsedPct)}%`;
    bar.append(fill);
    budgetTile.append(bar);
    tiles.append(budgetTile);

    const tlTitle = document.createElement('h4');
    tlTitle.textContent = t('incident.timeline');
    tlTitle.style.margin = '0';
    tlTitle.style.font = '700 16px var(--g-font-body)';
    const list = document.createElement('ol');
    list.className = 'sdq-incident__timeline';
    list.setAttribute('data-testid', 'incident-timeline');
    for (const entry of state.timeline) {
      const li = document.createElement('li');
      li.dataset.kind = entry.kind;
      const time = document.createElement('time');
      time.textContent = `T+${formatGameTime(Math.max(0, entry.t - sc.onsetAt))}`;
      const p = document.createElement('p');
      p.textContent = timelineText(entry);
      li.append(time, p);
      list.append(li);
    }

    const actions = document.createElement('div');
    actions.className = 'sdq-incident__actions';
    const btn = (label: string, id: string, onClick: () => void, disabled = false): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sdq-btn';
      b.setAttribute('data-testid', id);
      b.textContent = label;
      b.disabled = disabled;
      b.addEventListener('click', onClick);
      return b;
    };
    if (state.status === 'ended') {
      actions.append(btn(t('incident.writePostmortem'), 'incident-postmortem', cb.onPostmortem));
    } else {
      actions.append(
        btn(state.ackAt != null ? t('incident.acked') : t('incident.ack'), 'incident-ack', cb.onAck, state.ackAt != null || state.alertAt == null),
        btn(t('incident.hint'), 'incident-hint', cb.onHint),
        btn(opts.paused ? t('incident.resume') : t('incident.pause'), 'incident-pause', cb.onTogglePause),
        btn(t('incident.end'), 'incident-end', cb.onEnd),
      );
    }
    const seed = document.createElement('p');
    seed.className = 'sdq-incident__seed';
    seed.textContent = t('incident.seed').replace('{seed}', String(sc.seed));
    root.append(head, status, tiles, tlTitle, list, actions, seed);
  };

  render(null);
  return { root, render, destroy: () => root.remove() };
}

export interface IncidentBanner {
  root: HTMLButtonElement;
  render(state: IncidentState | null): void;
  destroy(): void;
}

export function mountIncidentBanner(host: HTMLElement, onOpen: () => void): IncidentBanner {
  injectStyles();
  const root = document.createElement('button');
  root.type = 'button';
  root.className = 'sdq-incident-banner';
  root.setAttribute('data-testid', 'incident-banner');
  root.hidden = true;
  root.addEventListener('click', onOpen);
  host.append(root);
  return {
    root,
    render(state) {
      const on = state != null && state.status !== 'calm' && state.status !== 'ended';
      root.hidden = !on;
      document.documentElement.classList.toggle('sdq-incident-on', on);
      if (!on || !state) return;
      root.dataset.status = state.status;
      root.setAttribute('aria-label', t('incident.bannerOpen'));
      const text = document.createElement('span');
      text.className = 'sdq-incident-banner__text';
      const b = document.createElement('b');
      b.textContent = `${t('incident.banner')}: `;
      const target = state.scenario.targetLabel;
      text.append(b, document.createTextNode(target ? `${eventLabel(state.scenario.eventId)} · ${target}` : eventLabel(state.scenario.eventId)));
      const time = document.createElement('time');
      time.textContent = `T+${formatGameTime(state.t - state.scenario.onsetAt)}`;
      root.replaceChildren(uiIcon('flame'), text, time);
    },
    destroy() {
      document.documentElement.classList.remove('sdq-incident-on');
      root.remove();
    },
  };
}

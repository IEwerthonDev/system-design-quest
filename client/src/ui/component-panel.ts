import { componentDisplayName, getComponentMeta, type ArchitectureGraph } from '@sdq/shared';
import { t } from '../i18n/t';
import { runeIcon, uiIcon } from '../theme/runes';

export interface ComponentPanelCallbacks {
  getGraph(): ArchitectureGraph;
  getUtilization?(nodeId: string): number | null;
  onReplicas(nodeId: string, replicas: number): void;
  onConfigure(nodeId: string): void;
  onDelete(nodeId: string): void;
}

export interface ComponentPanel {
  root: HTMLElement;
  render(nodeId: string | null): void;
  destroy(): void;
}

function injectStyles(): void {
  if (document.getElementById('sdq-component-panel-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-component-panel-styles';
  style.textContent = `
    .sdq-comp { display: grid; gap: 14px; font-family: var(--g-font-body); color: var(--g-bone); }
    .sdq-comp__head { display: grid; grid-template-columns: 40px minmax(0, 1fr); gap: 2px 10px; align-items: center; }
    .sdq-comp__head svg { width: 32px; height: 32px; grid-row: span 2; }
    .sdq-comp__head h3 { margin: 0; font: 700 18px var(--g-font-body); overflow-wrap: anywhere; }
    .sdq-comp__head p { margin: 0; font-size: 14px; color: var(--g-ash); }
    .sdq-comp__desc { margin: 0; font-size: 14px; line-height: 1.5; color: var(--g-ash); }
    .sdq-comp__row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .sdq-comp__row > span { font-size: 15px; }
    .sdq-comp__stepper { display: inline-flex; align-items: center; gap: 4px; }
    .sdq-comp__stepper button { width: var(--g-touch); height: var(--g-touch); display: grid; place-items: center; background: var(--g-stone); color: var(--g-bone); border: 1px solid var(--g-line-rune); border-radius: var(--g-r-ctl); font: 700 18px var(--g-font-body); cursor: pointer; }
    .sdq-comp__stepper button:hover:not(:disabled) { border-color: var(--g-arcane-hi); }
    .sdq-comp__stepper button:disabled { opacity: 0.45; cursor: not-allowed; }
    .sdq-comp__stepper output { min-width: 40px; text-align: center; font: 600 18px var(--g-font-mono); }
    .sdq-comp__load { font: 600 15px var(--g-font-mono); color: var(--g-ash); }
    .sdq-comp__actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .sdq-comp__actions .sdq-btn { flex: 1 1 auto; }
    .sdq-comp__delete { color: var(--g-hot) !important; }
  `;
  document.head.append(style);
}

/** "Componente" tab (DESIGN §B.4): replicas with a 44px stepper, config and delete for the selected node. */
export function mountComponentPanel(cb: ComponentPanelCallbacks): ComponentPanel {
  injectStyles();
  const root = document.createElement('section');
  root.className = 'sdq-comp';
  root.setAttribute('data-testid', 'component-panel');
  const render = (nodeId: string | null): void => {
    root.replaceChildren();
    const node = nodeId ? cb.getGraph().nodes.find((n) => n.id === nodeId) : undefined;
    if (!node) return;
    let meta: ReturnType<typeof getComponentMeta> | null = null;
    try {
      meta = getComponentMeta(node.type);
    } catch {
      meta = null;
    }
    const head = document.createElement('div');
    head.className = 'sdq-comp__head';
    const h3 = document.createElement('h3');
    h3.textContent = node.label?.trim() || componentDisplayName(node.type);
    const type = document.createElement('p');
    type.textContent = componentDisplayName(node.type);
    let icon: SVGElement;
    try {
      icon = runeIcon(node.type);
    } catch {
      icon = uiIcon('circle');
    }
    head.append(icon, h3, type);
    const desc = document.createElement('p');
    desc.className = 'sdq-comp__desc';
    desc.textContent = meta?.whenToUse ?? '';

    const replicas = node.replicas ?? 1;
    const row = document.createElement('div');
    row.className = 'sdq-comp__row';
    const label = document.createElement('span');
    label.id = `sdq-comp-rep-${node.id}`;
    label.textContent = t('component.replicas');
    const stepper = document.createElement('div');
    stepper.className = 'sdq-comp__stepper';
    stepper.setAttribute('role', 'group');
    stepper.setAttribute('aria-labelledby', label.id);
    const minus = document.createElement('button');
    minus.type = 'button';
    minus.textContent = '−';
    minus.setAttribute('aria-label', t('component.fewer'));
    minus.setAttribute('data-testid', 'component-replicas-minus');
    minus.disabled = replicas <= 1;
    const out = document.createElement('output');
    out.setAttribute('data-testid', 'component-replicas');
    out.textContent = String(replicas);
    const plus = document.createElement('button');
    plus.type = 'button';
    plus.textContent = '+';
    plus.setAttribute('aria-label', t('component.more'));
    plus.setAttribute('data-testid', 'component-replicas-plus');
    minus.addEventListener('click', () => cb.onReplicas(node.id, replicas - 1));
    plus.addEventListener('click', () => cb.onReplicas(node.id, replicas + 1));
    stepper.append(minus, out, plus);
    row.append(label, stepper);

    const util = cb.getUtilization?.(node.id);
    const loadRow = document.createElement('div');
    loadRow.className = 'sdq-comp__row';
    if (util != null) {
      const l = document.createElement('span');
      l.textContent = t('component.load');
      const v = document.createElement('span');
      v.className = 'sdq-comp__load';
      v.textContent = `${Math.round(util * 100)}%`;
      loadRow.append(l, v);
    }

    const actions = document.createElement('div');
    actions.className = 'sdq-comp__actions';
    const config = document.createElement('button');
    config.type = 'button';
    config.className = 'sdq-btn';
    config.setAttribute('data-testid', 'component-configure');
    config.textContent = t('component.configure');
    config.addEventListener('click', () => cb.onConfigure(node.id));
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'sdq-btn sdq-comp__delete';
    del.setAttribute('data-testid', 'component-delete');
    del.textContent = t('component.delete');
    del.addEventListener('click', () => cb.onDelete(node.id));
    actions.append(config, del);
    root.append(head, desc, row, loadRow, actions);
  };

  return { root, render, destroy: () => root.remove() };
}

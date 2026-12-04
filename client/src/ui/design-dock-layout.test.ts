import { afterEach, describe, expect, it } from 'vitest';
import { defaultConfigForType, type ComponentNode } from '@sdq/shared';
import { mountConfigPopover } from '../blueprint/config-popover';
import { createNodeCard } from '../blueprint/node-card';
import { mountChaosLabPanel } from './chaos-lab-panel';
import { mountLiveMetricsPanel } from './live-metrics-panel';
import { mountMentorPanel } from './mentor-panel';
import { mountQuickChaosToolbar } from './quick-chaos-toolbar';
import { mountWorkloadPanel } from './workload-panel';
import { DEFAULT_SIMULATION } from '@sdq/shared';

const css = (id: string): string => document.getElementById(id)?.textContent ?? '';
const rule = (styles: string, selector: string): string => {
  const start = styles.indexOf(`${selector} {`);
  return start < 0 ? '' : styles.slice(start, styles.indexOf('}', start));
};

describe('design dock layout', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('dock buttons share one width and drawers stop left of the dock', () => {
    const host = document.body;
    mountWorkloadPanel(host, { getSettings: () => ({ ...DEFAULT_SIMULATION }), onChange: () => undefined });
    mountMentorPanel(host, { getFindings: () => [] });
    mountLiveMetricsPanel(host);
    mountChaosLabPanel(host, { onRun: () => undefined, onClearReport: () => undefined });

    const panels: [string, string, string][] = [
      ['sdq-workload-styles', '.sdq-workload-fab', '.sdq-workload'],
      ['sdq-mentor-styles', '.sdq-mentor-fab', '.sdq-mentor'],
      ['sdq-live-metrics-styles', '.sdq-live-metrics-fab', '.sdq-live-metrics'],
      ['sdq-chaos-lab-styles', '.sdq-chaos-lab-fab', '.sdq-chaos-lab'],
    ];
    for (const [styleId, fab, drawer] of panels) {
      const styles = css(styleId);
      expect(rule(styles, fab), fab).toContain('min-width: var(--sdq-fab-stack-width, 96px)');
      expect(rule(styles, drawer), drawer).toContain('right: var(--sdq-drawer-right, 12px)');
    }
  });

  it('Quick Chaos wraps its chips instead of scrolling sideways', () => {
    mountQuickChaosToolbar(document.body, { onToggle: () => undefined, onClear: () => undefined });
    const chips = rule(css('sdq-quick-chaos-styles'), '.sdq-quick-chaos__chips');
    expect(chips).toContain('flex-wrap: wrap');
    expect(chips).not.toContain('overflow-x');
  });

  it('node card reserves room for its action buttons so selection keeps the width', () => {
    const node: ComponentNode = { id: 'n1', type: 'sql_db', label: 'DB', position: { x: 0, y: 0 } };
    createNodeCard(node, {
      onSelect: () => undefined,
      onDragStart: () => undefined,
      onOutHandleDown: () => undefined,
      onReplicasChange: () => undefined,
    } as unknown as Parameters<typeof createNodeCard>[1]);
    const styles = css('sdq-node-card-styles');
    for (const selector of ['.sdq-node__delete', '.sdq-node__details']) {
      expect(rule(styles, selector)).toContain('visibility: hidden');
      expect(rule(styles, selector)).not.toContain('display: none');
    }
  });

  it('config sliders carry an accessible name', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const popover = mountConfigPopover(host, {
      onClose: () => undefined,
      onNotesChange: () => undefined,
      onConfigChange: () => undefined,
    });
    popover.open(
      { id: 'c', type: 'cache_redis', label: 'Cache', replicas: 1, position: { x: 0, y: 0 }, config: defaultConfigForType('cache_redis') },
      new DOMRect(0, 0, 10, 10),
    );
    const sliders = [...popover.root.querySelectorAll<HTMLInputElement>('input[type="range"]')];
    expect(sliders.length).toBeGreaterThan(0);
    for (const slider of sliders) {
      expect(slider.getAttribute('aria-label')).toBeTruthy();
    }
  });
});

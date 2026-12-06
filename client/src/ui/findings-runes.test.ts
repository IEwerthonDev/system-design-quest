import { describe, expect, it } from 'vitest';
import type { ArchitectureFinding } from '@sdq/shared';
import { mountFindingsPanel } from './findings-panel';
import { isRuneId } from '../runes/ids';

const finding = (code: ArchitectureFinding['code'], nodeIds: string[]): ArchitectureFinding => ({ code, severity: 'major', nodeIds, reasonPt: 'x', reasonEn: 'x' });

describe('achados apontam pra runa que resolve (AD-100)', () => {
  it('SPOF no banco leva à ficha do banco; falta de cache, à do cache', () => {
    localStorage.setItem('sdq-locale', 'pt-BR');
    const types: Record<string, string> = { db: 'sql_db', app: 'app_server' };
    const panel = mountFindingsPanel(document.body, { onShow: () => undefined, typeOf: (id) => types[id] });
    panel.setVisible(true);
    panel.sync([finding('SPOF', ['db']), finding('MISSING_CACHE', ['db']), finding('NO_LB', ['app'])]);
    const rune = (code: string) => document.querySelector<HTMLAnchorElement>(`[data-testid="finding-rune-${code}"] a`)?.dataset.rune;
    expect(rune('SPOF')).toBe('sql_db');
    expect(rune('MISSING_CACHE')).toBe('cache_redis');
    expect(rune('NO_LB')).toBe('load_balancer');
    for (const a of document.querySelectorAll<HTMLAnchorElement>('[data-testid^="finding-rune-"] a')) expect(isRuneId(a.dataset.rune)).toBe(true);
    panel.destroy();
  });
});

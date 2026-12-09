import { describe, expect, it } from 'vitest';
import { CURSES, type FindingCode } from '@sdq/shared';
import { RUNE_IDS } from './ids';
import { CURSE_COUNTER_RUNES, cursesHeldBy, runeForFinding, runesIn } from './links';
import { RUNE_PAIRS } from './pairs';

const CODES: FindingCode[] = ['SPOF', 'MISSING_CACHE', 'MISSING_MQ', 'NO_LB', 'SINGLE_PRIMARY', 'CACHE_OFF_PATH', 'CONSISTENCY_RISK', 'BOTTLENECK', 'OVERPROVISION', 'HOT_PARTITION', 'QUEUE_BACKLOG', 'UNREACHABLE', 'NO_SINK', 'WRITE_TO_READ_REPLICA'];

describe('ligações das runas com o jogo', () => {
  it('toda maldição tem entrada e só aponta para runas válidas', () => {
    expect(Object.keys(CURSE_COUNTER_RUNES).sort()).toEqual(CURSES.map((c) => c.id).sort());
    for (const runes of Object.values(CURSE_COUNTER_RUNES)) for (const id of runes) expect(RUNE_IDS).toContain(id);
  });

  it('WAF e Rate Limiter seguram o Enxame de bots; a DLQ do worker segura a Mensagem envenenada', () => {
    expect(cursesHeldBy('waf')).toContain('bot_swarm');
    expect(cursesHeldBy('rate_limiter')).toContain('bot_swarm');
    expect(cursesHeldBy('worker')).toContain('poison_message');
  });

  it('cada achado aponta pra uma runa válida', () => {
    for (const code of CODES) {
      const rune = runeForFinding(code, 'sql_db');
      expect(rune, code).not.toBeNull();
      expect(RUNE_IDS).toContain(rune);
    }
    expect(runeForFinding('MISSING_CACHE', 'sql_db')).toBe('cache_redis');
    expect(runeForFinding('SPOF', 'cache_redis')).toBe('cache_redis');
    expect(runeForFinding('NO_LB', 'app_server')).toBe('load_balancer');
    expect(runeForFinding('BOTTLENECK', 'worker')).toBe('worker');
  });

  it('itens do juiz com "a|b" viram as duas runas, sem repetir nem inventar', () => {
    expect(runesIn(['cache_redis|cdn', 'cdn', 'golden-bad-db'])).toEqual(['cache_redis', 'cdn']);
  });

  it('"Combina com" existe pra toda runa e não aponta pra ela mesma', () => {
    for (const id of RUNE_IDS) {
      expect(RUNE_PAIRS[id].length, id).toBeGreaterThan(0);
      expect(RUNE_PAIRS[id]).not.toContain(id);
    }
  });
});

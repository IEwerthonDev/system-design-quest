import { beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../i18n/locale';
import { classifyMentorError, describeMentorError, renderMentorError } from './mentor-error';

describe('mentor errors are translated, the raw provider text is only a collapsed detail', () => {
  beforeEach(() => setLocale('pt-BR'));

  it.each([
    ['HTTP 401: invalid x-api-key', 'key'],
    ['API key not valid. Please pass a valid API key.', 'key'],
    ['HTTP 403: forbidden', 'key'],
    ['HTTP 429: Rate limit exceeded', 'limit'],
    ['HTTP 404: No endpoints found for foo/bar', 'model'],
    ['The operation was aborted.', 'timeout'],
    ['Failed to fetch', 'network'],
    ['no_key', 'no_key'],
    ['something odd', 'unknown'],
  ])('%s → %s', (raw, kind) => {
    expect(classifyMentorError(raw)).toBe(kind);
  });

  it('invalid x-api-key reads "Chave inválida ou sem permissão no provedor X"', () => {
    const view = describeMentorError('HTTP 401: invalid x-api-key', 'Anthropic (Claude)');
    expect(view.message).toContain('Chave inválida ou sem permissão no provedor Anthropic (Claude)');
    expect(view.message).not.toContain('x-api-key');
    const host = document.createElement('div');
    renderMentorError(host, view);
    expect(host.querySelector('[data-testid="mentor-error-message"]')?.textContent).toBe(view.message);
    const details = host.querySelector('details');
    expect(details?.open).toBe(false);
    expect(host.querySelector('[data-testid="mentor-error-detail"]')?.textContent).toContain('invalid x-api-key');
  });

  it('English locale', () => {
    setLocale('en');
    expect(describeMentorError('API key not valid', 'Google Gemini').message).toContain(
      'Invalid key or no permission at Google Gemini',
    );
    setLocale('pt-BR');
  });
});

import { describe, expect, it } from 'vitest';
import { parseMentorReply } from './own-model-mentor';
import { PROVIDERS } from './providers';

const F = 'Mentor';

describe('parseMentorReply is tolerant and never shows the raw JSON', () => {
  it('plain JSON', () => {
    expect(parseMentorReply('{"title":"T","body":"B"}', F)).toEqual({ title: 'T', body: 'B' });
  });

  it('JSON inside a ```json fence with prose around it', () => {
    const r = parseMentorReply('Claro!\n```json\n{"title":"Hot path","body":"Linha 1\\nLinha 2"}\n```\nBoa sorte', F);
    expect(r).toEqual({ title: 'Hot path', body: 'Linha 1\nLinha 2' });
  });

  it('JSON wrapped in prose without a fence, with braces inside the strings', () => {
    const r = parseMentorReply('Aqui vai: {"title":"Cache {LRU}","body":"Use {chave}."} fim', F);
    expect(r).toEqual({ title: 'Cache {LRU}', body: 'Use {chave}.' });
  });

  it('OpenRouter-style reply with literal \\n escapes inside the body (double-escaped)', () => {
    const raw = '{"title":"Hot path e capacity limits: Fila","body":"O caminho quente ...\\\\n\\\\nO write path ..."}';
    const r = parseMentorReply(raw, F);
    expect(r.title).toBe('Hot path e capacity limits: Fila');
    expect(r.body).toBe('O caminho quente ...\n\nO write path ...');
    expect(r.body).not.toContain('\\n');
  });

  it('broken JSON with real line breaks inside the string still parses', () => {
    const r = parseMentorReply('{"title":"T","body":"linha 1\nlinha 2"}', F);
    expect(r).toEqual({ title: 'T', body: 'linha 1\nlinha 2' });
  });

  it('a JSON string that contains JSON', () => {
    const r = parseMentorReply(JSON.stringify(JSON.stringify({ title: 'X', body: 'Y' })), F);
    expect(r).toEqual({ title: 'X', body: 'Y' });
  });

  it('truncated JSON falls back to the body field, not the envelope', () => {
    const r = parseMentorReply('{"title":"T","body":"Começo do texto\\nsegunda linha"', F);
    expect(r.body).toBe('Começo do texto\nsegunda linha');
    expect(r.body).not.toContain('"title"');
  });

  it('plain text stays plain text with the fallback title', () => {
    expect(parseMentorReply('Só texto.', F)).toEqual({ title: F, body: 'Só texto.' });
  });
});

describe('vault providers', () => {
  it('every provider fills a default model (OpenRouter → openrouter/free)', () => {
    for (const p of PROVIDERS) {
      expect(p.defaultModel.length, p.id).toBeGreaterThan(0);
    }
    expect(PROVIDERS.find((p) => p.id === 'openrouter')?.defaultModel).toBe('openrouter/free');
  });
});

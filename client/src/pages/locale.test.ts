import { describe, expect, it } from 'vitest';
import { notFoundLocale } from './locale';

describe('idioma da 404', () => {
  it('caminho /en/... manda em tudo', () => {
    expect(notFoundLocale('/en/nada', 'pt-BR', 'pt-BR')).toBe('en');
  });
  it('depois vale a escolha guardada no jogo', () => {
    expect(notFoundLocale('/x', 'en', 'pt-BR')).toBe('en');
    expect(notFoundLocale('/x', 'pt-BR', 'en-US')).toBe('pt-BR');
  });
  it('sem escolha: língua do navegador, PT por padrão', () => {
    expect(notFoundLocale('/x', null, 'en-US')).toBe('en');
    expect(notFoundLocale('/x', null, 'pt-PT')).toBe('pt-BR');
    expect(notFoundLocale('/x', null, undefined)).toBe('pt-BR');
  });
});

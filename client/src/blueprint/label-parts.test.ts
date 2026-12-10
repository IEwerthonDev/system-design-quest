import { describe, expect, it } from 'vitest';
import { isLongLabel, nextLabelFit, splitLabel, textOverflows } from './label-parts';

describe('nome da peça: parênteses no fim viram subtítulo (AD-128)', () => {
  it('separa o último grupo entre parênteses no fim', () => {
    expect(splitLabel('Instance Manager (por gateway)')).toEqual({ main: 'Instance Manager', sub: 'por gateway' });
    expect(splitLabel('Login (Steam/PSN/XBL/Epic)')).toEqual({ main: 'Login', sub: 'Steam/PSN/XBL/Epic' });
    expect(splitLabel('Geo-DNS (<gw>.login)')).toEqual({ main: 'Geo-DNS', sub: '<gw>.login' });
  });

  it('sem parênteses, sub vazio e o nome inteiro', () => {
    expect(splitLabel('Fila de login')).toEqual({ main: 'Fila de login', sub: '' });
    expect(splitLabel('  API  ')).toEqual({ main: 'API', sub: '' });
  });

  it('com dois grupos, só o último (no fim) separa', () => {
    expect(splitLabel('Cache (L1) de buscas (quente)')).toEqual({ main: 'Cache (L1) de buscas', sub: 'quente' });
  });

  it('parênteses aninhados ou no meio não separam', () => {
    expect(splitLabel('Fila (login (VIP))')).toEqual({ main: 'Fila (login (VIP))', sub: '' });
    expect(splitLabel('Cache (L1) de buscas')).toEqual({ main: 'Cache (L1) de buscas', sub: '' });
    expect(splitLabel('Fila (login (VIP) x)')).toEqual({ main: 'Fila (login (VIP) x)', sub: '' });
  });

  it('não separa quando sobraria nome vazio, complemento vazio ou parêntese colado', () => {
    expect(splitLabel('(só complemento)')).toEqual({ main: '(só complemento)', sub: '' });
    expect(splitLabel('Fila ()')).toEqual({ main: 'Fila ()', sub: '' });
    expect(splitLabel('f(x)')).toEqual({ main: 'f(x)', sub: '' });
    expect(splitLabel('Fila ( a (b) c')).toEqual({ main: 'Fila ( a (b) c', sub: '' });
  });
});

describe('degrau da fonte do nome', () => {
  it('fica no padrão quando cabe', () => {
    expect(nextLabelFit('base', false)).toBe('base');
    expect(nextLabelFit('small', false)).toBe('small');
  });

  it('desce um degrau antes de cortar e só corta se nem o menor couber', () => {
    expect(nextLabelFit('base', true)).toBe('small');
    expect(nextLabelFit('small', true)).toBe('clip');
    expect(nextLabelFit('clip', true)).toBe('clip');
  });
});

describe('aviso de nome longo', () => {
  it('a partir de 32 caracteres', () => {
    expect(isLongLabel('a'.repeat(31))).toBe(false);
    expect(isLongLabel('a'.repeat(32))).toBe(true);
    expect(isLongLabel('Instance Manager (por gateway)')).toBe(false);
  });
});

describe('textOverflows: sem folga de 1 px (AD-128)', () => {
  it('109 de 108 px é corte: o "…" aparece e a fonte tem de descer antes', () => {
    expect(textOverflows({ scroll: 109, client: 108, text: 108.6, box: 108 })).toBe(true);
    expect(textOverflows({ scroll: 109, client: 108 })).toBe(true);
  });

  it('fração que o inteiro esconde (108,4 em 108 vira 108 de 108) também é corte', () => {
    expect(textOverflows({ scroll: 108, client: 108, text: 108.4, box: 108 })).toBe(true);
  });

  it('cabe exato ou com sobra: não é corte', () => {
    expect(textOverflows({ scroll: 108, client: 108, text: 108, box: 108 })).toBe(false);
    expect(textOverflows({ scroll: 130, client: 130, text: 99, box: 130 })).toBe(false);
    expect(textOverflows({ scroll: 108, client: 108 })).toBe(false);
  });

  it('com zoom, compara em px CSS (box/client dá a escala)', () => {
    /* zoom 0,4: caixa de 116 px CSS vira 46,4 na tela */
    expect(textOverflows({ scroll: 116, client: 116, text: 46, box: 46.4 })).toBe(false);
    expect(textOverflows({ scroll: 116, client: 116, text: 46.5, box: 46.4 })).toBe(true);
  });
});

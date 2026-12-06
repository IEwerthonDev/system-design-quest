import type { PageLocale } from './copy';

/** 404 serve qualquer caminho: idioma pelo caminho (/en/…), pela escolha guardada ou pelo navegador. */
export function notFoundLocale(pathname: string, stored: string | null, browser: string | undefined): PageLocale {
  if (pathname === '/en' || pathname.startsWith('/en/')) return 'en';
  if (stored === 'en' || stored === 'pt-BR') return stored;
  return browser?.toLowerCase().startsWith('pt') ? 'pt-BR' : browser ? 'en' : 'pt-BR';
}

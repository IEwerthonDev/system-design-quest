import { copy, escapeHtml, type CopyKey, type LandingLocale } from './copy';
import { renderLandingMarkup, SITE_URL } from './markup';

export const LANDING_START = '<!--landing:start-->';
export const LANDING_END = '<!--landing:end-->';
const PLACEHOLDER = '<!--landing-->';

/** URL pública de cada idioma (a mesma dos `hreflang` do index.html). */
export function landingUrl(locale: LandingLocale): string {
  return locale === 'en' ? `${SITE_URL}/en` : `${SITE_URL}/`;
}

/**
 * Arquivo do build por idioma. `/en` é um caminho próprio (`en/index.html`), então o CDN guarda o EN
 * só em `/en`; tudo o mais cai no PT (o vercel.json nunca escolhe arquivo por query).
 */
export const LANDING_FILES: Record<LandingLocale, string> = { 'pt-BR': 'index.pt.html', en: 'en/index.html' };

const OG_LOCALE: Record<LandingLocale, string> = { 'pt-BR': 'pt_BR', en: 'en_US' };
const OG_IMAGE: Record<LandingLocale, string> = { 'pt-BR': 'og-image.png', en: 'og-image-en.png' };

const META_CONTENT: Array<[attr: 'name' | 'property', key: string, copyKey: CopyKey]> = [
  ['name', 'description', 'meta.description'],
  ['property', 'og:title', 'meta.title'],
  ['property', 'og:description', 'meta.ogDescription'],
  ['property', 'og:image:alt', 'meta.ogAlt'],
  ['name', 'twitter:title', 'meta.title'],
  ['name', 'twitter:description', 'meta.ogDescription'],
];

function setMeta(html: string, attr: string, key: string, value: string): string {
  const re = new RegExp(`(<meta\\s+${attr}="${key.replace(/[.:]/g, '\\$&')}"\\s+content=")[^"]*(")`);
  return html.replace(re, `$1${escapeHtml(value)}$2`);
}

/**
 * Landing pré-renderizada no idioma pedido: corpo (h1, apoio, seções), `<html lang>`, title, description,
 * canonical e OG/Twitter. Aceita o index.html cru (com `<!--landing-->`) ou um já renderizado (com as marcas).
 */
export function prerenderIndexHtml(html: string, opts: { locale: LandingLocale; ultimatumEnabled: boolean }): string {
  const { locale } = opts;
  const body = `${LANDING_START}${renderLandingMarkup(opts)}${LANDING_END}`;
  let out: string;
  if (html.includes(PLACEHOLDER)) out = html.replace(PLACEHOLDER, body);
  else {
    const start = html.indexOf(LANDING_START);
    const end = html.indexOf(LANDING_END);
    if (start < 0 || end < start) return html;
    out = html.slice(0, start) + body + html.slice(end + LANDING_END.length);
  }
  const url = landingUrl(locale);
  const image = `${SITE_URL}/${OG_IMAGE[locale]}`;
  const other: LandingLocale = locale === 'en' ? 'pt-BR' : 'en';
  out = out
    .replace(/<html lang="[^"]*"/, `<html lang="${locale}"`)
    .replace(/(<div id="landing" data-locale=")[^"]*(")/, `$1${locale}$2`)
    .replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(copy(locale, 'meta.title'))}</title>`)
    .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`);
  for (const [attr, key, k] of META_CONTENT) out = setMeta(out, attr, key, copy(locale, k));
  out = setMeta(out, 'property', 'og:url', url);
  out = setMeta(out, 'property', 'og:locale', OG_LOCALE[locale]);
  out = setMeta(out, 'property', 'og:locale:alternate', OG_LOCALE[other]);
  out = setMeta(out, 'property', 'og:image', image);
  out = setMeta(out, 'name', 'twitter:image', image);
  out = out.replace(/("description":\s*")[^"]*(")/, `$1${copy(locale, 'meta.description').replace(/["\\]/g, '\\$&')}$2`);
  return out;
}

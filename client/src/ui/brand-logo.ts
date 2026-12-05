export const BRAND_NAME = 'Systems Grimoire';
export const BRAND_COMPACT_MAX_WIDTH = 640;

/** Logo horizontal compacto; abaixo de 640 px vira o selo. */
export function brandLogo(className: string): HTMLPictureElement {
  const picture = document.createElement('picture');
  picture.className = className;
  const seal = document.createElement('source');
  seal.media = `(max-width: ${BRAND_COMPACT_MAX_WIDTH}px)`;
  seal.srcset = '/brand/selo.svg';
  seal.type = 'image/svg+xml';
  const img = document.createElement('img');
  img.src = '/brand/logo-horizontal-compacto.svg';
  img.alt = BRAND_NAME;
  img.decoding = 'async';
  picture.append(seal, img);
  return picture;
}

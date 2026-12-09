import { initWasm, Resvg } from '@resvg/resvg-wasm';
import { CARD_FONT_FAMILY } from './card-svg';

/** O que o rasterizador precisa: o wasm do resvg e as fontes embutidas (TTF). */
export interface CardAssets {
  wasm: Uint8Array;
  fonts: Uint8Array[];
}

let ready: Promise<void> | null = null;

function ensureWasm(assets: CardAssets): Promise<void> {
  ready ??= initWasm(assets.wasm).catch((err: unknown) => {
    ready = null;
    throw err;
  });
  return ready;
}

function options(assets: CardAssets) {
  return {
    fitTo: { mode: 'original' as const },
    font: { fontBuffers: assets.fonts, loadSystemFonts: false, defaultFontFamily: CARD_FONT_FAMILY.body },
  };
}

/** SVG → PNG com resvg (wasm, sem navegador). Mesmo SVG e mesmas fontes, mesmos bytes. */
export async function renderCardPng(svg: string, assets: CardAssets): Promise<Uint8Array> {
  await ensureWasm(assets);
  const resvg = new Resvg(svg, options(assets));
  try {
    const image = resvg.render();
    try {
      return image.asPng();
    } finally {
      image.free();
    }
  } finally {
    resvg.free();
  }
}

/** Caixa do que foi de fato desenhado (para conferir nos testes que o texto cabe no quadro). */
export async function measureRenderedBox(svg: string, assets: CardAssets): Promise<{ x: number; y: number; width: number; height: number } | null> {
  await ensureWasm(assets);
  const resvg = new Resvg(svg, options(assets));
  try {
    const box = resvg.innerBBox();
    if (!box) return null;
    const out = { x: box.x, y: box.y, width: box.width, height: box.height };
    box.free();
    return out;
  } finally {
    resvg.free();
  }
}

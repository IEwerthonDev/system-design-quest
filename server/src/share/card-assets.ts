import wasm from '@resvg/resvg-wasm/index_bg.wasm';
import display from '../../assets/fonts/grenze-gotisch-v20-latin.ttf';
import body from '../../assets/fonts/alegreya-sans-v28-latin-500.ttf';
import mono from '../../assets/fonts/jetbrains-mono-v24-latin.ttf';
import type { CardAssets } from './card-png';

/** Wasm e fontes dentro do próprio bundle da função: nada a ler do disco em produção. */
export const CARD_ASSETS: CardAssets = { wasm, fonts: [display, body, mono] };

/** Binários embutidos no bundle (esbuild `--loader:.wasm=binary --loader:.ttf=binary`; no Vitest, o plugin do vitest.config). */
declare module '*.wasm' {
  const bytes: Uint8Array;
  export default bytes;
}

declare module '*.ttf' {
  const bytes: Uint8Array;
  export default bytes;
}

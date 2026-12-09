/** Number and "%" never split across lines: Portuguese joins them with a no-break space (U+00A0), English writes "90%". */
export function percentText(value: string | number, locale: string): string {
  return locale === 'en' ? `${value}%` : `${value}\u00a0%`;
}

/** True when a number (or a `{placeholder}`) is followed by an ordinary space and "%", which can break the line. */
export function hasLoosePercent(text: string): boolean {
  return /[\d}][ \t]+%/.test(text);
}

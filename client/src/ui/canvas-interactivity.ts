/** Keep the persistent canvas out of the tab order and the accessibility tree when it is not in use. */
export function setCanvasInteractive(canvas: HTMLElement | null | undefined, interactive: boolean): void {
  if (!canvas) {
    return;
  }
  canvas.inert = !interactive;
  if (interactive) {
    canvas.removeAttribute('aria-hidden');
  } else {
    canvas.setAttribute('aria-hidden', 'true');
  }
}

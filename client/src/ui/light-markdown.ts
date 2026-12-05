/**
 * Mentor answers come from an LLM and often carry Markdown emphasis ("**SPOF**") and headings.
 * Renders only that much as DOM nodes (never innerHTML): `**x**` → <strong>, a leading "#…" is dropped
 * and the line is bolded. Everything else stays plain text; the host keeps `white-space: pre-wrap`.
 */
export function renderLightMarkdown(host: HTMLElement, text: string): void {
  host.replaceChildren();
  const lines = text.split('\n');
  lines.forEach((raw, i) => {
    const heading = /^\s{0,3}#{1,6}\s+(.*)$/.exec(raw);
    const line = heading ? heading[1]! : raw;
    const target: HTMLElement = heading ? document.createElement('strong') : host;
    const parts = line.split(/\*\*(.+?)\*\*/g);
    parts.forEach((part, j) => {
      if (!part) return;
      if (j % 2 === 1) {
        const strong = document.createElement('strong');
        strong.textContent = part;
        target.append(strong);
      } else {
        target.append(document.createTextNode(part));
      }
    });
    if (heading) host.append(target);
    if (i < lines.length - 1) host.append(document.createTextNode('\n'));
  });
}

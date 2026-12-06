/** Same folding as the Grimório search (component-search.ts), kept here so the page does not pull the game's catalogs. */
export function foldSearch(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

/** Index search: filters the prerendered cards by name, use and the one-line "what"; schools with no match hide. */
export function bindRuneSearch(root: ParentNode = document): void {
  const input = root.querySelector<HTMLInputElement>('#rn-q');
  const count = root.querySelector<HTMLElement>('[data-count]');
  const empty = root.querySelector<HTMLElement>('[data-empty]');
  if (!input) return;
  const cards = [...root.querySelectorAll<HTMLElement>('.rn-card')];
  const schools = [...root.querySelectorAll<HTMLElement>('.rn-school')];
  const apply = (): void => {
    const words = foldSearch(input.value).split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const card of cards) {
      const text = card.dataset.search ?? '';
      const hit = words.every((w) => text.includes(w));
      card.hidden = !hit;
      if (hit) shown++;
    }
    for (const school of schools) school.hidden = !school.querySelector('.rn-card:not([hidden])');
    if (empty) empty.hidden = shown > 0;
    if (count) {
      const template = count.dataset.template ?? '{n}';
      count.textContent = words.length ? template.replace('{n}', String(shown)).replace('{total}', count.dataset.total ?? String(cards.length)) : '';
    }
  };
  input.addEventListener('input', apply);
  const q = new URLSearchParams(location.search).get('q');
  if (q) {
    input.value = q;
    apply();
  }
}

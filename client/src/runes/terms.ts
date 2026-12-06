import { glossaryEntry } from '../glossary/glossary-terms';
import type { RuneLocale } from './ids';
import type { RuneTerm, RuneTermEntry } from './types';

/** A sheet term as shown: a glossary reference takes the glossary's term and words, so there is one definition. */
export function resolveRuneTerm(entry: RuneTermEntry, locale: RuneLocale): RuneTerm & { glossary?: string } {
  if (!('glossary' in entry)) return entry;
  const found = glossaryEntry(entry.glossary);
  if (!found) throw new Error(`rune sheet points at unknown glossary term "${entry.glossary}"`);
  return { term: found.term[locale], def: found.explanation[locale], glossary: found.id };
}

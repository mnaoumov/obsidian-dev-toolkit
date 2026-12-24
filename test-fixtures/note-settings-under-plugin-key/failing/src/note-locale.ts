// A per-note setting read from a flat top-level property, through an imported constant: the rule reports it.
import { NUMBER_LOCALE_PROPERTY } from './number-locale.ts';

interface Cache {
  readonly frontmatter?: Readonly<Record<string, unknown>>;
}

export function getNoteLocale(cache: Cache): unknown {
  return cache.frontmatter?.[NUMBER_LOCALE_PROPERTY];
}

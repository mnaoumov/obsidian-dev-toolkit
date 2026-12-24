// The same setting read from the mapping under the plugin's own property: nothing to report.
import {
  NOTE_SETTINGS_PROPERTY,
  NUMBER_LOCALE_KEY
} from './number-locale.ts';

interface Cache {
  readonly frontmatter?: Readonly<Record<string, unknown>>;
}

export function getNoteLocale(cache: Cache): unknown {
  const noteSettings = cache.frontmatter?.[NOTE_SETTINGS_PROPERTY] as Readonly<Record<string, unknown>> | undefined;
  return noteSettings?.[NUMBER_LOCALE_KEY];
}

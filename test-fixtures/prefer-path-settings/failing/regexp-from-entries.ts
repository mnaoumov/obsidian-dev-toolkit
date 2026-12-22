// A regular expression built from each entry of the list: the rule reports it.
interface Settings {
  readonly excludedGlobs: readonly string[];
}

export function getExcludedRegExps(settings: Settings): RegExp[] {
  return settings.excludedGlobs.map((glob) => new RegExp(glob.replaceAll('*', '.*'), 'u'));
}

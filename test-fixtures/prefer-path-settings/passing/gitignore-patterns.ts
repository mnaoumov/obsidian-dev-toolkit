// A gitignore-syntax list, whose syntax is the product (`obsidian-advanced-exclude`): its name is not a path list.
interface Settings {
  readonly ignorePatterns: readonly string[];
}

export function getIgnoreRegExps(settings: Settings): RegExp[] {
  return settings.ignorePatterns.map((pattern) => new RegExp(pattern, 'u'));
}

// A list of URL patterns (`obsidian-vault-problems`): not a vault path list.
interface Settings {
  readonly externalUrlIgnorePatterns: readonly string[];
}

export function isIgnoredUrl(url: string, settings: Settings): boolean {
  return settings.externalUrlIgnorePatterns.some((pattern) => url.startsWith(pattern));
}

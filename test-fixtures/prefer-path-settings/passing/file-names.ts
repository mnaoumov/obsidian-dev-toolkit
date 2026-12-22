// A base name list compared with a base name: not a path list.
interface Settings {
  readonly ignoredFileNames: readonly string[];
}

export function isIgnoredName(baseName: string, settings: Settings): boolean {
  return settings.ignoredFileNames.some((fileName) => baseName === fileName);
}

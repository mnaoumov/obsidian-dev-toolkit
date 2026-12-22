// A `for...of` loop testing each ignored folder as a prefix (the shape `obsidian-advanced-markdown-export` had): the
// rule reports it.
interface Settings {
  readonly ignoredFolders: readonly string[];
}

export function isIgnored(filePath: string, settings: Settings): boolean {
  for (const folder of settings.ignoredFolders) {
    if (filePath.startsWith(folder)) {
      return true;
    }
  }

  return false;
}

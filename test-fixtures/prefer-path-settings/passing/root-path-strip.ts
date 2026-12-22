// A longest-prefix strip that is not a filter (`obsidian-backlink-full-path`): an exact lookup of each candidate.
interface Settings {
  readonly rootPaths: readonly string[];
}

export function stripRootPath(parentPathParts: readonly string[], settings: Settings): string[] {
  for (let length = parentPathParts.length; length >= 1; length--) {
    const rootPath = parentPathParts.slice(0, length).join('/');
    if (settings.rootPaths.includes(rootPath)) {
      return parentPathParts.slice(length);
    }
  }

  return [...parentPathParts];
}

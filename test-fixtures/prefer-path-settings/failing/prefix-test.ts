// A prefix and equality test against each excluded folder (the shape `obsidian-tag-notes` had): the rule reports it.
interface Settings {
  readonly excludedFolders: readonly string[];
}

export function isInExcludedFolder(path: string, settings: Settings): boolean {
  return settings.excludedFolders.some((folder) => {
    const prefix = folder.replace(/^\/+|\/+$/gu, '');
    return prefix !== '' && (path === prefix || path.startsWith(`${prefix}/`));
  });
}

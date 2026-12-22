// The path and each entry handed to a folder helper (the shape `obsidian-advanced-metadata-cache` had): the rule
// reports it.
interface Settings {
  readonly headingAnchorFolders: readonly string[];
}

export function isOptedIn(path: string, settings: Settings): boolean {
  return settings.headingAnchorFolders.some((folder) => isInFolder(path, folder));
}

function isInFolder(path: string, folder: string): boolean {
  return folder === '/' || path.startsWith(`${folder}/`);
}

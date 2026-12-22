// A settings tab removing and replacing an entry of the list: editing, not matching.
interface Settings {
  excludedPaths: string[];
}

export function removeExcludedPath(settings: Settings, path: string): void {
  settings.excludedPaths = settings.excludedPaths.filter((excludedPath) => excludedPath !== path);
}

export function renameExcludedPath(settings: Settings, oldPath: string, newPath: string): void {
  settings.excludedPaths = settings.excludedPaths.map((excludedPath) => excludedPath === oldPath ? newPath : excludedPath);
}

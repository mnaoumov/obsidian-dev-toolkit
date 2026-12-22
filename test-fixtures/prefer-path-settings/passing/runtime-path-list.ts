// A list of paths computed at runtime, not read off a settings object, and a test of the entry itself: not a setting.
export function isUnderRenamedFolder(paths: readonly string[], oldPath: string): boolean {
  return paths.some((path) => path === oldPath || path.startsWith(`${oldPath}/`));
}

export interface ListedFiles {
  readonly files: readonly string[];
}

export function getChildFiles(listed: ListedFiles, folder: string): string[] {
  return listed.files.filter((filePath) => filePath.startsWith(`${folder}/`));
}

// The list matched through `PathSettings`: nothing to report.
import { PathSettings } from '@mnaoumov/obsidian-lib/path-settings';

interface Settings {
  readonly excludedPaths: readonly string[];
}

export function isExcluded(path: string, settings: Settings): boolean {
  const pathSettings = new PathSettings();
  pathSettings.excludePaths = [...settings.excludedPaths];
  return pathSettings.isPathIgnored(path);
}

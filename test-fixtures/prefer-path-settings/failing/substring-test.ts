// A substring test of each entry against the file path (the shape `obsidian-link-picker` had): the rule reports it.
import type { TAbstractFile } from 'obsidian';

interface PickerOptions {
  readonly excludedPathPatterns: readonly string[];
}

export class Picker {
  public constructor(private readonly options: PickerOptions) {}

  public isExcluded(file: TAbstractFile): boolean {
    return this.options.excludedPathPatterns.some((pattern) => pattern !== '' && file.path.includes(pattern));
  }
}

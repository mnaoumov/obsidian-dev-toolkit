// The plugin names its repository, and `PluginBase` registers the community commands.
import { PluginBase } from '@mnaoumov/obsidian-lib/plugin/plugin';

export class Plugin extends PluginBase {
  protected override getGitHubRepo(): string {
    return 'owner/repo';
  }
}

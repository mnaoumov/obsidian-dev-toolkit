// The plugin names its repository, and `PluginBase` registers the community commands. The settings tab can hide them.
import { PluginSettingsTabComponent } from '@mnaoumov/obsidian-lib/components/plugin-settings-tab-component';
import { PluginBase } from '@mnaoumov/obsidian-lib/plugin/plugin';

export class Plugin extends PluginBase {
  protected override getGitHubRepo(): string {
    return 'owner/repo';
  }

  protected override onloadImpl(): void {
    this.addChild(
      new PluginSettingsTabComponent({
        commandHandlerComponent: this.commandHandlerComponent,
        plugin: this
      })
    );
  }
}

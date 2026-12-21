// A deprecated plugin that still registers a command beside its notice: the rule reports the command.
import { PluginSuggestionComponent } from '@mnaoumov/obsidian-lib/components/plugin-suggestion-component';
import { PluginBase } from '@mnaoumov/obsidian-lib/plugin/plugin';

export class Plugin extends PluginBase {
  protected override onloadImpl(): void {
    this.addChild(
      new PluginSuggestionComponent({
        app: this.app,
        suggestedPluginId: 'sample-successor',
        suggestedPluginName: 'Sample Successor'
      })
    );

    this.addCommand({
      callback: () => {
        this.rename();
      },
      id: 'rename',
      name: 'Rename'
    });
  }

  private rename(): void {
    this.app.workspace.getActiveFile();
  }
}

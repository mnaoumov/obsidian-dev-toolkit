// The shape every plugin had before `PluginBase` registered the community commands: the bug command alone, by hand.
import { OpenBugReportCommandHandler } from '@mnaoumov/obsidian-lib/command-handlers/open-bug-report-command-handler';
import { PluginBase } from '@mnaoumov/obsidian-lib/plugin/plugin';

export class Plugin extends PluginBase {
  protected override onloadImpl(): void {
    this.commandHandlerComponent.registerCommandHandlers(() => [
      new OpenBugReportCommandHandler({
        app: this.app,
        gitHubRepo: 'owner/repo',
        pluginId: this.manifest.id
      })
    ]);
  }
}

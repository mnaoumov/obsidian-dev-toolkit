// The installed `@mnaoumov/obsidian-lib` has no `getGitHubRepo()` yet, so the hand registration is right.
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

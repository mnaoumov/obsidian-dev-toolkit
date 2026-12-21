// The notice-only shape of a deprecated plugin (`Vault Problems` 2.0.1): the suggestion of the successor, the notice
// shown once it is enabled and a settings tab holding only banners. Nothing else is registered.
import { CallbackLayoutReadyComponent } from '@mnaoumov/obsidian-lib/components/callback-layout-ready-component';
import { PluginSettingsTabComponent } from '@mnaoumov/obsidian-lib/components/plugin-settings-tab-component';
import { PluginSuggestionComponent } from '@mnaoumov/obsidian-lib/components/plugin-suggestion-component';
import { PluginDataHandler } from '@mnaoumov/obsidian-lib/data-handler';
import { PluginBase } from '@mnaoumov/obsidian-lib/plugin/plugin';

import { PluginSettingsComponent } from './plugin-settings-component.ts';
import { PluginSettingsTab } from './plugin-settings-tab.ts';
import { SuccessorEnabledComponent } from './successor-enabled-component.ts';

export class Plugin extends PluginBase {
  protected override onloadImpl(): void {
    const pluginSettingsComponent = this.addChild(
      new PluginSettingsComponent({
        dataHandler: new PluginDataHandler(this)
      })
    );

    this.addChild(
      new PluginSuggestionComponent({
        app: this.app,
        pluginSettingsComponent,
        suggestedPluginId: 'sample-successor',
        suggestedPluginName: 'Sample Successor'
      })
    );

    this.addChild(
      new SuccessorEnabledComponent({
        app: this.app,
        successorPluginId: 'sample-successor'
      })
    );

    this.addChild(
      new PluginSettingsTabComponent({
        plugin: this,
        pluginSettingsTab: new PluginSettingsTab(this)
      })
    );

    this.addChild(
      new CallbackLayoutReadyComponent(this.app, () => {
        this.app.workspace.getActiveFile();
      })
    );
  }
}

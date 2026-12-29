// A code block language without the plugin name, held in an imported constant: the rule reports it.
import { CODE_BUTTON_LANGUAGE } from './code-button-language.ts';

interface Registrar {
  registerMarkdownCodeBlockProcessor(params: RegisterParams): void;
}

interface RegisterParams {
  readonly handler: () => void;
  readonly language: string;
}

export function registerCodeButton(registrar: Registrar, handler: () => void): void {
  registrar.registerMarkdownCodeBlockProcessor({ handler, language: CODE_BUTTON_LANGUAGE });
}

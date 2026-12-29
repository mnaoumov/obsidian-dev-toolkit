/**
 * @file
 *
 * The fenced code languages `CodeScript Toolkit` renders as a button, which the demo-vault tooling looks for by name.
 */

/**
 * The languages of a code button: `codescript-toolkit-button`, and its old name `code-button`, which
 * `CodeScript Toolkit` keeps as an alias until its next major version.
 */
export const CODE_BUTTON_LANGUAGES: readonly string[] = ['codescript-toolkit-button', 'code-button'];

/**
 * Checks whether a fence renders a code button.
 *
 * @param info - The fence's info string.
 * @returns Whether the info string is exactly one of {@link CODE_BUTTON_LANGUAGES}. Anything after the language is the
 * legacy argument syntax, which renders an error banner and no button.
 */
export function isCodeButtonInfo(info: string): boolean {
  return CODE_BUTTON_LANGUAGES.includes(info.trim());
}

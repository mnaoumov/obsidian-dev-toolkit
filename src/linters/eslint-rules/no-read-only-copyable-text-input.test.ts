import { toRuleTesterModule } from '@mnaoumov/typescript-dev-toolkit/linters/eslint-rules/rule-tester-helper';
import { RuleTester } from '@typescript-eslint/rule-tester';
import {
  afterAll,
  describe,
  it
} from 'vitest';

import {
  MESSAGE_ID,
  noReadOnlyCopyableTextInput
} from './no-read-only-copyable-text-input.ts';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester();

const ERROR = { messageId: MESSAGE_ID };

ruleTester.run('no-read-only-copyable-text-input', toRuleTesterModule(noReadOnlyCopyableTextInput), {
  invalid: [
    {
      code: `class ViewTypeModal {
  onOpen() {
    new Setting(this.contentEl)
      .addText((text) => {
        text.setValue(this.viewType);
        text.inputEl.readOnly = true;
      })
      .addExtraButton((button) => {
        button.setIcon('copy');
      });
  }
}`,
      errors: [ERROR],
      name: 'an addText callback and a copy button in sibling callbacks of one method'
    },
    {
      code: `function render(valueEl, value) {
  const textComponent = new TextComponent(valueEl).setValue(value);
  textComponent.inputEl.readOnly = true;
  new ExtraButtonComponent(valueEl).setIcon('lucide-copy');
}`,
      errors: [ERROR],
      name: 'a constructed text component, with calls chained on it'
    },
    {
      code: `const search = new SearchComponent(el);
search.inputEl.readOnly = true;
setIcon(buttonEl, 'clipboard-copy');`,
      errors: [ERROR],
      name: 'a search component at module level, with the global setIcon'
    },
    {
      code: `function render(setting) {
  setting.addSearch(function (search) {
    search.inputEl.readOnly = true;
  });
  setting.addButton((button) => button.setIcon("lucide-clipboard-copy"));
}`,
      errors: [ERROR],
      name: 'an addSearch function-expression callback'
    }
  ],
  valid: [
    {
      code: `function render(setting) {
  setting.addText((text) => {
    text.inputEl.readOnly = true;
  });
}`,
      name: 'a read-only text box with no copy button'
    },
    {
      code: `function render(setting) {
  setting.addTextArea((textArea) => {
    textArea.inputEl.readOnly = true;
  });
  setting.addExtraButton((button) => button.setIcon('lucide-copy'));
}`,
      name: 'a read-only text area beside a copy button'
    },
    {
      code: `function renderText(setting) {
  setting.addText((text) => {
    text.inputEl.readOnly = true;
  });
}
function renderButton(setting) {
  setting.addExtraButton((button) => button.setIcon('copy'));
}`,
      name: 'a text box and a copy button in different functions'
    },
    {
      code: `function render(setting, other) {
  setting.addText((text) => {
    text.inputEl.readOnly = false;
    text.inputEl.readOnly ||= true;
    text.inputEl['readOnly'] = true;
    text['inputEl'].readOnly = true;
    text.inputEl.disabled = true;
    text.readOnly = true;
    other.inputEl.readOnly = true;
    this.text.inputEl.readOnly = true;
  });
  setting.addExtraButton((button) => button.setIcon('copy'));
}`,
      name: 'an assignment that is not a text component input made read-only'
    },
    {
      code: `function render(el, textArea) {
  const component = new TextAreaComponent(el);
  component.inputEl.readOnly = true;
  const made = makeText();
  made.inputEl.readOnly = true;
  const late = undefined;
  late.inputEl.readOnly = true;
  textArea.inputEl.readOnly = true;
  callback((text) => { text.inputEl.readOnly = true; });
  setting.addText(other, (text) => { text.inputEl.readOnly = true; });
  try { /* nothing */ } catch (caught) { caught.inputEl.readOnly = true; }
  undeclared.inputEl.readOnly = true;
  button.setIcon('copy');
}`,
      name: 'a variable or parameter that is not a text component'
    },
    {
      code: `function render(setting) {
  setting.addText((text) => {
    text.inputEl.readOnly = true;
  });
  setting.addExtraButton((button) => {
    button.setIcon('lucide-copy-check');
    button.setIcon(copyIcon);
    button['setIcon']('copy');
    setIcon();
  });
}`,
      name: 'an icon that is not a copy icon, or a call that is not a static setIcon'
    }
  ]
});

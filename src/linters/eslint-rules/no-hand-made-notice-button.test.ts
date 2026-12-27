import { toRuleTesterModule } from '@mnaoumov/typescript-dev-toolkit/linters/eslint-rules/rule-tester-helper';
import { RuleTester } from '@typescript-eslint/rule-tester';
import {
  afterAll,
  describe,
  it
} from 'vitest';

import {
  MESSAGE_ID,
  noHandMadeNoticeButton
} from './no-hand-made-notice-button.ts';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester();

const ERROR = { messageId: MESSAGE_ID };

ruleTester.run('no-hand-made-notice-button', toRuleTesterModule(noHandMadeNoticeButton), {
  invalid: [
    {
      code: `this.pluginNoticeComponent.showNotice(createFragment((f) => {
        f.appendText('Done.');
        f.createEl('button', { text: 'Reload' }, (button) => { button.addEventListener('click', () => { reload(); }); });
        f.createEl('button', { text: 'Cancel' });
      }));`,
      errors: [ERROR, ERROR],
      name: 'two buttons in the fragment passed to showNotice'
    },
    {
      code: `const fragment = createFragment();
      fragment.append('Moved. ');
      const button = createEl('button');
      fragment.append(button);
      notices.showNotice(fragment);`,
      errors: [ERROR],
      name: 'a button appended to a fragment variable'
    },
    {
      code: `const fragment = createFragment();
      const row = fragment.createDiv();
      new ButtonComponent(row).setButtonText('Import').onClick(() => {});
      notices.showNotice(fragment, { shouldHideOnClick: false });`,
      errors: [ERROR],
      name: 'a ButtonComponent in a row of a fragment variable'
    },
    {
      code: `const button = new ButtonComponent(createDiv());
      notices.showNotice(createFragment((f) => { f.append(button.buttonEl); }));`,
      errors: [ERROR],
      name: 'a ButtonComponent built before the fragment'
    },
    {
      code: `class Example {
        show() { this.notices.showNotice(createFragment((f) => { this.renderContent(f); })); }
        renderBanner(el) { this.renderContent(el); }
        renderContent(el) { new obsidian.ButtonComponent(el); }
      }`,
      errors: [ERROR],
      name: 'a button built by a method of the class'
    },
    {
      code: `function addButton(el, text) { el.createEl('button', { text }); }
      notices.showNotice(createFragment((f) => { addButton(f, 'Open'); }));
      notices.showNotice(createFragment((f) => { addButton(f, 'Show'); }));`,
      errors: [ERROR],
      name: 'a button built by a function of the file, reported once'
    },
    {
      code: `const f = document.createDocumentFragment();
      f.appendChild(document.createElement('button'));
      new Notice(f);
      new obsidian.Notice(f);
      showAutoHideNotice(f);`,
      errors: [ERROR],
      name: 'a raw notice and showAutoHideNotice'
    },
    {
      code: 'notices.showNoticeAfterDelay({ content: () => createFragment((f) => { f.createEl(\'button\'); }), delayInMilliseconds: 1 });',
      errors: [ERROR],
      name: 'the content of showNoticeAfterDelay'
    }
  ],
  valid: [
    {
      code: `notices.showNotice(createFragment((f) => { f.appendText('Done.'); f.createEl('br'); f.createEl(tag); f.createEl(); }), {
        buttons: [{ onClick: () => { reload(); }, text: createFragment((f) => { f.appendText('Reload'); }) }]
      });`,
      name: 'the buttons option'
    },
    {
      code: `const row = createNoticeButtons({ buttons, hideNotice });
      notices.showNotice(createFragment((f) => { f.append(row); }));`,
      name: 'a row built with createNoticeButtons'
    },
    {
      code: 'notices.showNotice(\'Done.\'); notices.showNotice(); notices.showNoticeAfterDelay(params); notices.showNoticeAfterDelay({ ...params }); new Notice(message); const built = getBuilder()(f); notices.showNotice(built); getShow()(f); new (getNoticeClass())(f); new obsidian[Notice](createEl(\'button\')); notices.showNotice(getBuilder()(f)); notices.showNotice(new (getBuilderClass())(f).content); notices[\'showNotice\'](f);',
      name: 'content that holds no button, or is out of sight'
    },
    {
      code: `const modal = createFragment();
      modal.createEl('button');
      new ButtonComponent(containerEl);
      new Modal(app);`,
      name: 'a button outside a notice'
    },
    {
      code: `notices.showNotice(createFragment((f) => {
        const link = f.createEl('a');
        link.addEventListener('click', () => { openModal(createFragment((m) => { m.createEl('button'); })); });
        const text = link.textContent;
        f.append(text);
      }));`,
      name: 'a button of a modal a click opens'
    },
    {
      code: `import { createMessage } from './message.ts';
      let count;
      class Example {
        label = 'x';
        show() { this.notices.showNotice(createMessage(this.label, this.missing, this['label'], count)); }
      }
      this.notices.showNotice(this.message);`,
      name: 'an imported helper, a field and a variable without an initializer'
    }
  ]
});

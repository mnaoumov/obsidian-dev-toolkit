import { toRuleTesterModule } from '@mnaoumov/typescript-dev-toolkit/linters/eslint-rules/rule-tester-helper';
import { RuleTester } from '@typescript-eslint/rule-tester';
import {
  afterAll,
  describe,
  it
} from 'vitest';

import {
  MESSAGE_ID,
  preferCoreCommandReplacementComponent
} from './prefer-core-command-replacement-component.ts';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester();

ruleTester.run('prefer-core-command-replacement-component', toRuleTesterModule(preferCoreCommandReplacementComponent), {
  invalid: [
    {
      code: 'component.registerMethodPatch({ $object: this.app.commands, methodName: \'findCommand\', patchHandler });',
      errors: [{ column: 31, messageId: MESSAGE_ID }],
      name: 'a registerMethodPatch of findCommand'
    },
    {
      code: 'using _patch = patchMethod({ methodName: `listCommands`, \'$object\': app.commands, patchHandler });',
      errors: [{ messageId: MESSAGE_ID }],
      name: 'a patchMethod of listCommands, keys in another order and quoted'
    },
    {
      code: 'this.register(around(this.app.commands, { findCommand: (next) => (id) => next(id) }));',
      errors: [{ messageId: MESSAGE_ID }],
      name: 'an around of findCommand'
    },
    {
      code: 'component.registerPatch(app.commands, { [\'listCommands\']: (next) => () => next() });',
      errors: [{ messageId: MESSAGE_ID }],
      name: 'a registerPatch with a computed listCommands key'
    },
    {
      code: 'Object.defineProperty(app.commands, \'findCommand\', { value: findCommand });\nReflect.set(app.commands, \'listCommands\', listCommands);',
      errors: [{ messageId: MESSAGE_ID }, { messageId: MESSAGE_ID }],
      name: 'a mutating Object or Reflect call naming a patched method'
    },
    {
      code: 'app.commands.findCommand = findCommand;\nthis.app.commands[\'listCommands\'] = listCommands;',
      errors: [{ messageId: MESSAGE_ID }, { messageId: MESSAGE_ID }],
      name: 'an assignment to a patched method'
    },
    {
      code: 'app.commands.commands[\'switcher:open\'] = command;\ndelete this.app.commands.commands[id];',
      errors: [{ messageId: MESSAGE_ID }, { messageId: MESSAGE_ID }],
      name: 'a write and a delete on a registry entry'
    },
    {
      code: 'Reflect.deleteProperty(app.commands.commands, id);\nObject.assign(app.commands.commands, { [id]: command });',
      errors: [{ messageId: MESSAGE_ID }, { messageId: MESSAGE_ID }],
      name: 'a mutating Object or Reflect call on the registry'
    },
    {
      code: 'component.registerMethodPatch({ ...options, $object: app.commands, methodName: \'findCommand\' });\naround(app.commands, { ...patches, 1: wrap, [`findCommand`]: wrap });',
      errors: [{ messageId: MESSAGE_ID }, { messageId: MESSAGE_ID }],
      name: 'spread elements and other keys beside the patched method'
    }
  ],
  valid: [
    {
      code: 'new CoreCommandReplacementComponent({ app, isEnabledProvider: () => settings.shouldReplaceSwitcher });',
      name: 'the component'
    },
    {
      code: 'const command = app.commands.findCommand(id);\nconst commands = app.commands.listCommands();\nconst entry = app.commands.commands[id];\nconst ids = Object.keys(app.commands.commands);\nconst found = Reflect.get(app.commands, \'findCommand\');\nconst descriptor = Object.getOwnPropertyDescriptor(app.commands.commands, id);',
      name: 'reads'
    },
    {
      code: 'component.registerMethodPatch({ $object: app.commands, methodName: \'executeCommand\', patchHandler });\ncomponent.registerMethodPatch({ $object: app.workspace, methodName: \'findCommand\', patchHandler });\naround(app.commands, { executeCommandById: wrap });\napp.commands.executeCommand = wrap;',
      name: 'another method of the command manager, or findCommand of another object'
    },
    {
      code: 'commands.findCommand = findCommand;\nthis.commands[id] = command;\napp.commands.commands.size = 1;\napp.commands.commands = {};',
      name: 'not the command manager, or a non-computed member of the registry'
    },
    {
      code: 'component.registerMethodPatch({ $object: app.commands, methodName });\nfoo();\nObject.defineProperty(app.commands, name, descriptor);\nObject.defineProperty(app.commands);',
      name: 'a method name that is not a static string, and calls with no arguments to check'
    },
    {
      // eslint-disable-next-line no-template-curly-in-string -- The fixture is source code holding a template literal.
      code: 'x = 1;\n-x;\ndelete options.x;\nfoo(app.commands.commands);\nthis.objects.set(app.commands.commands, 1);\nReflect[method](app.commands.commands, id);\nReflect[0](app.commands.commands, id);\naround(app.commands, patches);\naround(app.commands, { ...patches, [key]: wrap, 1: wrap });\nfoo({ ...options });\nObject.defineProperty(app.commands, `${name}`, descriptor);\napp[\'commands\'][0] = 1;\nclass Holder {\n  #commands = {};\n\n  patch(): void {\n    this.#commands.findCommand = wrap;\n  }\n}',
      name: 'other assignments, unary expressions, called functions and arguments'
    }
  ]
});

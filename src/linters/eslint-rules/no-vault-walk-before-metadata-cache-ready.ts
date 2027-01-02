/**
 * @file
 *
 * ESLint rule: no-vault-walk-before-metadata-cache-ready
 *
 * Reports a whole-vault walk (`vault.getMarkdownFiles()`, `vault.getFiles()`, `vault.getAllLoadedFiles()`) that a
 * plugin starts while it loads: directly in an `onload`, `onloadAsync` or `onLayoutReady` method, in a callback handed
 * to `workspace.onLayoutReady()` / `onLayoutReadyEx()`, or in a callback handed to `new CallbackLayoutReadyComponent()`.
 * Layout ready comes before Obsidian's metadata cache has finished indexing the vault, so such a walk reads
 * `getFileCache()` entries that are still missing or stale, and competes with the indexing for the main thread at
 * startup. The fix is to start it from `MetadataCacheReadyComponent.onMetadataCacheReady` or a
 * `CallbackMetadataCacheReadyComponent` callback, or to `await ensureMetadataCacheReady(app)` first, all from
 * `@mnaoumov/obsidian-lib`.
 *
 * What counts as reached from those entry points, read from syntax only:
 *
 * - the entry function's own body;
 * - an async callback run at once from it, through an immediately invoked function or `invokeAsyncSafely()`;
 * - a method of the same class the entry point calls as `this.<name>()`, transitively.
 *
 * Any other nested function is not reached: a command callback, an event handler or a timer runs later, when the user
 * or Obsidian starts it, so a walk there is not reported. A walk, or the `this.<name>()` call leading to it, that comes
 * after an `await ensureMetadataCacheReady(...)` in the same function is not reported either. A helper reached through
 * an import or a call on another object is out of the rule's sight, so the rule under-reports rather than guesses.
 */

import type { Rule } from 'eslint';
import type {
  CallExpression,
  ClassBody,
  Node
} from 'estree';

/**
 * Message ID reported for a whole-vault walk started before the metadata cache is ready.
 */
export const MESSAGE_ID = 'noVaultWalkBeforeMetadataCacheReady';

/**
 * The `Vault` methods that list every file of the vault.
 */
export const VAULT_WALK_METHOD_NAMES: ReadonlySet<string> = new Set([
  'getAllLoadedFiles',
  'getFiles',
  'getMarkdownFiles'
]);

/**
 * The method names whose body runs while a plugin loads, before the metadata cache is ready.
 */
export const LOAD_METHOD_NAMES: ReadonlySet<string> = new Set([
  'onLayoutReady',
  'onload',
  'onloadAsync'
]);

const LAYOUT_READY_CALL_NAMES: ReadonlySet<string> = new Set([
  'onLayoutReady',
  'onLayoutReadyEx'
]);

const CALLBACK_LAYOUT_READY_COMPONENT_NAME = 'CallbackLayoutReadyComponent';
const ENSURE_METADATA_CACHE_READY_NAME = 'ensureMetadataCacheReady';
const INVOKE_ASYNC_SAFELY_NAME = 'invokeAsyncSafely';
const VAULT_NAME = 'vault';

type FunctionNode = FunctionNodeType & Rule.Node;

interface FunctionNodeType {
  readonly type: 'ArrowFunctionExpression' | 'FunctionDeclaration' | 'FunctionExpression';
}

interface Reach {
  /**
   * The function the code runs in, after stepping out of callbacks that run at once.
   */
  readonly functionNode: FunctionNode | null;

  /**
   * The node whose position in {@link functionNode} decides whether an earlier `ensureMetadataCacheReady` guards it.
   */
  readonly position: Rule.Node;
}

/**
 * ESLint rule reporting a whole-vault walk started while a plugin loads, before the metadata cache is ready.
 */
export const noVaultWalkBeforeMetadataCacheReady: Rule.RuleModule = {
  create(context) {
    const vaultWalkCalls: VaultWalkCall[] = [];
    const ensureCalls: (CallExpression & Rule.NodeParentExtension)[] = [];
    const thisMethodCalls: (CallExpression & Rule.NodeParentExtension)[] = [];

    return {
      CallExpression(node: CallExpression & Rule.NodeParentExtension): void {
        const calleeName = getCalleeName(node);
        if (calleeName === ENSURE_METADATA_CACHE_READY_NAME) {
          ensureCalls.push(node);
          return;
        }

        if (calleeName !== null && VAULT_WALK_METHOD_NAMES.has(calleeName) && isVaultMember(node)) {
          vaultWalkCalls.push({ method: calleeName, node });
          return;
        }

        if (node.callee.type === 'MemberExpression' && node.callee.object.type === 'ThisExpression') {
          thisMethodCalls.push(node);
        }
      },
      'Program:exit'(): void {
        for (const walkCall of vaultWalkCalls) {
          const entryName = findEntryName(getReach(walkCall.node), new Set());
          if (entryName === null) {
            continue;
          }
          context.report({
            data: {
              entry: entryName,
              method: walkCall.method
            },
            messageId: MESSAGE_ID,
            node: walkCall.node
          });
        }
      }
    };

    /**
     * Finds the load entry point a position is reached from with no `ensureMetadataCacheReady` before it.
     *
     * @param reach - The function and position.
     * @param visited - The methods already followed, so a recursive helper ends.
     * @returns The entry point's name, or `null` when the position is not reached from one unguarded.
     */
    function findEntryName(reach: Reach, visited: Set<Rule.Node>): null | string {
      const function_ = reach.functionNode;
      if (!function_ || isGuarded(function_, reach.position)) {
        return null;
      }

      const entryName = getEntryName(function_);
      if (entryName !== null) {
        return entryName;
      }

      const method = getClassMethod(function_);
      if (!method || visited.has(function_)) {
        return null;
      }
      visited.add(function_);

      for (const call of thisMethodCalls) {
        if (call.callee.type !== 'MemberExpression' || getPropertyName(call.callee.property, call.callee.computed) !== method.name || (getEnclosingClassBody(call) !== method.classBody)) {
          continue;
        }
        const callerEntryName = findEntryName(getReach(call), visited);
        if (callerEntryName !== null) {
          return callerEntryName;
        }
      }

      return null;
    }

    /**
     * Tells whether an awaited `ensureMetadataCacheReady` call in `functionNode` comes before `position`.
     *
     * @param functionNode - The function.
     * @param position - The node in it.
     * @returns Whether the position is guarded.
     */
    function isGuarded(functionNode: FunctionNode, position: Rule.Node): boolean {
      const [positionStart] = context.sourceCode.getRange(position);
      return ensureCalls.some((call) =>
        call.parent.type === 'AwaitExpression'
        && getReach(call).functionNode === functionNode
        && context.sourceCode.getRange(call)[1] <= positionStart
      );
    }
  },
  meta: {
    docs: {
      description: 'Forbid a whole-vault walk started from `onload` or `onLayoutReady` before the metadata cache is ready'
    },
    messages: {
      [MESSAGE_ID]: '`{{method}}()` here walks the whole vault from `{{entry}}`, before Obsidian\'s metadata cache has finished indexing, so `getFileCache()` is still incomplete and the walk slows startup. Start it from `MetadataCacheReadyComponent.onMetadataCacheReady` or a `CallbackMetadataCacheReadyComponent` callback, or `await ensureMetadataCacheReady(app)` first (`@mnaoumov/obsidian-lib`). A walk the user starts, from a command, is not reported.'
    },
    schema: [],
    type: 'problem'
  }
};

interface ClassMethod {
  readonly classBody: ClassBody;
  readonly name: string;
}

interface VaultWalkCall {
  readonly method: string;
  readonly node: Rule.Node;
}

/**
 * Reads the name a call's callee ends in: `name()` or `<object>.name()`.
 *
 * @param call - The call.
 * @returns The name, or `null` for a computed or other callee.
 */
function getCalleeName(call: CallExpression): null | string {
  const callee = call.callee;
  if (callee.type === 'Identifier') {
    return callee.name;
  }
  if (callee.type === 'MemberExpression') {
    return getPropertyName(callee.property, callee.computed);
  }
  return null;
}

/**
 * Reads a function's method name and class body when it is a class method, or a class field holding an arrow.
 *
 * @param functionNode - The function.
 * @returns The method, or `null`.
 */
function getClassMethod(functionNode: FunctionNode): ClassMethod | null {
  const parent = functionNode.parent;
  if ((parent.type !== 'MethodDefinition' && parent.type !== 'PropertyDefinition') || parent.static) {
    return null;
  }
  const name = getPropertyName(parent.key, parent.computed);
  return name === null ? null : { classBody: parent.parent as ClassBody, name };
}

/**
 * Finds the class body that holds a node.
 *
 * @param node - The node.
 * @returns The class body, or `null`.
 */
function getEnclosingClassBody(node: Rule.Node): ClassBody | null {
  for (let current = node.parent; current; current = current.parent) {
    if (current.type === 'ClassBody') {
      return current;
    }
  }
  return null;
}

/**
 * Finds the function a node is directly in.
 *
 * @param node - The node.
 * @returns The function, or `null` at module level.
 */
function getEnclosingFunction(node: Rule.Node): FunctionNode | null {
  for (let current = node.parent; current; current = current.parent) {
    if (isFunctionNode(current)) {
      return current;
    }
  }
  return null;
}

/**
 * Names the load entry point a function is, if it is one.
 *
 * @param functionNode - The function.
 * @returns `onload`, `onloadAsync`, `onLayoutReady` or `CallbackLayoutReadyComponent`, or `null`.
 */
function getEntryName(functionNode: FunctionNode): null | string {
  const parent = functionNode.parent;
  if (parent.type === 'MethodDefinition' && !parent.static) {
    const name = getPropertyName(parent.key, parent.computed);
    return name !== null && LOAD_METHOD_NAMES.has(name) ? name : null;
  }

  if (parent.type === 'CallExpression' && isArgumentOf(functionNode, parent.arguments)) {
    const name = getCalleeName(parent);
    return name !== null && LAYOUT_READY_CALL_NAMES.has(name) ? name : null;
  }

  return parent.type === 'NewExpression' && isArgumentOf(functionNode, parent.arguments) && parent.callee.type === 'Identifier'
      && parent.callee.name === CALLBACK_LAYOUT_READY_COMPONENT_NAME
    ? CALLBACK_LAYOUT_READY_COMPONENT_NAME
    : null;
}

/**
 * Finds the call that runs a function at once, if any.
 *
 * @param functionNode - The function.
 * @returns The immediately invoking call, or the `invokeAsyncSafely()` call it is handed to; otherwise `null`.
 */
function getImmediateRunner(functionNode: FunctionNode): null | Rule.Node {
  const parent = functionNode.parent;
  if (parent.type !== 'CallExpression') {
    return null;
  }
  if (parent.callee === functionNode) {
    return parent;
  }
  if (isArgumentOf(functionNode, parent.arguments) && getCalleeName(parent) === INVOKE_ASYNC_SAFELY_NAME) {
    return parent;
  }
  return null;
}

/**
 * Reads a static property or key name.
 *
 * @param key - The key node.
 * @param isComputed - Whether the key is computed.
 * @returns The name, or `null` for a dynamic key.
 */
function getPropertyName(key: Node, isComputed: boolean): null | string {
  if (!isComputed && (key.type === 'Identifier' || key.type === 'PrivateIdentifier')) {
    return key.type === 'PrivateIdentifier' ? `#${key.name}` : key.name;
  }
  if (key.type === 'Literal' && typeof key.value === 'string') {
    return key.value;
  }
  return null;
}

/**
 * Finds the function a node runs in, stepping out of callbacks that run at once: an immediately invoked function and
 * the callback of `invokeAsyncSafely()`.
 *
 * @param node - The node.
 * @returns The function and the position in it.
 */
function getReach(node: Rule.Node): Reach {
  let position = node;
  let function_ = getEnclosingFunction(node);
  while (function_) {
    const runner = getImmediateRunner(function_);
    if (!runner) {
      break;
    }
    position = runner;
    function_ = getEnclosingFunction(runner);
  }
  return { functionNode: function_, position };
}

/**
 * Tells whether a function is one of a call's arguments.
 *
 * @param functionNode - The function.
 * @param callArguments - The call's arguments.
 * @returns Whether it is.
 */
function isArgumentOf(functionNode: FunctionNode, callArguments: readonly Node[]): boolean {
  return callArguments.includes(functionNode);
}

/**
 * Tells whether a node is a function.
 *
 * @param node - The node.
 * @returns Whether it is an arrow, a function declaration or a function expression.
 */
function isFunctionNode(node: Rule.Node): node is FunctionNode {
  return node.type === 'ArrowFunctionExpression' || node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression';
}

/**
 * Tells whether a call is made on a vault: `vault.x()` or `<anything>.vault.x()`.
 *
 * @param call - The call.
 * @returns Whether the callee's object is named `vault`.
 */
function isVaultMember(call: CallExpression): boolean {
  if (call.callee.type !== 'MemberExpression') {
    return false;
  }
  const calleeObject = call.callee.object;
  if (calleeObject.type === 'Identifier') {
    return calleeObject.name === VAULT_NAME;
  }
  if (calleeObject.type === 'MemberExpression') {
    return getPropertyName(calleeObject.property, calleeObject.computed) === VAULT_NAME;
  }
  return false;
}

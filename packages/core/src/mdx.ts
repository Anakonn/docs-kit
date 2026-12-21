import type { Nodes } from 'mdast';
import type { MdxJsxFlowElement, MdxJsxTextElement } from 'mdast-util-mdx';
import { Invalid } from './rules.js';

type Element = MdxJsxFlowElement | MdxJsxTextElement;
type Options = { required?: string[]; optional?: string[] };
const components = new Map<string, Options>([
  ['Steps', {}],
  ['Tabs', {}],
  ['CardGrid', {}],
  ['FileTree', {}],
  ['TabItem', { required: ['label'], optional: ['icon'] }],
  ['Aside', { optional: ['type', 'title'] }],
  ['Badge', { required: ['text'], optional: ['variant', 'size'] }],
  ['Icon', { required: ['name'], optional: ['label'] }],
  ['Code', { required: ['code', 'lang'], optional: ['title'] }],
  ['Card', { required: ['title'], optional: ['icon'] }],
  ['LinkButton', { required: ['href'], optional: ['variant', 'icon'] }],
  ['LinkCard', { required: ['title', 'href'], optional: ['description'] }],
]);
const tokens = new Set(['name', 'icon', 'lang', 'variant', 'size', 'type']);
const staticImport =
  /^import\s*\{\s*([A-Za-z]+(?:\s*,\s*[A-Za-z]+)*)\s*,?\s*\}\s*from\s*(['"])@astrojs\/starlight\/components\2\s*;?\s*$/;

function reject(node: Nodes, message: string): never {
  throw new Invalid('mdx/forbidden', message, node.position?.start);
}

function readImport(
  node: Extract<Nodes, { type: 'mdxjsEsm' }>,
  parent: Nodes | undefined,
  imported: Set<string>,
) {
  const match = staticImport.exec(node.value);
  if (!match || parent?.type !== 'root')
    reject(node, 'Only static, named Starlight component imports are allowed.');
  for (const name of match[1].split(/\s*,\s*/)) {
    if (!components.has(name) || imported.has(name))
      reject(node, 'Use an allowed component and import it only once.');
    imported.add(name);
  }
}

function attributes(node: Element, options: Options, allowed: readonly string[]) {
  const seen = new Set<string>();
  let fragment: string | undefined;
  for (const attr of node.attributes) {
    if (attr.type !== 'mdxJsxAttribute' || typeof attr.value !== 'string' || !attr.value.trim()) {
      reject(node, 'Use non-empty quoted attribute strings.');
    }
    const { name, value } = attr;
    if (seen.has(name) || !(options.required?.includes(name) || options.optional?.includes(name)))
      reject(node, 'Unknown or repeated attribute.');
    seen.add(name);
    if (tokens.has(name) && (!/^[a-z0-9-]+$/.test(value) || Object.hasOwn(Object.prototype, value)))
      reject(node, 'Use a lowercase component option.');
    if (name === 'href') {
      if (/^#[^#\s%?\\]+$/.test(value)) fragment = value.slice(1);
      else if (!allowed.includes(value))
        reject(node, 'Use a local heading or an explicitly allowed URL.');
    }
  }
  if (options.required?.some((key) => !seen.has(key)))
    reject(node, 'Missing a required component attribute.');
  return fragment;
}

function element(node: Nodes | undefined): node is Element {
  return node?.type === 'mdxJsxFlowElement' || node?.type === 'mdxJsxTextElement';
}

// MDX groups adjacent inline TabItems in an implicit paragraph. Lift only
// those items and whitespace, leaving all other structures for rejection.
function unwrapTabs(node: MdxJsxFlowElement) {
  const children: MdxJsxFlowElement['children'] = [];
  for (const child of node.children) {
    if (child.type !== 'paragraph') {
      children.push(child);
      continue;
    }
    for (const item of child.children) {
      if (item.type === 'text' && !item.value.trim()) continue;
      if (item.type !== 'mdxJsxTextElement' || item.name !== 'TabItem')
        reject(node, 'Tabs must contain only TabItem elements.');
      children.push({
        ...item,
        type: 'mdxJsxFlowElement',
        children: [{ type: 'paragraph', children: item.children }],
      });
    }
  }
  node.children = children;
}

function checkTabs(node: Element, parent?: Nodes) {
  if (node.name === 'TabItem' && (!element(parent) || parent.name !== 'Tabs'))
    reject(node, 'Place TabItem directly inside Tabs.');
  if (
    node.name === 'Tabs' &&
    (!node.children.length || !node.children.every((c) => element(c) && c.name === 'TabItem'))
  )
    reject(node, 'Tabs must contain only TabItem elements.');
}

export function mdxGuard(allowed: readonly string[]) {
  const imported = new Set<string>();
  return (node: Nodes, parent?: Nodes): string | undefined => {
    if (node.type === 'mdxjsEsm') readImport(node, parent, imported);
    else if (element(node)) {
      if (node.name === 'Tabs' && node.type === 'mdxJsxFlowElement') unwrapTabs(node);
      const options = node.name && components.get(node.name);
      if (!options || !node.name || !imported.has(node.name))
        reject(node, 'Use an imported Starlight component.');
      checkTabs(node, parent);
      return attributes(node, options, allowed);
    } else if (node.type.startsWith('mdx') || node.type === 'html')
      reject(node, 'Expressions and raw HTML are not allowed.');
    return undefined;
  };
}

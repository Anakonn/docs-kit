import { posix } from 'node:path';
import type { Root, Nodes, Link, Image } from 'mdast';
import GithubSlugger from 'github-slugger';
import { toString } from 'mdast-util-to-string';
import { mdxGuard } from './mdx.js';
import { Invalid, start, assetPattern, documentPattern, rootOf, type Point } from './rules.js';
import type { Input } from './types.js';

export type Reference = {
  kind: 'document' | 'asset' | 'repository';
  path: string;
  anchor: string;
  at: Point;
};
export type LinkVisitor = (node: Link | Image, ref: Reference) => void;

function relative(url: string, at: Point) {
  const [file, anchor = '', ...others] = url.split('#');
  if (
    !url ||
    file.startsWith('/') ||
    /[%?\\\s]/.test(url) ||
    file.includes(':') ||
    others.length ||
    (url.includes('#') && !anchor)
  ) {
    throw new Invalid(
      'link/outside-target',
      'Use a relative source path with an optional heading ID.',
      at,
    );
  }
  return { file, anchor };
}

function reference(
  node: Link | Image,
  from: string,
  root: string,
  files: readonly string[],
): Reference | undefined {
  const at = node.position?.start ?? start;
  if (external(node, at)) return;
  const { file, anchor } = relative(node.url, at);
  const path = file ? posix.join(posix.dirname(from), file) : from;
  if (node.type === 'link' && files.includes(path)) return { kind: 'repository', path, at, anchor };
  if (!path.startsWith(root + '/'))
    throw new Invalid('link/outside-target', 'Keep links inside the selected source directory.', at);
  const rel = path.slice(root.length + 1);
  if (node.type === 'image' || rel.startsWith('assets/')) {
    if (
      !assetPattern.test(rel) ||
      anchor ||
      path.length > 255 ||
      (node.type === 'image') === rel.endsWith('.pdf')
    ) {
      throw new Invalid(
        'asset/invalid',
        'Use image syntax for images and links for PDF files in assets/.',
        at,
      );
    }
    return { kind: 'asset', path, anchor, at };
  }
  if (!documentPattern.test(rel))
    throw new Invalid('link/broken', 'Link to a Markdown or MDX source file.', at);
  return { kind: 'document', path, anchor, at };
}

// The same traversal checks both the authoring parser and the renderer input.
export function scan(
  tree: Root,
  from: string,
  source: Pick<Input, 'target' | 'policy'>,
  onLink?: LinkVisitor,
) {
  const root = rootOf(source.target);
  const guard = mdxGuard(source.policy.allowedLinks);
  const headings = new Set<string>();
  const links: Reference[] = [];
  const slugger = new GithubSlugger();
  function visit(node: Nodes, parent?: Nodes) {
    const at = node.position?.start ?? start;
    const fragment = guard(node, parent);
    if (fragment) links.push({ kind: 'document', path: from, anchor: fragment, at });
    if (node.type === 'heading') {
      if (node.depth === 1)
        throw new Invalid('frontmatter/invalid', 'Keep one title and start sections at level two.', at);
      headings.add(slugger.slug(toString(node)));
    }
    if (node.type === 'definition' || node.type === 'imageReference' || node.type === 'linkReference') {
      throw new Invalid('link/broken', 'Use inline links instead of reference definitions.', at);
    }
    if (node.type === 'link' || node.type === 'image') {
      const ref = reference(node, from, root, source.policy.repositoryFiles);
      if (ref) {
        links.push(ref);
        onLink?.(node, ref);
      }
    }
    if ('children' in node) for (const child of node.children) visit(child, node);
  }
  visit(tree);
  return { links, headings };
}

function external(node: Link | Image, at: Point) {
  if (
    node.type === 'link' &&
    /^https:\/\/[^/\\\s]/.test(node.url) &&
    URL.canParse(node.url) &&
    !node.url.includes('\\')
  ) {
    const url = new URL(node.url);
    if (!url.username && !url.password) return true;
  }
  if (node.type === 'image' && (!node.alt?.trim() || /^(?:\/|[a-z]+:)/i.test(node.url))) {
    throw new Invalid('asset/invalid', 'Supply image alt text and a local image in assets/.', at);
  }

  return false;
}

// Bridge for the matching renderer. Keep the public snapshot API framework-free.
import type { Root } from 'mdast';
import type { Input, Snapshot, Document } from './types.js';
import { scan } from './tree.js';
import { Invalid } from './rules.js';

export {
  compare,
  rootOf,
  menuUrl,
  sortDiagnostics,
  MiB,
  documentPattern,
  assetPattern,
} from './rules.js';

export function pageBase(service: string, target: Input['target']) {
  return (target.audience === 'internal' ? '/' : '/' + target.locale + '/') + service + '/';
}

export function pageUrl(snapshot: Snapshot, doc: Document) {
  return pageBase(snapshot.service, snapshot.target) + (doc.slug ? doc.slug + '/' : '');
}

export function assetUrl(asset: Snapshot['assets'][number]) {
  return (
    '/doc-assets/' +
    asset.sha256 +
    '.' +
    asset.path
      .split('.')
      .at(-1)!
      .replace(/^jpeg$/, 'jpg')
  );
}

export type Resolver = {
  page: (doc: Document) => string;
  repository: (file: string) => string;
  asset?: (url: string) => string;
};
export function prepareTree(
  tree: Root,
  doc: Document,
  snapshot: Snapshot,
  policy: Input['policy'],
  resolver?: Resolver,
) {
  scan(tree, doc.path, { target: snapshot.target, policy }, (node, ref) => {
    const hash = ref.anchor ? '#' + ref.anchor : '';
    if (ref.kind === 'repository') {
      if (resolver) {
        node.url = resolver.repository(ref.path) + hash;
        return;
      }
      // Standalone previews never expose the repository file.
      Object.assign(node, { type: 'text', value: ref.path + hash });
      Reflect.deleteProperty(node, 'children');
      Reflect.deleteProperty(node, 'url');
      Reflect.deleteProperty(node, 'title');
    } else if (ref.kind === 'asset') {
      const asset = snapshot.assets.find((a) => a.path === ref.path);
      if (!asset) throw new Invalid('asset/invalid', 'Asset not selected.');
      node.url = resolver?.asset?.(assetUrl(asset)) ?? assetUrl(asset);
    } else {
      const page = snapshot.documents.find((d) => d.path === ref.path);
      if (!page) throw new Invalid('link/broken', 'Page not selected.');
      node.url =
        (node.url.startsWith('#') ? '' : (resolver?.page(page) ?? pageUrl(snapshot, page))) + hash;
    }
  });
  if (doc.tags.length)
    tree.children.push({
      type: 'paragraph',
      data: { hProperties: { className: ['docs-kit-tags'] } },
      children: doc.tags.flatMap((tag) => [
        { type: 'inlineCode' as const, value: tag },
        { type: 'text' as const, value: ' ' },
      ]),
    });
}

import type { Document, Snapshot, Input } from '@anakonn/docs-core';
import { compare, pageUrl } from '@anakonn/docs-core/compiler';

export type Job = { snapshot: Snapshot; policy: Input['policy']; search: boolean };

export function sourceFile(snapshot: Snapshot, doc: Document) {
  // Preserve the normalized slug even for a nested index or region subtag.
  const path = pageUrl(snapshot, doc);
  return 'src/content/docs' + path + 'index.' + doc.format;
}

function label(snapshot: Snapshot, doc: Document, text: string) {
  if (!doc.draft) return text;
  return (snapshot.target.locale.startsWith('ko') ? '[초안] ' : '[Draft] ') + text;
}

export function sidebar(snapshot: Snapshot) {
  const { metadata, documents } = snapshot;
  const items = [
    ...documents.map((d) => ({
      ...d.sidebar,
      key: d.slug,
      item: { slug: pageUrl(snapshot, d).slice(1, -1), label: label(snapshot, d, d.sidebar.label) },
    })),
    ...metadata.links.map((l) => ({ ...l, key: l.url, item: { link: l.url, label: l.label } })),
  ].sort((a, b) => a.order - b.order || compare(a.key, b.key));
  return metadata.groups.map(({ id, label }) => ({
    label,
    items: items.filter((i) => i.group === id).map((i) => i.item),
  }));
}

export function content(snapshot: Snapshot, index: number) {
  const doc = snapshot.documents[index];
  function adjacent(neighbor?: Document) {
    return neighbor
      ? { link: pageUrl(snapshot, neighbor), label: label(snapshot, neighbor, neighbor.sidebar.label) }
      : false;
  }
  const header = {
    title: label(snapshot, doc, doc.title),
    description: doc.description,
    prev: adjacent(snapshot.documents[index - 1]),
    next: adjacent(snapshot.documents[index + 1]),
    pagefind: !doc.draft,
  };
  return ['---', JSON.stringify(header), '---', '', doc.body, ''].join('\n');
}

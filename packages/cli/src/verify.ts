import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parse, type DefaultTreeAdapterTypes as Html } from 'parse5';
import { assetUrl, pageUrl } from '@anakonn/docs-core/compiler';
import type { Snapshot } from '@anakonn/docs-core';
import { fail } from './model.js';

function requireOutput(ok: boolean, path?: string) {
  if (!ok)
    fail(
      'build/failed',
      'The generated pages, navigation, attachments or search index did not pass verification.',
      path,
    );
}

function inspectPage(html: string) {
  const menu = new Set<string>(),
    ids = new Set<string>(),
    links = new Set<string>();
  let titles = 0;
  function visit(node: Html.Node, sidebar = false) {
    if ('tagName' in node) {
      const attrs = new Map(node.attrs.map((a) => [a.name, a.value]));
      if (node.tagName === 'h1') titles++;
      if (node.tagName === 'nav' && attrs.get('class')?.split(' ').includes('sidebar')) sidebar = true;
      const id = attrs.get('id');
      if (id) ids.add(id);
      const url = node.tagName === 'img' ? attrs.get('src') : attrs.get('href');
      if (node.tagName === 'a' && url && sidebar) menu.add(url);
      if (url) links.add(url);
    }
    if ('childNodes' in node) for (const child of node.childNodes) visit(child, sidebar);
  }
  visit(parse(html));
  return { menu, ids, links, titles };
}

function verifyIndex(dir: string, count: number) {
  const path = join(dir, 'pagefind');
  type Entry = { languages: Record<string, { hash: string; page_count: number }> };
  const index = JSON.parse(readFileSync(join(path, 'pagefind-entry.json'), 'utf8')) as Entry;
  const languages = Object.values(index.languages);
  requireOutput(languages.length === 1 && languages[0].page_count === count);
  for (const file of ['pagefind.js', 'pagefind.' + languages[0].hash + '.pf_meta']) {
    requireOutput(statSync(join(path, file)).size > 0);
  }
  requireOutput(readdirSync(join(path, 'fragment')).some((f) => f.endsWith('.pf_fragment')));
}

function verifyAssets(dir: string, snapshot: Snapshot) {
  const names = new Map(snapshot.assets.map((a) => [assetUrl(a), a.sha256]));
  const output = readdirSync(join(dir, 'doc-assets'));
  requireOutput(output.length === names.size);
  for (const name of output) {
    const hash = createHash('sha256')
      .update(readFileSync(join(dir, 'doc-assets', name)))
      .digest('hex');
    requireOutput(names.get('/doc-assets/' + name) === hash);
  }
}

export function verifyOutput(dir: string, snapshot: Snapshot, search: boolean) {
  const pages = new Map(snapshot.documents.map((doc) => [pageUrl(snapshot, doc), doc]));
  const menu = [...pages.keys(), ...snapshot.metadata.links.map((l) => l.url)];
  const ids = new Map<string, Set<string>>();
  const headings: { file: string; hash: string; path: string }[] = [];
  for (const [url, doc] of pages) {
    const page = inspectPage(readFileSync(join(dir, url, 'index.html'), 'utf8'));
    requireOutput(
      page.titles === 1 && page.menu.size === menu.length && menu.every((link) => page.menu.has(link)),
      doc.path,
    );
    ids.set(url, page.ids);
    for (const link of page.links) {
      const [file, hash] = link.split('#');
      if (hash && (!file || pages.has(file)))
        headings.push({ file: file || url, hash: decodeURIComponent(hash), path: doc.path });
    }
    for (const asset of snapshot.assets) {
      if (doc.assets.includes(asset.path)) requireOutput(page.links.has(assetUrl(asset)), doc.path);
    }
  }
  for (const { file, hash, path } of headings) requireOutput(ids.get(file)?.has(hash) === true, path);
  verifyAssets(dir, snapshot);
  if (search) verifyIndex(dir, snapshot.documents.length);
}

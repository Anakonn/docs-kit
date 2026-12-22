import { mkdir, writeFile, mkdtemp, lstat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { prepareTree } from '@anakonn/docs-core/compiler';
import { failure, success, type SiteResult } from '@anakonn/docs-core/integration';
import type { Root } from 'mdast';
import type { SitePlan, Stage, Workspace, Catalog, Page, RenderSource, Publication } from './types.js';
import { safePath, hash } from './util.js';

type Manifest = { catalog: Catalog; sources: RenderSource[]; publication?: Publication };
const manifestName = 'docs-kit.render.json';
function markup(plan: SitePlan, page: Page) {
  const source = plan.sources.find((x) => x.pin.id === page.source)!;
  const doc = source.snapshot.documents.find((d) => source.routes[d.path] === page.route);
  const nav = plan.catalog.navigation
    .flatMap((s) => s.items)
    .filter((i) => !i.external && plan.catalog.pages.some((p) => p.route === i.href && !p.home));
  const at = nav.findIndex((i) => i.href === page.route);
  const adjacent = (index: number) =>
    at >= 0 && nav[index]
      ? { link: (plan.publication?.base ?? '') + nav[index].href, label: nav[index].label }
      : false;
  const header = {
    title: page.title,
    description: page.description,
    pagefind: page.searchable,
    prev: adjacent(at - 1),
    next: adjacent(at + 1),
  };
  const body =
    doc?.body ??
    source.snapshot.metadata.description.replace(/[^a-z0-9\s]/giu, (c) => '&#' + c.codePointAt(0) + ';');
  return Buffer.from(['---', JSON.stringify(header), '---', '', body, ''].join('\n'));
}

async function put(root: string, path: string, bytes: Uint8Array) {
  if (!safePath(path)) throw Error('Invalid output path.');
  const dest = join(root, path);
  await mkdir(dirname(dest), { recursive: true });
  await writeFile(dest, bytes, { flag: 'wx', mode: 0o600 });
}
export async function stageSite(plan: SitePlan, workspace: Workspace): Promise<SiteResult<Stage>> {
  try {
    const base = resolve(workspace.root, '.generated');
    await mkdir(base, { recursive: true });
    if (!(await lstat(base)).isDirectory())
      return failure('stage', 'site/workspace', 'Use a real staging directory.');
    const root = await mkdtemp(join(base, 'site-'));
    for (const [file, bytes] of plan.files) {
      const digest = plan.attachments.get(file.slice(6));
      if (digest && hash(bytes) !== digest)
        return failure('stage', 'output/asset', 'Attachment changed before writing.');
      await put(root, file, bytes);
    }
    const { catalog, sources } = plan;
    for (const page of catalog.pages)
      if (page.source !== 'local') await put(root, page.file, markup(plan, page));
    await put(
      root,
      manifestName,
      Buffer.from(JSON.stringify({ catalog, sources, publication: plan.publication })),
    );
    return success({ root, catalog, routes: catalog.pages.map((p) => p.route) });
  } catch {
    return failure('stage', 'site/workspace', 'Could not write a fresh site workspace.');
  }
}

function sidebar(catalog: Catalog) {
  type Entry = { link: string; label: string };
  return catalog.navigation.flatMap<Entry | { label: string; items: Entry[] }>((block) => {
    const items = block.items.map((i) => ({ link: i.href, label: i.label }));
    return block.label ? [{ label: block.label, items }] : items;
  });
}

// Read from the isolated build directory, exclusively in the Astro config.
// The source snapshot must never be imported by client-side components.
export function loadStage(root = process.cwd()) {
  const { sources, catalog, publication } = JSON.parse(
    readFileSync(join(root, manifestName), 'utf8'),
  ) as Manifest;
  const pages = new Map(
    catalog.pages.filter((p) => p.source !== 'local' && !p.home).map((p) => [p.file, p]),
  );
  const inspected = new Set<string>();
  function guard() {
    return (tree: Root, file: { path: string }) => {
      const name = relative(root, file.path);
      const page = pages.get(name);
      if (!page) return;
      const source = sources.find((s) => s.pin.id === page.source)!;
      const doc = source.snapshot.documents.find((d) => source.routes[d.path] === page.route)!;
      const { repository, commitSha } = source.pin;
      const base = publication?.base ?? '';
      prepareTree(tree, doc, source.snapshot, source.policy, {
        page: (d) => base + source.routes[d.path],
        asset: (url) => base + url,
        repository: (path) => {
          if (publication) throw Error('Private link');
          return 'https://github.com/' + repository + '/blob/' + commitSha + '/' + path;
        },
      });
      inspected.add(name);
    };
  }
  const integration = {
    name: 'docs-kit-compiler-check',
    hooks: {
      'astro:build:done': () => {
        if (inspected.size !== pages.size)
          throw new Error('Not every imported page passed through the Docs Kit compiler guard.');
      },
    },
  };
  // Without any data-pagefind-body element, Pagefind would index the entire site.
  const hasSearch = catalog.pages.some((page) => page.searchable);
  return { catalog, publication, guard, sidebar: sidebar(catalog), integration, hasSearch };
}

import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { parse, type DefaultTreeAdapterTypes as Html } from 'parse5';
import { success, failure, type SiteResult, type SiteIssue } from '@anakonn/docs-core/integration';
import { canonical, digest, hash, issue } from './util.js';
import type { BuildOutput, Receipt, SitePlan } from './types.js';

function inspect(bytes: Uint8Array) {
  const ids = new Set<string>(),
    links = new Set<string>(),
    menu = new Set<string>();
  let titles = 0,
    language = '';
  function visit(node: Html.Element, sidebar: boolean) {
    const attrs = new Map(node.attrs.map((a) => [a.name, a.value]));
    if (node.tagName === 'html') language = attrs.get('lang') ?? '';
    if (node.tagName === 'h1') titles++;
    const id = attrs.get('id');
    if (id) ids.add(id);
    if (node.tagName === 'nav' && attrs.get('class')?.split(/\s/).includes('sidebar')) sidebar = true;
    const ref =
      node.tagName === 'a' ? attrs.get('href') : node.tagName === 'img' ? attrs.get('src') : undefined;
    // Only the site theme can inline icons. Imported sources still pass the compiler guard.
    if (
      ref &&
      !(node.tagName === 'img' && /^data:image\/(?:svg\+xml|png|gif|webp|jpeg)(?:;[^,]*)?,/i.test(ref))
    ) {
      links.add(ref);
      if (sidebar) menu.add(ref);
    }
    return sidebar;
  }
  function walk(node: Html.Node, sidebar = false) {
    if ('tagName' in node) sidebar = visit(node, sidebar);
    if ('childNodes' in node) for (const child of node.childNodes) walk(child, sidebar);
  }
  walk(parse(Buffer.from(bytes).toString()));
  return { ids, links, titles, menu, language };
}

type Output = {
  hashes: Map<string, string>;
  html: Map<string, ReturnType<typeof inspect>>;
  fragments: string[];
};
async function collect(root: string, forbidden: readonly string[] = []) {
  function scan(text: string) {
    const value = text.toLowerCase();
    if (forbidden.some((word) => word && value.includes(word.toLowerCase())))
      throw Error('Private data in build');
  }
  const output: Output = { hashes: new Map(), html: new Map(), fragments: [] };
  async function walk(path: string) {
    for (const entry of await readdir(join(root, path), { withFileTypes: true })) {
      const file = path + entry.name;
      if (entry.isDirectory()) {
        await walk(file + '/');
        continue;
      }
      if (!entry.isFile()) throw Error('Expected regular files');
      const bytes = await readFile(join(root, file));
      output.hashes.set(file, hash(bytes));
      if (forbidden.length) {
        scan(file);
        scan(bytes.toString());
      }
      if (file.endsWith('.html')) {
        const route = canonical('/' + file);
        if (output.html.has(route)) throw Error('Duplicate HTML route');
        output.html.set(route, inspect(bytes));
      }
      if (file.endsWith('.pf_fragment')) {
        const raw = gunzipSync(bytes, { maxOutputLength: 32 * 1024 * 1024 }).toString();
        if (!raw.startsWith('pagefind_dcd')) throw Error('Invalid Pagefind format');
        scan(raw);
        const item = JSON.parse(raw.slice(12)) as { url: string };
        output.fragments.push(item.url);
      }
    }
  }
  await walk('');
  return output;
}
function same(a: readonly string[], b: readonly string[]) {
  const set = new Set(b);
  return a.length === b.length && new Set(a).size === a.length && a.every((x) => set.has(x));
}
function validatePages(plan: SitePlan, out: Output, errors: SiteIssue[]) {
  const expected = new Set(
    [...plan.catalog.pages.map((p) => p.route), ...plan.extraRoutes].map(canonical),
  );
  for (const route of out.html.keys())
    if (!expected.has(route) && route !== '/404.html')
      errors.push(issue('verify', 'output/unexpected', 'Unexpected HTML output.', undefined, route));
  const routes = new Set(
    [...expected, ...out.hashes.keys()].map((x) => (x.startsWith('/') ? x : '/' + x)),
  );
  const nav = plan.catalog.navigation.flatMap((s) => s.items.map((i) => i.href));
  for (const route of expected) {
    const html = out.html.get(route);
    if (!html || html.titles !== 1) {
      errors.push(issue('verify', 'output/unexpected', 'Expected one page title.', undefined, route));
      continue;
    }
    const pub = plan.publication;
    if (pub && html.language.toLowerCase() !== pub.locale.toLowerCase())
      errors.push(issue('verify', 'output/language', 'Unexpected HTML language.', undefined, route));
    const href = (x: string) => (pub && x.startsWith('/') ? pub.base + x : x);
    if (html.menu.size && nav.some((x) => !html.menu.has(href(x))))
      errors.push(issue('verify', 'nav/unknown', 'Incomplete Starlight menu.', undefined, route));
    validateLinks(route, html.links, routes, out, errors, pub);
  }
}
function validSwitch(pub: NonNullable<SitePlan['publication']>, page: string, path: string) {
  return (
    Object.values(pub.translations[page] ?? {}).includes(path) ||
    pub.locales.some((l) => path === '/' + l + '/')
  );
}
function validateLinks(
  route: string,
  links: Set<string>,
  routes: Set<string>,
  out: Output,
  errors: SiteIssue[],
  pub?: SitePlan['publication'],
) {
  for (const ref of links) {
    if (/^(?:https?:|mailto:|tel:|\/\/)/i.test(ref)) continue;
    const page = route === '/' ? route : route + '/';
    const base = pub?.base ?? '';
    const link = new URL(ref, 'https://site.invalid' + base + page);
    if (pub && !link.pathname.startsWith(base + '/')) {
      if (validSwitch(pub, page, link.pathname)) continue;
      errors.push(issue('verify', 'link/unpublished', 'Invalid link outside locale.', undefined, route));
      continue;
    }
    const path = link.pathname.slice(base.length);
    const target = canonical(path);
    if (!routes.has(target) && !routes.has(path))
      errors.push(
        issue('verify', 'link/unpublished', 'Missing local link: ' + target, undefined, route),
      );
    else if (
      link.hash &&
      out.html.has(target) &&
      !out.html.get(target)!.ids.has(decodeURIComponent(link.hash.slice(1)))
    )
      errors.push(issue('verify', 'link/fragment', 'Missing heading: ' + link.hash, undefined, route));
  }
}
function validateFiles(plan: SitePlan, out: Output, issues: SiteIssue[]) {
  const common = new Set(
    [...plan.files.keys()].filter((k) => k.startsWith('public/')).map((k) => k.slice(7)),
  );
  for (const [file, h] of out.hashes) {
    if (file.startsWith('doc-assets/') && plan.attachments.get('/' + file) !== h)
      issues.push(issue('verify', 'output/asset', 'Unexpected or changed attachment.', undefined, file));
    else if (
      file.endsWith('.map') ||
      !(
        common.has(file) ||
        /^(_astro\/|pagefind\/|sitemap(-[a-z0-9]+)?\.xml$)/.test(file) ||
        file.endsWith('.html')
      )
    )
      issues.push(issue('verify', 'output/unexpected', 'Unexpected output file.', undefined, file));
  }
  for (const file of common)
    if (out.hashes.get(file) !== hash(plan.files.get('public/' + file)!))
      issues.push(issue('verify', 'output/asset', 'Missing or modified static file.', undefined, file));
}
type SearchEntry = { languages: Record<string, { page_count: number; hash: string; wasm?: string }> };
async function searchFiles(plan: SitePlan, root: string, out: Output, count: number) {
  const names = out.hashes;
  if (count === 0) return !Array.from(names.keys()).some((file) => file.startsWith('pagefind/'));
  if (!names.has('pagefind/pagefind.js') || !names.has('pagefind/pagefind-entry.json')) return false;
  const entry = JSON.parse(
    await readFile(join(root, 'pagefind/pagefind-entry.json'), 'utf8'),
  ) as SearchEntry;
  const locales = Object.keys(entry.languages);
  if (locales.length !== 1 || locales[0].toLowerCase() !== plan.config.locale.toLowerCase())
    return false;
  const info = entry.languages[locales[0]];
  if (info.page_count !== count || !names.has('pagefind/wasm.' + (info.wasm ?? 'unknown') + '.pagefind'))
    return false;
  const meta = 'pagefind/pagefind.' + info.hash + '.pf_meta';
  return names.has(meta) && !Array.from(names.keys()).some((f) => f.endsWith('.pf_meta') && f !== meta);
}
export async function verifyOutput(plan: SitePlan, output: BuildOutput): Promise<SiteResult<Receipt>> {
  try {
    const privateText = plan.publication
      ? [
          'docs/internal/',
          'docs-kit.render.json',
          'docs-kit.config.json',
          ...plan.sources.flatMap((s) => [s.pin.repository, s.pin.commitSha, s.pin.treeSha]),
        ]
      : [];
    const out = await collect(output.root, [...privateText, ...(output.forbiddenText ?? [])]);
    const errors: SiteIssue[] = [];
    validatePages(plan, out, errors);
    validateFiles(plan, out, errors);
    const indexed = plan.catalog.pages.filter((p) => p.searchable).map((p) => p.route);
    if (!same(indexed, out.fragments) || !(await searchFiles(plan, output.root, out, indexed.length)))
      errors.push(issue('verify', 'output/search', 'Pagefind routes do not match the published pages.'));
    for (const [term, expected] of Object.entries(output.queries ?? {})) {
      if (!output.search || !same(await output.search(term), expected))
        errors.push(issue('verify', 'output/search', 'Unexpected results for a search probe.'));
    }
    if (errors.length) return { ok: false, diagnostics: errors };
    return success({
      ...plan.counts,
      pages: plan.catalog.pages.length,
      assets: plan.attachments.size,
      indexed: indexed.length,
      files: out.hashes.size,
      digest: digest(out.hashes),
      catalogDigest: hash(JSON.stringify(plan.catalog)),
      assetDigest: digest(plan.attachments),
    });
  } catch {
    return failure(
      'verify',
      'output/unexpected',
      'Could not read the final pages, files or search fragments.',
    );
  }
}

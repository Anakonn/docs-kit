import {
  failure,
  success,
  type SiteIssue,
  type SourceBundle,
  type SiteResult,
} from '@anakonn/docs-core/integration';
import { addSource, byIssue, type Builder } from './source.js';
import { checkSite } from './config.js';
import { navigation } from './navigation.js';
import { canonical, docSlug, issue, safePath, contentDir } from './util.js';
import type { LocalSite, SiteConfig, SitePlan, LocaleConfig } from './types.js';

function reservation(local: LocalSite, issues: SiteIssue[]) {
  const occupied = new Map<string, string>();
  const reserved = ['/_astro/', '/pagefind/', '/doc-assets/', ...(local.reserved ?? [])].map(canonical);
  return (route: string, owner: string, asset = false) => {
    const id = canonical(route);
    const restricted = reserved.find((prefix) => id === prefix || id.startsWith(prefix + '/'));
    const other = occupied.get(id) ?? (asset && restricted === '/doc-assets' ? undefined : restricted);
    if (other !== undefined)
      issues.push(
        issue(
          'plan',
          'route/collision',
          'Route owned by both ' + other + ' and ' + owner + '.',
          undefined,
          route,
        ),
      );
    occupied.set(id, owner);
  };
}
function addLocal(ctx: Builder, local: LocalSite) {
  const { plan, issues, reserve, hidden } = ctx;

  for (const path of local.extraRoutes ?? []) reserve(path, 'site:' + path);
  for (const page of local.pages) {
    const { file, route, title } = page;
    if (
      !/^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)*$/.test(route) ||
      !file.startsWith(contentDir) ||
      !local.files.has(file)
    )
      issues.push(issue('plan', 'site/local', 'Invalid local file or route.', 'local', route));
    reserve(route, 'local:' + file);
    const slug = docSlug(route);
    const exclude = hidden.delete('local:' + slug);
    if (page.draft) plan.counts.drafts++;
    if (exclude) plan.counts.hidden++;
    if (exclude || page.draft) {
      plan.excluded.push(route);
      continue;
    }
    plan.catalog.pages.push({
      file,
      route,
      title,
      slug,
      source: 'local',
      description: page.description ?? title,
      order: page.order ?? 100,
      label: page.label ?? title,
      searchable: page.searchable !== false,
      home: false,
      tags: [],
      group: page.group ?? '',
    });
  }
  addLocalFiles(ctx, local);
}
function checkOwners(local: LocalSite, issues: SiteIssue[]) {
  const known = new Set(local.pages.map((p) => p.route));
  const owners = new Map(Object.entries(local.owners ?? {}));
  for (const [file, refs] of owners) {
    if (
      !file.startsWith('public/') ||
      !local.files.has(file) ||
      !refs.length ||
      refs.some((r) => !known.has(r))
    )
      issues.push(issue('plan', 'asset/owner', 'Invalid local file ownership.', 'local', file));
  }

  return owners;
}
function addLocalFiles({ plan, issues, reserve }: Builder, local: LocalSite) {
  const owners = checkOwners(local, issues);
  const visible = new Set(plan.catalog.pages.map((p) => p.route));
  if (!visible.has('/'))
    issues.push(issue('plan', 'site/home', 'Publish the local site home.', 'local', '/'));
  const selected = new Set(plan.catalog.pages.map((p) => p.file));
  for (const [file, data] of local.files) {
    if (
      !safePath(file) ||
      /^(?:\.|tmp\/|node_modules\/|dist\/)/.test(file) ||
      file.split('/').some((part) => ['.wtmp', '.runtime', '.generated'].includes(part))
    ) {
      issues.push(issue('plan', 'site/local', 'Disallowed workspace input.'));
      continue;
    }
    if (file.startsWith(contentDir) && !selected.has(file)) continue;
    if (file.startsWith('public/')) {
      reserve(file.slice(6), 'local:' + file);
      const refs = owners.get(file);
      if (refs && !refs.some((r) => visible.has(r))) continue;
    }
    plan.files.set(file, Uint8Array.from(data));
  }
}

export function prepareSite(
  config: SiteConfig,
  local: LocalSite,
  bundles: readonly SourceBundle[] = [],
): SiteResult<SitePlan> {
  const checked = checkSite(config);
  if (!checked.ok) return checked;
  return assemble(config, local, bundles);
}

export function assemble(
  config: SiteConfig | LocaleConfig,
  local: LocalSite,
  bundles: readonly SourceBundle[],
): SiteResult<SitePlan> {
  const byId = new Map(bundles.map((b) => [b.pin.id, b]));
  if (
    byId.size !== bundles.length ||
    config.sources.length !== bundles.length ||
    config.sources.some((s) => !byId.has(s.id))
  )
    return failure('validate', 'site/source-identity', 'Expected exactly one bundle per source.');
  const plan: SitePlan = {
    config: structuredClone(config),
    catalog: { services: [], pages: [], navigation: [] },
    sources: [],
    files: new Map(),
    attachments: new Map(),
    excluded: [],
    extraRoutes: local.extraRoutes ?? [],
    counts: { drafts: 0, hidden: 0 },
  };
  const issues: SiteIssue[] = [];
  const hidden = new Set((config.hidden ?? []).map((h) => h.source + ':' + h.slug));
  const ctx = { plan, hidden, issues, reserve: reservation(local, issues) };
  addLocal(ctx, local);
  for (const source of config.sources) addSource(ctx, source, byId.get(source.id)!);
  for (const key of hidden)
    issues.push(issue('plan', 'policy/stale-hidden', 'Review renamed or removed hidden source: ' + key));
  if (config.audience === 'internal')
    plan.catalog.navigation = navigation(
      config,
      plan.catalog.pages,
      plan.sources,
      local.pages.map((p) => p.route),
      issues,
    );
  return issues.length ? { ok: false, diagnostics: issues.sort(byIssue) } : success(plan);
}

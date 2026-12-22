import { selectContent, validateSource, type Input } from '@anakonn/docs-core';
import { assetUrl, compare } from '@anakonn/docs-core/compiler';
import {
  parseJSON,
  authorConfig,
  references,
  type SourceBundle,
  type SiteIssue,
} from '@anakonn/docs-core/integration';
import type { SourceConfig, Page, RenderSource, SitePlan } from './types.js';
import { hash, issue, pageFile } from './util.js';

export type Builder = {
  plan: SitePlan;
  issues: SiteIssue[];
  hidden: Set<string>;
  reserve: (route: string, owner: string, asset?: boolean) => void;
};

function validPin(source: SourceConfig, { pin, configBytes }: SourceBundle) {
  return (
    pin.id === source.id &&
    pin.repository === source.repository &&
    pin.repositoryId === source.repositoryId &&
    [pin.commitSha, pin.treeSha].every((x) => /^[a-f0-9]{40}$/.test(x)) &&
    configBytes.byteLength <= 1048576
  );
}
function inputFor(
  source: SourceConfig,
  b: SourceBundle,
  { locale, audience }: SitePlan['config'],
): Input | undefined {
  const { pin, existingRootFiles, files } = b;
  if (!validPin(source, b)) return;
  try {
    const author = authorConfig(parseJSON(b.configBytes));
    if (author.service !== pin.id) return;
    if (audience === 'public') {
      if (existingRootFiles.length || !author.public?.locales.includes(locale)) return;
      const allowed = author.public.allowedLinks ?? [];
      return {
        service: source.id,
        files,
        target: { audience, locale },
        policy: {
          repositoryFiles: [],
          allowedLinks: (source.allowedLinks ?? []).filter((link) => allowed.includes(link)),
        },
      };
    }
    if (author.internal?.locale !== locale) return;
    const { repositoryFiles = [], allowedLinks = [] } = author.internal;
    const permitted = (source.repositoryFiles ?? []).filter((path) => repositoryFiles.includes(path));
    if (permitted.some((path) => !existingRootFiles.includes(path))) return;
    return {
      service: source.id,
      files,
      target: { audience: 'internal', locale },
      policy: {
        repositoryFiles: permitted,
        allowedLinks: (source.allowedLinks ?? []).filter((link) => allowedLinks.includes(link)),
      },
    };
  } catch {
    return;
  }
}

function routeOf(s: SourceConfig, slug: string) {
  if (s.overrides && Object.hasOwn(s.overrides, slug)) return s.overrides[slug];
  return s.basePath + (slug ? slug + '/' : '');
}
function checkOverrides(
  ctx: Builder,
  source: SourceConfig,
  documents: RenderSource['snapshot']['documents'],
) {
  for (const key of Object.keys(source.overrides ?? {})) {
    if (!documents.some((d) => d.slug === key))
      ctx.issues.push(issue('plan', 'route/unknown', 'No such override target.', source.id, key));
  }
}
function select(ctx: Builder, source: SourceConfig, input: Input): RenderSource['snapshot'] | undefined {
  const all = validateSource(input);
  if (!all.ok) {
    ctx.issues.push(
      ...all.diagnostics.map((d) => ({ ...d, stage: 'validate' as const, source: source.id })),
    );
    return;
  }
  const { documents, metadata } = all.snapshot;
  checkOverrides(ctx, source, documents);
  const published = selectContent(all.snapshot, 'published');
  if (!published.ok) throw new Error('Selection failed.');
  const selected = new Set(published.snapshot.documents.map((d) => d.path));
  for (const doc of documents) {
    const route = routeOf(source, doc.slug);
    ctx.reserve(route, source.id + ':' + doc.path);
    const hidden = ctx.hidden.delete(source.id + ':' + doc.slug);
    if (doc.draft) ctx.plan.counts.drafts++;
    if (hidden) ctx.plan.counts.hidden++;
    if (hidden || doc.draft) {
      selected.delete(doc.path);
      ctx.plan.excluded.push(route);
    }
  }
  const visible = documents.filter((doc) => selected.has(doc.path));
  checkReferences(ctx, source.id, visible, selected, input);
  const used = new Set(visible.flatMap((d) => d.assets));
  const assets = all.snapshot.assets.filter((a) => used.has(a.path));
  return { ...all.snapshot, metadata, documents: visible, assets };
}

function checkReferences(
  ctx: Builder,
  id: string,
  visible: RenderSource['snapshot']['documents'],
  selected: Set<string>,
  input: Input,
) {
  for (const doc of visible) {
    for (const r of references(doc, input)) {
      if (r.kind === 'document' && !selected.has(r.path))
        ctx.issues.push({
          ...issue('plan', 'link/unpublished', 'Link targets an unpublished page.', id),
          location: { path: doc.path, line: r.at.line, column: r.at.column },
        });
    }
  }
}
function assetsFor(ctx: Builder, s: RenderSource, b: SourceBundle) {
  for (const a of s.snapshot.assets) {
    const bytes = b.files.get(a.path);
    const route = assetUrl(a);
    if (!bytes || hash(bytes) !== a.sha256) {
      ctx.issues.push(issue('plan', 'asset/invalid', 'Attachment changed.', b.pin.id));
      continue;
    }
    if (ctx.plan.attachments.has(route)) continue;
    ctx.reserve(route, b.pin.id + ':' + a.path, true);
    ctx.plan.attachments.set(route, a.sha256);
    ctx.plan.files.set('public' + route, Uint8Array.from(bytes));
  }
}
export function addSource(ctx: Builder, source: SourceConfig, b: SourceBundle) {
  const { plan, issues } = ctx;
  const input = inputFor(source, b, plan.config);
  if (!input) {
    issues.push(
      issue(
        'validate',
        'site/source-identity',
        'Check source identity, locale, policy and pin.',
        source.id,
      ),
    );
    return;
  }
  const snapshot = select(ctx, source, input);
  if (!snapshot) return;
  const { documents, metadata } = snapshot;
  const routes: Record<string, string> = {};
  const pages: Page[] = documents.map((doc) => {
    const route = routeOf(source, doc.slug);
    routes[doc.path] = route;
    return {
      source: source.id,
      slug: doc.slug,
      route,
      file: pageFile(route, doc.format),
      title: doc.title,
      label: doc.sidebar.label,
      description: doc.description,
      order: doc.sidebar.order,
      group: doc.sidebar.group,
      tags: doc.tags,
      home: false,
      searchable: true,
    };
  });
  const render = { pin: { ...b.pin }, policy: input.policy, snapshot, routes };
  plan.sources.push(render);
  if (source.homePath) {
    const route = source.homePath;
    ctx.reserve(route, source.id + ':home');
    if (pages.length)
      pages.unshift({
        source: source.id,
        slug: '',
        file: pageFile(route, 'md'),
        route,
        title: metadata.name,
        label: metadata.name,
        description: metadata.description,
        order: 0,
        tags: [],
        group: '',
        home: true,
        searchable: false,
      });
    else plan.excluded.push(route);
  }
  if (!pages.length) return;
  const activeGroups = metadata.groups.filter(
    (g) => pages.some((p) => p.group === g.id) || metadata.links.some((l) => l.group === g.id),
  );
  plan.catalog.services.push({
    ...metadata,
    id: source.id,
    home: source.homePath,
    groups: activeGroups,
  });
  plan.catalog.pages.push(...pages);
  assetsFor(ctx, render, b);
}

function location(d: SiteIssue) {
  return d.location?.path ?? d.route ?? '';
}
function position(d: SiteIssue) {
  return { line: d.location?.line ?? 0, column: d.location?.column ?? 0 };
}
export function byIssue(a: SiteIssue, b: SiteIssue) {
  const stages = ['config', 'resolve', 'read', 'validate', 'plan', 'stage', 'verify'];
  return (
    stages.indexOf(a.stage) - stages.indexOf(b.stage) ||
    compare(a.source ?? '', b.source ?? '') ||
    compare(location(a), location(b)) ||
    position(a).line - position(b).line ||
    position(a).column - position(b).column ||
    compare(a.ruleId, b.ruleId)
  );
}

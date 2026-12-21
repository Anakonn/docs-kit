import type { Input, Diagnostic, Result, Snapshot } from './types.js';
import { readService } from './metadata.js';
import { readDocument, type Parsed } from './document.js';
import { inspectAssets } from './assets.js';
import { checkInput, sources } from './source.js';
import { compare, problem, rootOf, sortDiagnostics } from './rules.js';
export type { Target, Input, Diagnostic, Service, Document, Snapshot, Result } from './types.js';

function checkDocuments(input: Input, docs: Parsed[], issues: Diagnostic[]) {
  const byPath = new Map(docs.map((parsed) => [parsed.doc.path, parsed]));
  const slugs = new Set<string>();
  const root = rootOf(input.target);
  if (!input.files.has(root + '/index.md') && !input.files.has(root + '/index.mdx')) {
    issues.push(problem(root + '/index.md', 'source/missing', 'Add a published index.md or index.mdx.'));
  }
  for (const { doc, links, offset } of docs) {
    if (!doc.slug && doc.draft)
      issues.push(problem(doc.path, 'frontmatter/invalid', 'The root index must be published.'));
    if (slugs.has(doc.slug))
      issues.push(problem(doc.path, 'path/collision', 'This page URL is already assigned.'));
    slugs.add(doc.slug);
    checkLinks({ doc, links, offset }, input, byPath, issues);
  }
}
function checkLinks(
  { doc, links, offset }: Pick<Parsed, 'doc' | 'links' | 'offset'>,
  input: Input,
  byPath: Map<string, Parsed>,
  issues: Diagnostic[],
) {
  for (const { kind, path, anchor, at } of links) {
    if (kind !== 'document') continue;
    const target = byPath.get(path);
    if (!target && input.files.has(path)) continue; // report an invalid source once
    if (!target || (!doc.draft && target.doc.draft) || (anchor && !target.headings.has(anchor))) {
      issues.push(
        problem(doc.path, 'link/broken', 'Check the destination file, heading and draft status.', {
          line: at.line + offset,
          column: at.column,
        }),
      );
    }
  }
}

export function validateSource(input: Input): Result {
  if (!checkInput(input))
    return {
      ok: false,
      diagnostics: [problem('', 'config/invalid', 'Invalid service, locale, audience or link policy.')],
    };
  const issues: Diagnostic[] = [];
  const { read, paths, serviceFile } = sources(input, issues);
  const metadata = read(serviceFile, (text) => readService(text, input.policy.allowedLinks));
  const parsed: Parsed[] = [];
  for (const path of paths) {
    const result = read(path, (text) => readDocument(text, path, input, metadata));
    if (result) parsed.push(result);
  }
  checkDocuments(input, parsed, issues);
  const assets = inspectAssets(parsed, input.files, issues);
  if (!metadata || issues.length) return { ok: false, diagnostics: issues.sort(sortDiagnostics) };
  const rank = new Map(metadata.groups.map((g, i) => [g.id, i]));
  const documents = parsed
    .map((p) => p.doc)
    .sort(
      (a, b) =>
        rank.get(a.sidebar.group)! - rank.get(b.sidebar.group)! ||
        a.sidebar.order - b.sidebar.order ||
        compare(a.slug, b.slug),
    );
  const snapshot = { service: input.service, target: { ...input.target }, metadata, documents, assets };
  return { ok: true, snapshot, diagnostics: [] };
}

export function selectContent(snapshot: Snapshot, mode: 'published' | 'with-drafts'): Result {
  if (mode !== 'published' && mode !== 'with-drafts') throw new TypeError('Unknown selection mode.');
  const documents = snapshot.documents.filter((doc) => mode === 'with-drafts' || !doc.draft);
  const paths = new Set(documents.flatMap((doc) => doc.assets));
  const assets = snapshot.assets.filter((asset) => paths.has(asset.path));
  const used = new Set([
    ...documents.map((doc) => doc.sidebar.group),
    ...snapshot.metadata.links.map((link) => link.group),
  ]);
  const groups = snapshot.metadata.groups.filter((group) => used.has(group.id));
  const result = { ...snapshot, documents, assets, metadata: { ...snapshot.metadata, groups } };
  return { ok: true, snapshot: structuredClone(result), diagnostics: [] };
}

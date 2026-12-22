import type { Input, Diagnostic, Result, Snapshot } from './types.js';
import { inspectDocuments } from './inspect.js';
import { inspectAssets } from './assets.js';
import { checkInput } from './source.js';
import { compare, problem, sortDiagnostics } from './rules.js';
export type { Target, Input, Diagnostic, Service, Document, Snapshot, Result } from './types.js';

export function validateSource(input: Input): Result {
  if (!checkInput(input))
    return {
      ok: false,
      diagnostics: [problem('', 'config/invalid', 'Invalid service, locale, audience or link policy.')],
    };
  const issues: Diagnostic[] = [];
  const { metadata, parsed } = inspectDocuments(input, issues);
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

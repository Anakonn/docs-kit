import type { Input, Diagnostic, Document } from './types.js';
import { inspectDocuments } from './inspect.js';
import { checkInput } from './source.js';
import { parse } from './document.js';
import { scan } from './tree.js';
import { sortDiagnostics, compare } from './rules.js';
export { parseJSON, authorConfig, type Config } from './config.js';
export { line, idPattern, localePattern } from './rules.js';

export type Repository = { repository: string; repositoryId: number };
export type Identity = Repository & { id: string };
export type Pin = Identity & { commitSha: string; treeSha: string };
export type ReadScope = {
  site: Repository;
  branch: string;
  allowed: readonly Identity[];
};
export type SourceBundle = {
  pin: Pin;
  configBytes: Uint8Array;
  existingRootFiles: readonly string[];
  files: Input['files'];
};
export type StageName = 'config' | 'resolve' | 'read' | 'validate' | 'plan' | 'stage' | 'verify';
export type SiteIssue = Diagnostic & { stage: StageName; source?: string; route?: string };
export type SiteResult<T> =
  | { ok: true; value: T; diagnostics: readonly SiteIssue[] }
  | { ok: false; diagnostics: readonly SiteIssue[] };

export function success<T>(value: T): SiteResult<T> {
  return { ok: true, value, diagnostics: [] };
}
export function failure(
  stage: StageName,
  ruleId: string,
  message: string,
  source?: string,
  route?: string,
): SiteResult<never> {
  return {
    ok: false,
    diagnostics: [
      {
        stage,
        ruleId,
        severity: 'error',
        message,
        ...(source ? { source } : {}),
        ...(route ? { route } : {}),
      },
    ],
  };
}

export function references(doc: Document, input: Pick<Input, 'policy' | 'target'>) {
  const tree = parse(doc.body, doc.format === 'mdx');
  return scan(tree, doc.path, input).links;
}

// Discover dependencies before downloading attachments. Validate the complete
// input again with validateSource once the corresponding blobs have arrived.
export function attachmentPaths(input: Input): SiteResult<string[]> {
  const issues: Diagnostic[] = [];
  if (!checkInput(input)) return failure('validate', 'config/invalid', 'Invalid input policy.');
  const { parsed } = inspectDocuments(input, issues);
  if (issues.length)
    return {
      ok: false,
      diagnostics: issues
        .sort(sortDiagnostics)
        .map((issue) => ({ ...issue, stage: 'validate', source: input.service })),
    };
  const paths = [...new Set(parsed.flatMap((p) => p.doc.assets))].sort(compare);
  if (paths.length > 100)
    return failure('validate', 'asset/limit', 'Too many referenced attachments.', input.service);
  return success(paths);
}

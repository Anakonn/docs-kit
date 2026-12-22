import type { Input, Diagnostic } from './types.js';
import { readService } from './metadata.js';
import { readDocument, type Parsed } from './document.js';
import { sources } from './source.js';
import { problem, rootOf } from './rules.js';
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

export function inspectDocuments(input: Input, issues: Diagnostic[]) {
  const { read, paths, serviceFile } = sources(input, issues);
  const metadata = read(serviceFile, (text) => readService(text, input.policy.allowedLinks));
  const parsed: Parsed[] = [];
  for (const path of paths) {
    const result = read(path, (text) => readDocument(text, path, input, metadata));
    if (result) parsed.push(result);
  }
  checkDocuments(input, parsed, issues);
  return { metadata, parsed };
}

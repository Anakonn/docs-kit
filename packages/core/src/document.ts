import { fromMarkdown } from 'mdast-util-from-markdown';
import { mdxFromMarkdown } from 'mdast-util-mdx';
import { mdxjs } from 'micromark-extension-mdxjs';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { gfm } from 'micromark-extension-gfm';
import { toString } from 'mdast-util-to-string';
import type { Input, Service, Document } from './types.js';
import { readHeader } from './metadata.js';
import { Invalid, compare, line, rootOf } from './rules.js';
import { scan } from './tree.js';

export function parse(body: string, mdx: boolean) {
  try {
    return fromMarkdown(body, {
      extensions: mdx ? [mdxjs(), gfm()] : [gfm()],
      mdastExtensions: mdx ? [mdxFromMarkdown(), gfmFromMarkdown()] : [gfmFromMarkdown()],
    });
  } catch (error) {
    if (error instanceof Error && ('place' in error || error instanceof RangeError)) {
      const issue = error as { line?: number; column?: number };
      throw new Invalid('mdx/forbidden', 'Check Markdown syntax and the allowed MDX components.', {
        line: issue.line ?? 1,
        column: issue.column ?? 1,
      });
    }
    throw error;
  }
}

function readBody(body: string, mdx: boolean, given?: string) {
  const tree = parse(body, mdx);
  const first = tree.children.find((node) => node.type !== 'mdxjsEsm');
  if (first?.type !== 'heading' || first.depth !== 1) return { tree, body, title: given };
  // Removing a title must not bypass validation of executable syntax in it.
  if (first.children.some((node) => node.type !== 'text' && node.type !== 'inlineCode')) {
    throw new Invalid(
      'frontmatter/invalid',
      'Use plain text for the legacy H1 title.',
      first.position?.start,
    );
  }
  tree.children.splice(tree.children.indexOf(first), 1);
  const { start, end } = first.position!;
  return {
    tree,
    body: body.slice(0, start.offset) + body.slice(end.offset),
    title: given ?? toString(first).trim(),
  };
}

export function readDocument(text: string, path: string, input: Input, service?: Service) {
  const meta = readHeader(text, input.target, service);
  const format = path.endsWith('.mdx') ? 'mdx' : 'md';
  const slug = path
    .slice(rootOf(input.target).length + 1)
    .replace(/\.mdx?$/, '')
    .replace(/(^|\/)index$/, '');
  try {
    const { tree, title, body } = readBody(meta.body, format === 'mdx', meta.title);
    const { links, headings } = scan(tree, path, input);
    if (!line(title, 255) || !tree.children.some((node) => node.type !== 'mdxjsEsm')) {
      throw new Invalid('frontmatter/invalid', 'Provide a title and a non-empty body.');
    }
    const assets = [...new Set(links.filter((ref) => ref.kind === 'asset').map((ref) => ref.path))].sort(
      compare,
    );
    const doc: Document = {
      path,
      slug,
      format,
      title,
      description: meta.description ?? title,
      sidebar: { ...meta.sidebar, label: meta.sidebar.label ?? title },
      tags: meta.tags,
      draft: meta.draft,
      body: body.replace(/^(?:[ \t]*\r?\n)+/, '').trimEnd(),
      assets,
    };
    return { doc, links, headings, offset: meta.offset };
  } catch (error) {
    if (error instanceof Invalid)
      throw new Invalid(error.ruleId, error.message, {
        line: error.at.line + meta.offset,
        column: error.at.column,
      });
    throw error;
  }
}
export type Parsed = ReturnType<typeof readDocument>;

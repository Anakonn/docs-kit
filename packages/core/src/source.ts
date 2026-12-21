import type { Input, Diagnostic } from './types.js';
import {
  Invalid,
  MiB,
  assetPattern,
  compare,
  documentPattern,
  idPattern,
  localePattern,
  menuUrl,
  problem,
  rootOf,
} from './rules.js';

function choices(values: readonly string[], test: (value: string) => boolean) {
  if (!Array.isArray(values) || values.some((v) => typeof v !== 'string'))
    throw new TypeError('Expected a string array.');
  return values.every(test) && new Set(values).size === values.length;
}

export function checkInput(input: Input) {
  if (
    typeof input?.files?.keys !== 'function' ||
    typeof input.files.get !== 'function' ||
    typeof input.service !== 'string' ||
    typeof input.target?.locale !== 'string' ||
    !input.policy
  )
    throw new TypeError('Expected a Docs Kit Input.');
  const { allowedLinks, repositoryFiles } = input.policy;
  const valid =
    choices(allowedLinks, menuUrl) &&
    choices(repositoryFiles, (f) => f === 'README.md' || f === 'wrangler.jsonc');
  return (
    valid &&
    idPattern.test(input.service) &&
    localePattern.test(input.target.locale) &&
    (input.target.audience === 'internal' ||
      (input.target.audience === 'public' && repositoryFiles.length === 0))
  );
}

function sourcePaths(input: Input, issues: Diagnostic[]) {
  const root = rootOf(input.target) + '/';
  const paths: string[] = [];
  for (const path of input.files.keys()) {
    if (typeof path !== 'string') throw new TypeError('Expected repository-relative string paths.');
    const name = path.slice(root.length);
    if (
      !path.startsWith(root) ||
      path.length > 255 ||
      path.split('/').some((s) => !s || s === '.' || s === '..') ||
      path.includes('\\')
    ) {
      issues.push(
        problem(path, 'path/invalid', 'Use a canonical path inside the selected audience and locale.'),
      );
    } else if (name === '_service.yaml' || /(^|\/)\.gitkeep$/.test(name)) {
      continue;
    } else if (name.startsWith('assets/')) {
      if (!assetPattern.test(name))
        issues.push(
          problem(path, 'asset/invalid', 'Expected a lowercase PNG, JPEG, GIF, WebP or PDF path.'),
        );
    } else if (documentPattern.test(name)) {
      paths.push(path);
    } else {
      issues.push(
        problem(
          path,
          'path/invalid',
          'Use lowercase names separated by single hyphens and .md or .mdx.',
        ),
      );
    }
  }
  if (paths.length > 100)
    issues.push(
      problem(root.slice(0, -1), 'source/limit', 'At most 100 documents are allowed, including drafts.'),
    );
  return paths.sort(compare).slice(0, 100);
}

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
function decode(bytes: Uint8Array) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('Expected UTF-8 file bytes.');
  let text: string;
  try {
    text = decoder.decode(bytes);
  } catch {
    throw new Invalid('source/encoding', 'Save the file as UTF-8.');
  }
  if (text.startsWith('\uFEFF') || text.includes('\0'))
    throw new Invalid('source/encoding', 'Remove the BOM or null characters.');
  return text;
}

export function sources(input: Input, issues: Diagnostic[]) {
  const paths = sourcePaths(input, issues);
  const serviceFile = rootOf(input.target) + '/_service.yaml';
  let total = 0;
  function read<T>(path: string, parse: (text: string) => T) {
    try {
      const bytes = input.files.get(path);
      if (!bytes) throw new Invalid('source/missing', 'Required source file not found.');
      total += bytes.byteLength;
      if (bytes.byteLength > 256 * 1024 || total > 4 * MiB)
        throw new Invalid('source/limit', 'Limit sources to 256 KiB per file and 4 MiB in total.');
      return parse(decode(bytes));
    } catch (error) {
      if (!(error instanceof Invalid)) throw error;
      issues.push(problem(path, error.ruleId, error.message, error.at));
      return undefined;
    }
  }
  return { paths, serviceFile, read };
}

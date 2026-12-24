import { lstat, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from 'yaml';
import { success, failure, line, type SiteResult } from '@anakonn/docs-core/integration';
import { contentDir, safePath } from './util.js';
import type { LocalPage, LocalSite } from './types.js';

function localMetadata(data: Uint8Array) {
  const raw = new TextDecoder('utf-8', { fatal: true }).decode(data);
  const front = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw);
  if (!front) throw Error('Missing title');
  const head = parse(front[1], { maxAliasCount: 0 }) as {
    title: string;
    slug?: string;
    draft?: boolean;
    description?: string;
    sidebar?: { label?: string; order?: number; group?: string };
    pagefind?: boolean;
  };
  validateOptionalFields(head);
  return head;
}
function localPage(file: string, data: Uint8Array): LocalPage {
  const head = localMetadata(data);
  const path = file
    .slice(contentDir.length)
    .replace(/\.mdx?$/, '')
    .replace(/(^|\/)index$/, '')
    .replace(/\/$/, '');
  const slug = head.slug ?? path;
  if (
    !line(head.title) ||
    typeof slug !== 'string' ||
    (head.draft !== undefined && typeof head.draft !== 'boolean')
  )
    throw Error('Invalid metadata');
  return {
    file,
    route: slug ? '/' + slug + '/' : '/',
    title: head.title,
    description: head.description,
    label: head.sidebar?.label,
    order: head.sidebar?.order,
    ...(head.sidebar?.group !== undefined ? { group: head.sidebar.group } : {}),
    draft: head.draft === true,
    searchable: head.pagefind !== false,
  };
}

const blocked = new Set([
  'node_modules',
  'dist',
  '.git',
  '.generated',
  '.astro',
  'tmp',
  '.wtmp',
  '.runtime',
  '.npmrc',
  '.dev.vars',
]);
async function collect(root: string, name: string, files: Map<string, Uint8Array>) {
  if (
    !safePath(name) ||
    name
      .split('/')
      .some((key) => blocked.has(key) || key.startsWith('.env') || key.startsWith('.dev.vars.'))
  )
    throw Error('Private input');
  const full = join(root, name);
  const info = await lstat(full);
  if (info.isDirectory()) {
    for (const child of (await readdir(full)).sort()) await collect(root, name + '/' + child, files);
  } else if (info.isFile()) files.set(name, await readFile(full));
  else throw Error('Unexpected filesystem node');
}

// Copy only the project's explicitly selected top-level inputs. This never
// copies a checkout, a package store, or credentials into the staging tree.
export async function readLocalSite(
  root: string,
  options: Omit<LocalSite, 'pages' | 'files'> & { include?: readonly string[] } = {},
): Promise<SiteResult<LocalSite>> {
  const names = options.include ?? [
    'src',
    'public',
    'astro.config.mjs',
    'tsconfig.json',
    'package.json',
  ];
  const files = new Map<string, Uint8Array>(),
    pages: LocalPage[] = [];
  try {
    const existing = new Set(await readdir(root));
    for (const name of names) {
      if (!safePath(name) || name.includes('/')) throw Error('Top-level inputs only');
      if (existing.has(name)) await collect(root, name, files);
    }
    for (const [file, bytes] of files) {
      if (!file.startsWith(contentDir)) continue;
      if (file.endsWith('/.gitkeep')) continue;
      if (!/\.mdx?$/.test(file))
        return failure(
          'validate',
          'site/local',
          'Use Markdown or MDX in the local collection.',
          'local',
          file,
        );
      pages.push(localPage(file, bytes));
    }
    return success({
      files,
      pages,
      owners: options.owners,
      reserved: options.reserved,
      extraRoutes: options.extraRoutes,
    });
  } catch {
    return failure(
      'validate',
      'site/local',
      'Check local files, frontmatter and symbolic links.',
      'local',
    );
  }
}

function validateOptionalFields(head: {
  pagefind?: boolean;
  sidebar?: { order?: number; label?: string };
  description?: string;
}) {
  if (
    (head.pagefind !== undefined && typeof head.pagefind !== 'boolean') ||
    (head.sidebar?.order !== undefined && !Number.isSafeInteger(head.sidebar.order)) ||
    (head.sidebar?.label !== undefined && !line(head.sidebar.label)) ||
    (head.description !== undefined && typeof head.description !== 'string')
  )
    throw Error('Invalid local page metadata');
}

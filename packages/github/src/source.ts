import { createHash } from 'node:crypto';
import { validateSource, type Input } from '@anakonn/docs-core';
import { assetPattern, documentPattern, MiB } from '@anakonn/docs-core/compiler';
import {
  authorConfig,
  parseJSON,
  attachmentPaths,
  success,
  type Pin,
  type SourceBundle,
  type SiteResult,
} from '@anakonn/docs-core/integration';
import { objectId, type Entry, type GitReader } from './reader.js';

function requireValue(value: unknown): asserts value {
  if (!value) throw Error('Invalid Git object or source data.');
}
function regular(e: Entry | undefined): e is Entry & { size: number } {
  return (
    e?.type === 'blob' &&
    e.mode === '100644' &&
    typeof e.size === 'number' &&
    Number.isSafeInteger(e.size) &&
    e.size >= 0
  );
}
function directory(e: Entry | undefined) {
  requireValue(e?.type === 'tree' && e.mode === '040000');
  return e.sha;
}

function gitObjects(pin: Pin, reader: GitReader, signal: AbortSignal) {
  let trees = 0;
  async function tree(sha: string) {
    signal.throwIfAborted();
    requireValue(++trees <= 512);
    const res = await reader.tree(pin, sha, signal);
    requireValue(res.sha === sha && res.truncated === false && Array.isArray(res.tree));
    const entries = new Map<string, Entry>();
    for (const e of res.tree) {
      requireValue(
        e.path &&
          !/[/\\\p{Cc}]/u.test(e.path) &&
          e.path !== '.' &&
          e.path !== '..' &&
          !entries.has(e.path) &&
          objectId(e.sha),
      );
      entries.set(e.path, e);
    }
    return entries;
  }
  async function blob(entry: Entry | undefined, limit: number) {
    signal.throwIfAborted();
    requireValue(regular(entry) && entry.size <= limit);
    const bytes = await reader.blob(pin, entry.sha, signal);
    requireValue(bytes.byteLength === entry.size);
    const hash = createHash('sha1')
      .update('blob ' + bytes.byteLength + '\0')
      .update(bytes)
      .digest('hex');
    requireValue(
      hash === entry.sha &&
        !Buffer.from(bytes.subarray(0, 80))
          .toString()
          .startsWith('version https://git-lfs.github.com/spec/'),
    );
    return Uint8Array.from(bytes);
  }
  return { tree, blob };
}

async function listFiles(git: ReturnType<typeof gitObjects>, start: string) {
  const assets = new Map<string, Entry>();
  const files = new Map<string, Uint8Array>();
  let count = 0,
    total = 0;
  async function visit(sha: string, base: string) {
    for (const e of (await git.tree(sha)).values()) {
      const path = base + e.path;
      const full = 'docs/internal/' + path;
      requireValue(full.length <= 255);
      if (e.type === 'tree') {
        requireValue(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(e.path));
        await visit(directory(e), path + '/');
      } else {
        requireValue(regular(e));
        if (e.path === '.gitkeep') continue;
        if (assetPattern.test(path)) {
          assets.set(full, e);
          continue;
        }
        requireValue(
          !path.startsWith('assets/') &&
            (path === '_service.yaml' || (documentPattern.test(path) && ++count <= 100)),
        );
        total += e.size;
        requireValue(total <= 4 * MiB);
        files.set(full, await git.blob(e, 256 * 1024));
      }
    }
  }
  await visit(start, '');
  return { assets, files };
}

export async function readOne(
  pin: Pin,
  reader: GitReader,
  signal: AbortSignal,
): Promise<SiteResult<SourceBundle>> {
  const git = gitObjects(pin, reader, signal);
  const root = await git.tree(pin.treeSha);
  const configBytes = await git.blob(root.get('docs-kit.config.json'), MiB);
  const cfg = authorConfig(parseJSON(configBytes));
  requireValue(cfg.service === pin.id && cfg.internal);
  const existingRootFiles = cfg.internal.repositoryFiles ?? [];
  for (const path of existingRootFiles) requireValue(regular(root.get(path)));
  const docs = await git.tree(directory(root.get('docs')));
  const { assets, files } = await listFiles(git, directory(docs.get('internal')));
  const input: Input = {
    service: pin.id,
    target: { audience: 'internal', locale: cfg.internal.locale },
    files,
    policy: { allowedLinks: cfg.internal.allowedLinks ?? [], repositoryFiles: existingRootFiles },
  };
  const paths = attachmentPaths(input);
  if (!paths.ok) return paths;
  let total = 0;
  for (const path of paths.value) {
    const entry = assets.get(path);
    requireValue(regular(entry));
    total += entry.size;
    requireValue(total <= 40 * MiB);
    files.set(path, await git.blob(entry, (path.endsWith('.pdf') ? 20 : 5) * MiB));
  }
  const validation = validateSource(input);
  if (!validation.ok)
    return {
      ok: false,
      diagnostics: validation.diagnostics.map((d) => ({ ...d, stage: 'validate', source: pin.id })),
    };
  return success({ pin: { ...pin }, configBytes, existingRootFiles, files });
}

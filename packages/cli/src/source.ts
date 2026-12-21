import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { selectContent, validateSource, type Input, type Target } from '@anakonn/docs-core';
import { compare, MiB, rootOf } from '@anakonn/docs-core/compiler';
import { inspect, read } from './files.js';
import { diagnostic, fail, Failure, version, type Context, type Edition, type Report } from './model.js';

function children(root: string, path: string) {
  const entry = inspect(root, path);
  if (!entry) return [];
  if (!entry.isDirectory()) fail('path/invalid', 'Expected a directory.', path, 1);
  return readdirSync(join(root, path)).sort(compare);
}

function* walk(root: string, path: string): Generator<string> {
  if (path.length > 255)
    fail('path/invalid', 'Keep the repository path within 255 characters.', path, 1);
  for (const name of children(root, path)) {
    const relative = path + '/' + name;
    const info = inspect(root, relative);
    if (info?.isDirectory()) yield* walk(root, relative);
    else if (name !== '.gitkeep') yield relative;
  }
}

export function undeclared(root: string, targets: Target[]) {
  const declared = new Set(targets.map(rootOf));
  const extra = [];
  if (!declared.has('docs/internal')) extra.push(...walk(root, 'docs/internal'));
  for (const name of children(root, 'docs/public')) {
    const path = 'docs/public/' + name;
    if (declared.has(path)) continue;
    if (inspect(root, path)?.isDirectory()) extra.push(...walk(root, path));
    else if (name !== '.gitkeep') extra.push(path);
  }
  if (extra.length)
    throw new Failure(
      1,
      extra.map((p) =>
        diagnostic('source/undeclared', 'Declare this source audience and locale or move the file.', p),
      ),
    );
}

export function ready({ root, source, policy }: Context) {
  if (!inspect(root, source)?.isDirectory())
    fail('source/missing', 'Add the declared source directory.', source, 1);
  for (const path of policy.repositoryFiles) {
    if (!inspect(root, path)?.isFile())
      fail('config/invalid', 'A configured repository file is missing.', path);
  }
}

// Names are enumerated up front. Attachment bytes are read only when referenced.
// This also bounds IO for very large directories of unused uploads.
class SourceFiles extends Map<string, Uint8Array> {
  private remaining = 40 * MiB;
  private readonly loaded = new Set<string>();
  constructor(private readonly ctx: Context) {
    super();
    let remaining = 4 * MiB;
    for (const path of walk(ctx.root, ctx.source)) {
      if (path.startsWith(ctx.source + '/assets/')) this.set(path, new Uint8Array());
      else {
        const bytes = read(ctx.root, path, Math.min(remaining, 256 * 1024));
        remaining -= bytes.length;
        this.set(path, bytes);
      }
    }
  }
  override get(path: string) {
    if (this.has(path) && path.startsWith(this.ctx.source + '/assets/') && !this.loaded.has(path)) {
      const max = path.endsWith('.pdf') ? 20 : 5;
      const bytes = read(this.ctx.root, path, Math.min(this.remaining, max * MiB), 'asset/limit');
      this.remaining -= bytes.length;
      this.loaded.add(path);
      this.set(path, bytes);
    }
    return super.get(path);
  }
}

export function inputFor(ctx: Context): Input {
  ready(ctx);
  const { target, service, policy } = ctx;
  return { target, service, policy, files: new SourceFiles(ctx) };
}

export function verified(input: Input) {
  const result = validateSource(input);
  if (!result.ok) throw new Failure(1, result.diagnostics);
  return result.snapshot;
}

export function edition(ctx: Context, drafts = false, report?: Report): Edition {
  const input = inputFor(ctx);
  const source = verified(input);
  if (report) {
    const target = report.targets.find(
      (t) => t.audience === ctx.target.audience && t.locale === ctx.target.locale,
    )!;
    target.counts = {
      documents: source.documents.length,
      drafts: source.documents.filter((d) => d.draft).length,
      assets: source.assets.length,
    };
  }
  const selected = selectContent(source, drafts ? 'with-drafts' : 'published');
  if (!selected.ok) throw new Failure(1, selected.diagnostics);
  const hash = createHash('sha256').update(
    JSON.stringify([version, ctx.service, ctx.target, ctx.policy]),
  );
  for (const [path, data] of input.files)
    hash.update(JSON.stringify([path, data.byteLength])).update(data);
  return { snapshot: selected.snapshot, files: input.files, digest: hash.digest('hex') };
}

export function fingerprint({ root, source, workspace, policy }: Context, preview: boolean) {
  const hash = createHash('sha256');
  const update = (path: string) => {
    const info = inspect(root, path);
    hash.update(JSON.stringify([path, info?.ino, info?.size, info?.mtimeMs, info?.ctimeMs]));
  };
  update('docs-kit.config.json');
  for (const file of policy.repositoryFiles) update(file);
  if (preview) update(workspace + '/dist/.docs-kit.json');
  for (const file of walk(root, source)) update(file);
  return hash.digest('hex');
}

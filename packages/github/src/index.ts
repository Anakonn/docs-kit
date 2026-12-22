import {
  failure,
  success,
  localePattern,
  type Pin,
  type ReadScope,
  type SiteResult,
  type SourceBundle,
} from '@anakonn/docs-core/integration';
import { checkScope, verifyIdentity } from './scope.js';
import { objectId, type GitReader } from './reader.js';
import { readOne } from './source.js';
export { resolveSources } from './scope.js';
export { githubReader, type GitReader, type Entry, type Tree } from './reader.js';
export type { Identity, Pin, ReadScope, SourceBundle, SiteResult } from '@anakonn/docs-core/integration';

async function collect(
  pins: readonly Pin[],
  scope: ReadScope,
  reader: GitReader,
  signal: AbortSignal,
  locales?: readonly string[],
): Promise<SiteResult<SourceBundle[]>> {
  if (!checkScope(pins, scope) || !pins.every((p) => objectId(p.commitSha) && objectId(p.treeSha)))
    return failure('read', 'site/source-identity', 'Invalid repository pin or scope.');
  const result: SourceBundle[] = [];
  for (const pin of pins) {
    try {
      signal.throwIfAborted();
      if (!(await verifyIdentity(reader, pin, signal)))
        return failure('read', 'site/source-identity', 'Repository identity changed.', pin.id);
      if ((await reader.rootTree(pin, pin.commitSha, signal)) !== pin.treeSha)
        return failure(
          'read',
          'site/source-identity',
          'Tree does not belong to the pinned commit.',
          pin.id,
        );
      const source = await readOne(pin, reader, signal, locales);
      if (!source.ok) return source;
      signal.throwIfAborted();
      result.push(source.value);
    } catch {
      return failure(
        'read',
        'github/incomplete',
        'Could not read all required source files at the pinned revision.',
        pin.id,
      );
    }
  }
  return success(result);
}

export function readSources(
  pins: readonly Pin[],
  scope: ReadScope,
  reader: GitReader,
  signal = AbortSignal.timeout(300000),
) {
  return collect(pins, scope, reader, signal);
}

// An explicit entry point prevents missing locale configuration from selecting internal content.
export async function readPublicSources(
  pins: readonly Pin[],
  scope: ReadScope,
  reader: GitReader,
  locales: readonly string[],
  signal = AbortSignal.timeout(300000),
): Promise<SiteResult<SourceBundle[]>> {
  if (
    !Array.isArray(locales) ||
    !locales.length ||
    locales.length > 32 ||
    new Set(locales).size !== locales.length ||
    !locales.every((l) => typeof l === 'string' && localePattern.test(l))
  )
    return failure('config', 'site/locale', 'Select one or more unique public locales.');
  return collect(pins, scope, reader, signal, [...locales]);
}

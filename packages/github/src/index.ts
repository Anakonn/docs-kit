import {
  failure,
  success,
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

export async function readSources(
  pins: readonly Pin[],
  scope: ReadScope,
  reader: GitReader,
  signal = AbortSignal.timeout(300000),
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
      const source = await readOne(pin, reader, signal);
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

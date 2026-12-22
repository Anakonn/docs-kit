import {
  failure,
  success,
  idPattern,
  type ReadScope,
  type Pin,
  type SiteResult,
  type Identity,
} from '@anakonn/docs-core/integration';
import { branchName, objectId, repoName, type GitReader } from './reader.js';

function same(a: Identity, b: Identity) {
  return a.repository === b.repository && a.id === b.id && a.repositoryId === b.repositoryId;
}
export function checkScope(sources: readonly Identity[], scope: ReadScope) {
  if (
    !branchName(scope.branch) ||
    !repoName(scope.site.repository) ||
    !Number.isSafeInteger(scope.site.repositoryId) ||
    scope.site.repositoryId < 1
  )
    return false;
  const names = new Set([scope.site.repository.toLowerCase()]),
    ids = new Set([scope.site.repositoryId]),
    services = new Set(['local']);
  for (const s of sources) {
    const name = s.repository.toLowerCase();
    if (
      !idPattern.test(s.id) ||
      !repoName(s.repository) ||
      !Number.isSafeInteger(s.repositoryId) ||
      s.repositoryId < 1 ||
      ids.has(s.repositoryId) ||
      names.has(name) ||
      services.has(s.id) ||
      !scope.allowed.some((a) => same(a, s))
    )
      return false;
    names.add(name);
    ids.add(s.repositoryId);
    services.add(s.id);
  }
  return true;
}

export async function verifyIdentity(reader: GitReader, s: Identity, signal: AbortSignal) {
  const repo = await reader.identity(s, signal);
  return repo.id === s.repositoryId && repo.full_name === s.repository;
}

export async function resolveSources(
  sources: readonly Identity[],
  scope: ReadScope,
  reader: GitReader,
  signal = AbortSignal.timeout(300000),
): Promise<SiteResult<Pin[]>> {
  if (!checkScope(sources, scope))
    return failure('resolve', 'site/source-identity', 'Review the site and allowed source identities.');
  const pins: Pin[] = [];
  for (const { id, repository, repositoryId } of sources) {
    const source = { id, repository, repositoryId };
    try {
      signal.throwIfAborted();
      if (!(await verifyIdentity(reader, source, signal)))
        return failure('resolve', 'site/source-identity', 'Repository identity changed.', id);
      const { sha, tree } = await reader.commit(source, scope.branch, signal);
      if (!objectId(sha) || !objectId(tree.sha)) throw Error('Missing Git object');
      pins.push({ ...source, commitSha: sha, treeSha: tree.sha });
    } catch {
      return failure('resolve', 'github/resolve', 'Cannot resolve the approved branch.', id);
    }
  }
  return success(pins);
}

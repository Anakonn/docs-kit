import { setTimeout as pause } from 'node:timers/promises';
import type { Identity } from '@anakonn/docs-core/integration';

export type Entry = { path: string; mode: string; type: string; sha: string; size?: number };
export type Tree = { sha: string; truncated: boolean; tree: Entry[] };
export type GitReader = {
  identity: (source: Identity, signal: AbortSignal) => Promise<{ id: number; full_name: string }>;
  commit: (
    source: Identity,
    branch: string,
    signal: AbortSignal,
  ) => Promise<{ sha: string; tree: { sha: string } }>;
  rootTree: (source: Identity, sha: string, signal: AbortSignal) => Promise<string>;
  tree: (source: Identity, sha: string, signal: AbortSignal) => Promise<Tree>;
  blob: (source: Identity, sha: string, signal: AbortSignal) => Promise<Uint8Array>;
};
export const objectId = (id: string) => /^[a-f0-9]{40}$/.test(id);
export const repoName = (name: string) =>
  /^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(name);
export const branchName = (name: string) => /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(name);

function retryIn(value: string | null, attempt: number) {
  if (!value) return 1000 * 2 ** attempt;
  if (/^\d+$/.test(value)) return Math.max(1000, Number(value) * 1000);
  const until = Date.parse(value);
  return Number.isFinite(until) ? Math.max(1000, until - Date.now()) : 1000 * 2 ** attempt;
}

export function githubReader(token: string, transport: typeof fetch = globalThis.fetch): GitReader {
  if (!token.trim()) throw new TypeError('Provide a repository read credential.');
  async function request(source: Identity, path: string, signal: AbortSignal, raw = false) {
    if (!repoName(source.repository)) throw Error('Invalid repository');
    const url = 'https://api.github.com/repos/' + source.repository + path;
    const deadline = Date.now() + 300000;
    for (let attempt = 0; attempt < 3; attempt++) {
      signal.throwIfAborted();
      const res = await transport(url, {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
        headers: {
          Authorization: 'Bearer ' + token,
          Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
          'User-Agent': 'docs-kit',
        },
      }).catch(() => undefined);
      signal.throwIfAborted();
      if (res?.ok) return res;
      await res?.body?.cancel();
      if (res && res.status !== 429 && res.status < 500) break;
      const delay = retryIn(res?.headers.get('retry-after') ?? null, attempt);
      if (attempt === 2 || Date.now() + delay >= deadline) break;
      await pause(delay, undefined, { signal });
    }
    throw Error('GitHub read failed.');
  }
  function resource(type: string, sha: string) {
    if (!objectId(sha)) throw Error('Invalid Git object ID');
    return '/git/' + type + '/' + sha;
  }
  async function rootTree(s: Identity, sha: string, signal: AbortSignal) {
    const data = (await (await request(s, resource('commits', sha), signal)).json()) as {
      sha: string;
      tree: { sha: string };
    };
    if (data.sha !== sha || !objectId(data.tree.sha)) throw Error('Unexpected commit');
    return data.tree.sha;
  }
  return {
    async identity(s, signal) {
      return (await (await request(s, '', signal)).json()) as { id: number; full_name: string };
    },
    async commit(s, branch, signal) {
      if (!branchName(branch)) throw Error('Invalid branch');
      const ref = (await (await request(s, '/git/ref/heads/' + branch, signal)).json()) as {
        ref: string;
        object: { type: string; sha: string };
      };
      if (ref.ref !== 'refs/heads/' + branch || ref.object.type !== 'commit') throw Error('Invalid ref');
      return { sha: ref.object.sha, tree: { sha: await rootTree(s, ref.object.sha, signal) } };
    },
    rootTree,
    async tree(s, sha, signal) {
      return (await (await request(s, resource('trees', sha), signal)).json()) as Tree;
    },
    async blob(s, sha, signal) {
      return new Uint8Array(
        await (await request(s, resource('blobs', sha), signal, true)).arrayBuffer(),
      );
    },
  };
}

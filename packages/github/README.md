# @anakonn/docs-github

```sh
npm install --save-dev --save-exact @anakonn/docs-github@0.3.0
```

Read selected internal documentation from GitHub at pinned Git object IDs using Node.js 24 or 26. No checkout, project install or publishing credentials are required.

```js
import { githubReader, resolveSources, readSources } from '@anakonn/docs-github';

const source = { id: 'ledger', repository: 'Example/ledger', repositoryId: 42 };
const scope = {
  site: { repository: 'Example/handbook', repositoryId: 41 },
  branch: 'main',
  allowed: [source],
};
const reader = githubReader(process.env.DOCS_READ_TOKEN);
const signal = AbortSignal.timeout(300_000);
const pins = await resolveSources([source], scope, reader, signal);
if (!pins.ok) throw new Error('Cannot resolve the approved repositories.');
const bundles = await readSources(pins.value, scope, reader, signal);
if (!bundles.ok) throw new Error('Cannot collect the complete source set.');
// Pass bundles.value to prepareSite() in a separate, credential-free build.
```

Use a credential scoped to metadata and contents read on the approved repositories only. Keep the scope independent of untrusted input and take pins only from the matching resolution step. Do not print credentials, content or private bundles. A failed call returns diagnostics without a partial result.

The adapter checks repository identity, reads `docs-kit.config.json` and traverses `docs/internal/` at the pinned commit. It checks permitted root files by metadata and downloads only referenced attachments. It rejects redirects, missing or truncated data, invalid objects and special files. Provide a custom `GitReader` for tests. A real installation needs its own independently approved numeric repository IDs.

For [public sites](https://github.com/Anakonn/docs-kit/blob/main/docs/public-sites.md), import `readPublicSources` and call `readPublicSources(pins.value, scope, reader, ['en', 'ko'], signal)`. This entry point reads the selected public locale trees at the same commit. It never traverses the internal documentation tree or downloads a repository root attachment. Pass the resulting bundles to `preparePublicSite`.

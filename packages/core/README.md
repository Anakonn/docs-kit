# @anakonn/docs-core

Validate the Markdown, MDX, sidebar metadata and attachment bytes of a single documentation tree without Astro or a network connection. Node.js 24 or 26, ESM.

Install the library directly if you use its ESM API. For the `docs-kit` command, install [@anakonn/docs-cli](https://www.npmjs.com/package/@anakonn/docs-cli) alone. It includes the matching version of core.

```sh
npm install --save-exact @anakonn/docs-core@0.3.0
```

```js
import { validateSource, selectContent } from '@anakonn/docs-core';

const result = validateSource({
  service: 'ledger',
  target: { audience: 'internal', locale: 'en' },
  policy: { allowedLinks: [], repositoryFiles: [] },
  files: new Map([
    [
      'docs/internal/_service.yaml',
      Buffer.from(
        'name: Ledger\nalias: Ledger\nicon: book\ndescription: Records\ngroups: [{id: guides, label: Guides, order: 10}]',
      ),
    ],
    [
      'docs/internal/index.md',
      Buffer.from('---\ntitle: Ledger\nsidebar: { group: guides }\n---\nWelcome.'),
    ],
  ]),
});
if (result.ok) {
  const published = selectContent(result.snapshot, 'published');
  if (published.ok) console.log(published.snapshot.documents.map((d) => d.slug));
}
```

Pass POSIX paths relative to the repository. Check filesystem links before reading, and pass only allowed source files and bytes. Never serialize a snapshot into public diagnostics. For the complete contract see the [Docs Kit guide](https://github.com/Anakonn/docs-kit#readme).

MIT

# @anakonn/docs-cli

Author, validate and preview Markdown and restricted MDX in one repository. Node.js 24 or 26 is required, including in Bun projects.

Install the CLI as a development dependency. It brings in the exact matching release of [@anakonn/docs-core](https://www.npmjs.com/package/@anakonn/docs-core).

```sh
npm install --save-dev --save-exact @anakonn/docs-cli@0.3.2
npx docs-kit init --service ledger --name Ledger --locale en --write
npx docs-kit new guides/refunds.mdx --group guides --title "Refunds"
npx docs-kit check --all
npx docs-kit dev --drafts
npx docs-kit dev stop
npx docs-kit build
npx docs-kit preview
npx docs-kit preview stop
```

Builds and server state live under `.wtmp/docs-kit/`. Add `/.wtmp/` to the repository’s `.gitignore` and run `npx docs-kit doctor` to check the workspace. Previews bind to `127.0.0.1` only. Builds exclude drafts. The CLI does not deploy or read other checkouts. See the [project documentation](https://github.com/Anakonn/docs-kit#readme) and [한국어 안내](https://github.com/Anakonn/docs-kit/blob/main/docs/ko.md).

## Upgrading from 0.3.1 with pnpm

If `pnpm peers check` still reports that MDX 8.2 expects `@astrojs/markdown-satteri` 0.5 but Starlight supplies 0.4, refresh just the CLI in your lockfile. Use these commands in a project where only the CLI brings in Starlight.

```sh
pnpm remove --lockfile-only @anakonn/docs-cli
pnpm add -D -E @anakonn/docs-cli@0.3.2
pnpm peers check
```

If the project also installs Starlight directly, follow the [site dependency guidance](https://github.com/Anakonn/docs-kit/tree/main/packages/astro).

MIT

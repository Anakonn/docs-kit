# @anakonn/docs-cli

Author, validate and preview Markdown and restricted MDX in one repository. Node.js 24 or 26 is required, including in Bun projects.

Install the CLI as a development dependency. It brings in the exact matching release of [@anakonn/docs-core](https://www.npmjs.com/package/@anakonn/docs-core).

```sh
npm install --save-dev --save-exact @anakonn/docs-cli@0.2.1
npx docs-kit init --service ledger --name Ledger --locale en --write
npx docs-kit new guides/refunds.mdx --group guides --title "Refunds"
npx docs-kit check --all
npx docs-kit dev --drafts
npx docs-kit dev stop
npx docs-kit build
npx docs-kit preview
npx docs-kit preview stop
```

Ignore `/tmp/` in your repository. Previews bind to `127.0.0.1` only. Builds exclude drafts. The CLI does not deploy or read other checkouts. See the [project documentation](https://github.com/Anakonn/docs-kit#readme) and [한국어 안내](https://github.com/Anakonn/docs-kit/blob/main/docs/ko.md).

MIT

# Docs Kit

[User guides](https://github.com/Anakonn/docs-kit/blob/main/docs/public/en/index.md) · [한국어 사용 안내](https://github.com/Anakonn/docs-kit/blob/main/docs/public/ko/index.md)

Write Markdown and restricted MDX next to the code they describe. Check every source file, review drafts in a local browser, then test a searchable static build of the published pages.

[한국어 시작하기](docs/ko.md) · [Authoring rules](docs/content.md) · [CLI reference](docs/cli.md) · [Ledger example](examples/ledger) · [Changelog](CHANGELOG.md)

| Package                                   | Purpose                                                                                |
| ----------------------------------------- | -------------------------------------------------------------------------------------- |
| [`@anakonn/docs-cli`](packages/cli)       | The `docs-kit` executable, local templates, Astro, Starlight and Pagefind              |
| [`@anakonn/docs-core`](packages/core)     | ESM validation and content selection without the site renderer                         |
| [`@anakonn/docs-astro`](packages/astro)   | Compose site-owned pages and optional service handbooks, then verify a Starlight build |
| [`@anakonn/docs-github`](packages/github) | Read approved source files at pinned commits                                           |

All four packages use the same version. Each consumer pins Core exactly. Use the latest patch of Node.js 24 or 26 on Linux x64 or macOS arm64. You can install with npm, pnpm or Bun. The executable runs on Node.js even in a Bun project.

## Try the example from source

Use pnpm 12.30.1 from the workspace manifest to build and run the included sample.

```sh
git clone https://github.com/Anakonn/docs-kit.git
cd docs-kit
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build
node packages/cli/dist/cli.js check --root examples/ledger --all
node packages/cli/dist/cli.js build --root examples/ledger --audience public
node packages/cli/dist/cli.js preview --root examples/ledger --audience public
```

Open [the English public example](http://127.0.0.1:4323/en/ledger/) and search for `englishrefund`. The Korean public edition has no refund page. The internal edition includes an MDX guide, an external reference and a draft you can view with `dev --drafts`.

```sh
node packages/cli/dist/cli.js preview stop --root examples/ledger --audience public
node packages/cli/dist/cli.js dev --root examples/ledger --drafts
node packages/cli/dist/cli.js dev stop --root examples/ledger
```

## Use in a service repository

Install [@anakonn/docs-cli](https://www.npmjs.com/package/@anakonn/docs-cli) as a development dependency. It installs the matching version of [@anakonn/docs-core](https://www.npmjs.com/package/@anakonn/docs-core). Build output lives in `.generated/docs-kit/`. Server state, logs and locks live in `.runtime/docs-kit/`. Ignore `/.generated/` and `/.runtime/` in Git. You can remove `.wtmp/` while servers are running. Run `pnpm exec docs-kit doctor` after initialization to check the selected workspace.

```sh
pnpm add -D -E @anakonn/docs-cli@0.3.4
pnpm exec docs-kit init --service ledger --name Ledger --locale en
pnpm exec docs-kit init --service ledger --name Ledger --locale en --write
pnpm exec docs-kit new guides/refund.mdx --group guides --title "Request a refund"
pnpm exec docs-kit check --all --max-warnings 0
pnpm exec docs-kit dev --drafts
```

Edit `docs/internal/guides/refund.mdx`. Once the page is ready, set `draft: false`, run `docs-kit build` and open `docs-kit preview` to check the menu, attachments and search results. Use `docs-kit dev stop` and `docs-kit preview stop` to shut down the servers.

A service can have one internal locale and several independent public locales. Each has a published index, its own [menu](examples/ledger/docs/internal/_service.yaml) and its own attachments. [Configure the audiences](examples/ledger/docs-kit.config.json) before adding their source trees. `check --all` checks all declared targets and catches stray sources.

The servers bind only to `127.0.0.1`. With dependencies installed, the authoring flow works offline. The CLI reads the selected repository and stages one target at a time under `.generated/docs-kit/`. Deployment, authentication and collecting other repositories belong to the consuming site.

## Build an internal documentation site

The [standalone site](examples/site) starts with its own home, guide, and search index. Run `pnpm --dir examples/site build` after the workspace build. It reads [site settings](examples/site/docs-kit.site.json) and requires no GitHub access.

To combine repositories, configure one internal locale, service identities, URL mappings and visibility rules in the site. Collect approved sources using [the GitHub adapter](packages/github). Pass the pinned bundles to [the Astro adapter](packages/astro), build in a fresh staging directory and verify the result. Keep internal content under the site's authentication policy. Authoring repositories can continue using only the CLI.

## Publish multilingual documentation

Define a default language and a list of category labels in the site. Put each local home under `src/content/docs/<locale>/index.md`. Each service writes its own `docs/public/<locale>/` tree. See [the public site guide](docs/public-sites.md) for a two-language configuration, collection and independent search indexes.

## Library and CI

- [Core usage and types](packages/core/README.md) cover the in-memory `validateSource` and `selectContent` APIs. Snapshots include source text. Treat them as sensitive whenever the input is private.
- [Config schema](packages/core/schemas/config-v1.schema.json) and [CLI report schema](packages/core/schemas/report-v1.schema.json) use JSON Schema 2020-12. Use `docs-kit check --all --reporter github` for file annotations.
- Run `pnpm run build`, `pnpm run quality` and `pnpm test` for a local check. `pnpm run pack:all` produces four archives and a SHA-512 manifest under `artifacts/packages/v<version>/`. `pnpm run smoke` installs the archives in twelve fresh projects using a temporary loopback registry. npm and pnpm enforce strict peer dependency checks. Installation of third-party dependencies needs registry access.
- See [release verification](docs/releasing.md) for the platform matrix, archive checks and publishing sequence.

## License

[MIT](LICENSE). Third-party dependencies retain their own licenses. See the notices for [core](packages/core/NOTICE.md), [CLI](packages/cli/NOTICE.md), [Astro](packages/astro/NOTICE.md) and [GitHub](packages/github/NOTICE.md).

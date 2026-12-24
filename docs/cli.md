# CLI reference

Run `docs-kit --help`, `docs-kit <command> --help` or `docs-kit --version` anywhere. All project commands read only `docs-kit.config.json` in the selected root. The default root is the working directory.

| Command            | Options and arguments                                                                                                             | Behavior                                                                                                                          |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `init`             | `--service ID --name TEXT --locale CODE [--write]`                                                                                | Plan a config, service menu and published index. Write only with `--write`. Choose `--audience public` for a public-only project. |
| `doctor`           | Common options                                                                                                                    | Check dependencies, native binaries, paths and workspace readiness. Run `check` separately for content.                           |
| `new`              | `[PATH] [--path PATH] [--format md\|mdx] [--group ID] [--title TEXT] [--label TEXT] [--description TEXT] [--order N] [--dry-run]` | Create one draft. Give the path once, relative to the selected source root.                                                       |
| `check`            | `[--all] [--max-warnings N] [--reporter text\|github]`                                                                            | Read all files including drafts. No writes or server. `--all` includes undeclared sources.                                        |
| `dev`              | `[--drafts] [--port N]`                                                                                                           | Watch a target, rebuild the local pages and reload the browser. Search is available in static preview.                            |
| `build`            | Common options                                                                                                                    | Stage one published target, verify the HTML, navigation, attachments and Pagefind output, then replace the last good build.       |
| `preview`          | `[--port N]`                                                                                                                      | Serve the last successful local build. Warn if the inputs or CLI version differ.                                                  |
| `dev` or `preview` | `status`, `logs` or `stop`                                                                                                        | Inspect or stop the matching instance. Logs show up to 100 recent lines in text mode.                                             |

## Common options

- `--root DIR` selects a project. `--lang en|ko` changes the CLI messages. The default language for messages is English.
- `--audience internal|public` defaults to internal when present. `--locale CODE` defaults to the declared internal or default public locale. A locale alone never switches the audience.
- `--all` on `check` visits internal first and then public locales in configured order. It cannot be combined with audience or locale options.
- `--json` writes a single newline-terminated [report](../packages/core/schemas/report-v1.schema.json). It turns off prompts and progress output. Use it separately from `--reporter`, help and version. Logs remain available via the text interface.
- Value options accept `--key value` and `--key=value`. Repeated flags and unknown arguments fail.

## Creating a document

The CLI prompts for missing format, group, title and path in a terminal. In CI, JSON mode and non-interactive use, provide the group, title and path. A suffix selects the format. Without a suffix or a format, the default is Markdown. The description and menu label default to the title. The next order is ten above the largest document, draft or link order in the group, starting at ten. Supply `--order` if the automatic value would overflow.

```sh
docs-kit new --path guides/refund --format mdx --group guides --title "Request a refund" --dry-run
docs-kit check --all --max-warnings 0 --json
docs-kit check --all --reporter github
```

## Local servers

Use `dev` on port 4322 and `preview` on 4323. Both run in the background on `127.0.0.1`. Specify another port from 1024 through 65535 at startup if a port is occupied. Each project, service, audience, locale and server kind has independent state. Stop an instance before changing its service ID or removing its config.

Internal paths start at `/<service>/` and public paths at `/<locale>/<service>/`. The local build lives in `.generated/docs-kit/<service>/<audience>/<locale>/dist/`. For the output directory use the first entry in `files` from `docs-kit build --json`. Server control records, locks and logs go in `.runtime/docs-kit/<service>/<audience>/<locale>/`. Keep both roots private and out of version control. Stop old servers before upgrading from 0.3.2. Rebuild once after upgrading. Clearing `.wtmp/` does not affect these outputs. On edit errors the live server retains the previous pages and shows a diagnostic. If `build/stale` appears, rerun `build` with the same target.

## Automation

Exit code 0 means success. Code 1 means invalid content, a creation conflict or too many warnings. Code 2 means a usage, configuration or runtime failure. An interrupt returns 130. A runtime error takes priority over content errors across targets.

Use the report's `ruleId` and `exitCode` for automation. Locations are repository-relative with one-based lines and UTF-16 columns. Diagnostics sort by UTF-8 path bytes, line, column and rule. Counts include validated drafts and their references before selection. `files` lists planned or written paths and is empty for read-only checks. Commands that write source files report `write` as `planned` or `written` on success. Server reports include a state and the running URL when applicable.

[Content rules](content.md) · [Example](../examples/ledger)

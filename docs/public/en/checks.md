---
title: 'Check links, drafts and search results'
description: 'Find out why a page is missing or a build still shows older text.'
sidebar:
  group: docs-kit
  label: 'Checks and search'
  order: 30
tags: ['Pagefind', 'CLI']
draft: false
---

## Choose the right check

```sh
npx docs-kit doctor
npx docs-kit check --all --max-warnings 0
npx docs-kit build --audience public --locale en
```

`doctor` checks the local environment. `check` validates content, including drafts. `build` selects published pages for one edition, renders them and checks the search index. Rebuild each language you plan to share.

## Diagnose a missing page

1. Check that `draft` is false and the group matches an ID in `_service.yaml`.
2. Check the language. `--locale` selects the content. `--lang` changes only the language of CLI messages.
3. Search in the static preview. The draft server does not build the search index.
4. If the build failed, fix the first reported file and build again. The last successful preview may still be visible.

## Use a repeatable check

Run `npx docs-kit check --all --max-warnings 0 --json` in continuous integration. Exit code 1 indicates invalid content or too many warnings. Code 2 means the arguments, configuration or runtime need attention. Look for `ruleId` and the reported location before editing the file.

[Return to the installation guide](index.md)

---
title: 'Add a page, a menu label and a translation'
description: 'Review a draft before including it in the handbook.'
sidebar:
  group: docs-kit
  label: 'Write a guide'
  order: 20
tags: ['Markdown', 'MDX']
draft: false
---

## Add an import guide

The Atlas starter includes a group named `guides` in `_service.yaml`. Create a page in that group. A file name uses lowercase words separated by hyphens.

```sh
npx docs-kit new guides/import.md --group guides --title "Import a file" --audience public --locale en
npx docs-kit dev --drafts --audience public --locale en
```

Open `http://127.0.0.1:4322/en/atlas/` and choose the new draft. Replace the sample text with a task your reader can finish. Use a heading such as `## Choose a file` and describe what success looks like.

## Publish a draft locally

Keep the opening and closing `---` lines. Set the menu entry and the draft flag in the header, keeping the title and description.

```yaml
sidebar:
  group: guides
  label: Import
  order: 20
draft: false
```

Use a relative link from the home page, such as `[Import a file](guides/import.md)`. Published pages can only link to published pages. Stop the draft server and run [the publication checks](checks.md).

```sh
npx docs-kit dev stop --audience public --locale en
```

## Add a second language

Add `ko` to the public locales in the project settings. Beside the English folder, create a `ko` folder with its own translated menu and published index. Keep the same relative file names for translations. Each language has its own links, assets and search results. An untranslated page stays absent from that edition.

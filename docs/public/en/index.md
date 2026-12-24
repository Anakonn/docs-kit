---
title: 'Build your first handbook with Docs Kit'
description: 'Create an English handbook and open the finished pages on your computer.'
sidebar:
  group: docs-kit
  label: 'Install and build'
  order: 10
tags: ['Docs Kit', 'CLI']
draft: false
---

## Start in an empty project

Use Node.js 24 or 26 on Linux x64 or macOS arm64. In a folder with a package manifest, install the command line tool and check its version.

```sh
npm install --save-dev --save-exact @anakonn/docs-cli@0.3.3
npx docs-kit --version
```

Build output lives in `.generated/docs-kit/`. Server state, logs and locks live in `.runtime/docs-kit/`. Ignore `/.generated/` and `/.runtime/` in Git. You can remove `.wtmp/` while servers are running.

## Create the Atlas handbook

Run the first command to see which files will be created. If those paths are free, repeat it with `--write`. The tool creates the project settings, a menu and a published home page.

```sh
npx docs-kit init --service atlas --name Atlas --audience public --locale en
npx docs-kit init --service atlas --name Atlas --audience public --locale en --write
npx docs-kit check --all --max-warnings 0
```

## Read the result

```sh
npx docs-kit build --audience public --locale en
npx docs-kit preview --audience public --locale en
```

Open `http://127.0.0.1:4323/en/atlas/`. Check the home page and search for Atlas. Stop the background server when you finish.

```sh
npx docs-kit preview stop --audience public --locale en
```

Next, [add a page to the menu](authoring.md).

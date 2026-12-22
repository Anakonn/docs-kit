# Building a public site

Set up the [standalone site](../examples/site) with separate local homes at `src/content/docs/en/index.md` and `src/content/docs/ko/index.md`. Move each local guide into its language folder. Give every guide a title and a `sidebar.group` such as `guides`. Use the same relative path in each language to connect translations.

```json
{
  "schemaVersion": 1,
  "product": "handbook",
  "audience": "public",
  "defaultLocale": "en",
  "locales": ["en", "ko"],
  "categories": [{ "id": "guides", "order": 10, "labels": { "en": "Guides", "ko": "안내" } }],
  "sources": []
}
```

Define the category order and labels here. Authors set a matching group ID in each language's `_service.yaml` and on each page. An automatic menu combines pages from every source. Set `navigation` to `{"mode":"hybrid","items":[{"type":"page","path":"/ledger/"},{"type":"category","category":"guides"}]}` to lead with the ledger home and its category. The path excludes the language prefix. Manual mode uses only the listed entries. A page must exist in at least one language.

## Collect and build

An empty source list works offline. To add an approved service, add an object such as `{"id":"ledger","repository":"Example/ledger","repositoryId":42}` to `sources`. Resolve it with an independent allowlist. Use [readPublicSources](../packages/github) to collect only the selected languages under `docs/public/`. Transfer the complete result privately to a build process without credentials.

```js
import { readFile } from 'node:fs/promises';
import {
  parsePublicSiteConfig,
  preparePublicSite,
  readLocalSite,
  stageSite,
  verifyOutput,
} from '@anakonn/docs-astro';

function checked(result) {
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
export async function build(root, bundles, runAstro) {
  const config = checked(parsePublicSiteConfig(await readFile(root + '/docs-kit.site.json')));
  const local = checked(await readLocalSite(root));
  const site = checked(preparePublicSite(config, local, bundles));
  const outputs = [];
  for (const plan of site.plans) {
    const stage = checked(await stageSite(plan, { root }));
    await runAstro(stage.root);
    const dist = stage.root + '/dist';
    const receipt = checked(await verifyOutput(plan, { root: dist }));
    outputs.push({ locale: plan.config.locale, dist, receipt });
  }
  return outputs;
}
```

Run Astro from the generated directory with the [example config](../examples/site/astro.config.mjs). Keep common static files in `public/` and translated ones in `public/<locale>/`. Associate removable files with their local owners, for example `{ owners: { 'public/en/checklist.pdf': ['/en/guide/'] } }` in `readLocalSite`. Do not reuse the same filename for common and translated files.

## Serve and switch languages

Publish only verified distributions under `/<locale>/`. Keep manifests, receipts, private metadata and stages out of the web root. Direct `/` to the default language. Load Pagefind from that language's own base path. Add site-specific confidential markers to `verifyOutput` with `forbiddenText`.

A service page at `docs/public/en/pay.md` becomes `/en/ledger/pay/`. In the site's theme, look up `publication.translations['/ledger/pay/']` from `loadStage()`. Offer only the paths present in this map. If a translation is missing, explain that to the reader and offer the target language home. Link to the default edition only if that page exists. Drafts and exclusions such as `{"locale":"ko","source":"ledger","slug":"pay"}` in the site's `hidden` array remove the page from the corresponding menu, routes, alternate links and search index.

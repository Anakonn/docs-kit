# @anakonn/docs-astro

```sh
npm install --save-dev --save-exact @anakonn/docs-astro@0.3.4 astro@7.5.3 @astrojs/starlight@0.43.4 @astrojs/mdx@8.1.6 @astrojs/markdown-remark@7.4.0
```

Build a site-owned Astro Starlight handbook with optional documentation from other repositories. The site controls routes, navigation, permanent exclusions and the presentation of published pages. The adapter is ESM for Node.js 24 or 26.

Install `@anakonn/docs-astro` alongside the site's Astro and Starlight dependencies. The [standalone example](https://github.com/Anakonn/docs-kit/tree/main/examples/site) includes a complete Astro config, a site-owned home and a build script. No GitHub dependency or credential is needed when `sources` is empty.

Starlight 0.43 uses `@astrojs/markdown-satteri` 0.4. Pin `@astrojs/mdx` to 8.1.6 in the site so the MDX integration uses that same line. MDX 8.2 requires 0.5. Astro 7.5 can keep its own version of the processor.

For an existing pnpm site, run `pnpm peers check` after upgrading. If the lockfile still resolves MDX 8.2 under Starlight, constrain only that edge in the site's `pnpm-workspace.yaml` and run `pnpm install` again. Fresh installs using the versions above do not need this override.

```yaml
overrides:
  '@astrojs/starlight@0.43.4>@astrojs/mdx': 8.1.6
```

```js
import { readFile } from 'node:fs/promises';
import {
  parseSiteConfig,
  readLocalSite,
  prepareSite,
  stageSite,
  verifyOutput,
} from '@anakonn/docs-astro';

function unwrap(result) {
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
const root = process.cwd();
const config = unwrap(parseSiteConfig(await readFile('docs-kit.site.json')));
const local = unwrap(await readLocalSite(root));
const plan = unwrap(prepareSite(config, local));
const stage = unwrap(await stageSite(plan, { root }));
// Run astro build from stage.root with the example's loadStage() integration.
const receipt = unwrap(await verifyOutput(plan, { root: stage.root + '/dist' }));
```

The schema is exported as `@anakonn/docs-astro/site-config.schema.json`. Version 1 supports a single internal locale. Pass all validated source bundles as the third argument to `prepareSite`. Never include credentials, let imported code configure the build or fall back to a partial set. Local files are trusted site code. Use `owners` to associate removable public files with local page routes. Unowned public files are common assets.

Run `loadStage()` in Astro config and register both its remark guard and integration. Set `pagefind: stage.hasSearch ? undefined : false` in the Starlight options. When all searchable documents are hidden, skip loading the browser search client too. The generated catalog contains visible pages and ordered navigation. The build-only manifest contains source text and must remain private. Use a fresh directory per build. Verify route, heading, attachment and Pagefind output before serving only the verified distribution. Pass `queries` and a `search` callback for additional search probes. Protect internal HTML, search data, documents and attachments with the site's own access controls.

## Public sites

For [public multilingual sites](https://github.com/Anakonn/docs-kit/blob/main/docs/public-sites.md), use `parsePublicSiteConfig` and `preparePublicSite` with the separate `@anakonn/docs-astro/public-site-config.schema.json` schema. Stage and verify each plan individually. Set Astro's base to `loadStage().publication.base` and Starlight's root language to `publication.locale`. Copy verified files into the matching locale directory only after every plan passes. The translation map contains published URLs only.

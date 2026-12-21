import { build } from 'astro';
import starlight from '@astrojs/starlight';
import { unified } from '@astrojs/markdown-remark';
import mdx from '@astrojs/mdx';
import type { UserConfig, Plugin } from 'vite';
import type { PluginContext } from 'rolldown';
import type { Root } from 'mdast';
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { prepareTree } from '@anakonn/docs-core/compiler';
import { sidebar, sourceFile, type Job } from './pages.js';

// Always run in a disposable process. Astro, Vite and Pagefind can log to stdout,
// load config from the working directory and keep process-global module caches.
const { snapshot, policy, search } = JSON.parse(readFileSync(0, 'utf8')) as Job;
const pages = new Map(snapshot.documents.map((d) => [sourceFile(snapshot, d), d]));
const inspected = new Set<string>();

function guard() {
  return (tree: Root, file: { path: string }) => {
    const name = relative(process.cwd(), file.path);
    const page = pages.get(name);
    if (!page) throw new Error('Unexpected compiler input.');
    prepareTree(tree, page, snapshot, policy);
    inspected.add(name);
  };
}

// Astro treats an absolute virtual module outside the top-level root
// as project-relative. Explicit Vite FS ids keep cross-volume installs working.
const virtualFiles: Plugin = {
  name: 'docs-kit:astro-fs',
  enforce: 'pre',
  resolveId(this: PluginContext, id, importer) {
    if (importer?.startsWith('/@fs/') && importer.includes('.astro?astro&'))
      return this.resolve(id, importer.slice(4), { skipSelf: true });
    if (
      id.startsWith('/') &&
      !id.startsWith('/@fs/') &&
      id.includes('.astro?astro&') &&
      id.includes('/node_modules/') &&
      id.split('/')[1] !== process.cwd().split('/')[1]
    )
      return '/@fs' + id;
    return null;
  },
};

const locale = snapshot.target.locale;
await build({
  root: process.cwd(),
  configFile: false,
  logLevel: 'error',
  output: 'static',
  trailingSlash: 'always',
  devToolbar: { enabled: false },
  vite: {
    plugins: [virtualFiles],
    ssr: { external: ['satteri'] },
    css: { postcss: { plugins: [] } },
    build: { sourcemap: false },
  } satisfies UserConfig,
  markdown: { processor: unified({ remarkPlugins: [guard] }) },
  integrations: [
    starlight({
      title: snapshot.metadata.name,
      description: snapshot.metadata.description,
      locales: { root: { label: locale, lang: locale } },
      sidebar: sidebar(snapshot),
      pagefind: search,
      customCss: ['./src/preview.css'],
    }),
    mdx({ optimize: true }),
  ],
});
if (inspected.size !== pages.size)
  throw new Error('Not all documents passed through the compiler guard.');

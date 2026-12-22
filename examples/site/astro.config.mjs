import { defineConfig } from 'astro/config'
import starlight from '@astrojs/starlight'
import { unified } from '@astrojs/markdown-remark'
import mdx from '@astrojs/mdx'
import { loadStage } from '@anakonn/docs-astro'

const stage = loadStage()
const publication = stage.publication
export default defineConfig({
  site: 'https://handbook.example.org',
  base: publication?.base,
  trailingSlash: 'always',
  markdown: { processor: unified({ remarkPlugins: [stage.guard] }) },
  integrations: [
    starlight({ title: 'Handbook', locales: publication ? { root: { label: publication.locale, lang: publication.locale } } : undefined, sidebar: stage.sidebar, pagefind: stage.hasSearch ? undefined : false }),
    mdx({optimize:true}),
    stage.integration,
  ],
})

import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { parseSiteConfig, readLocalSite, prepareSite, stageSite, verifyOutput } from '@anakonn/docs-astro'

function unwrap(result) {
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics))
  return result.value
}

const root = process.cwd()
const config = unwrap(parseSiteConfig(readFileSync('docs-kit.site.json')))
const local = unwrap(await readLocalSite(root))
const plan = unwrap(prepareSite(config, local))
const stage = unwrap(await stageSite(plan, { root }))
execFileSync(join(root, 'node_modules/.bin/astro'), ['build'], { cwd: stage.root, stdio: 'inherit' })
const output = join(stage.root, 'dist')
console.log(output, unwrap(await verifyOutput(plan, { root: output })))

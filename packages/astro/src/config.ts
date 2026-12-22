import { Ajv2020 } from 'ajv/dist/2020.js';
import schema from '../schemas/site-config-v1.schema.json' with { type: 'json' };
import { menuUrl } from '@anakonn/docs-core/compiler';
import { failure, success, parseJSON, line, type SiteResult } from '@anakonn/docs-core/integration';
import type { SiteConfig, PublicSiteConfig } from './types.js';
const valid = new Ajv2020({ strict: true, ownProperties: true }).compile<SiteConfig>(schema);
export function checkSite(config: unknown): SiteResult<SiteConfig> {
  if (!valid(config))
    return failure('config', 'site/config', 'Check the internal site schema and required fields.');
  const checked = checkSources(config);
  if (!checked.ok) return checked;
  return validateNavigation(config, checked.value);
}
export function checkSources(config: SiteConfig | PublicSiteConfig): SiteResult<Set<string>> {
  const ids = new Set<string>(),
    names = new Set<string>(),
    repos = new Set<number>();
  for (const s of config.sources) {
    const name = s.repository.toLowerCase();
    if (ids.has(s.id) || names.has(name) || repos.has(s.repositoryId))
      return failure('config', 'site/source-identity', 'Use one ID per repository.', s.id);
    ids.add(s.id);
    names.add(name);
    repos.add(s.repositoryId);
    if (s.allowedLinks?.some((link) => !menuUrl(link)))
      return failure('config', 'site/config', 'Check allowed HTTPS links.', s.id);
  }
  return success(ids);
}
function validateNavigation(config: SiteConfig, ids: Set<string>): SiteResult<SiteConfig> {
  const manual = new Set<string>();
  for (const item of config.navigation?.mode === 'automatic' ? [] : (config.navigation?.items ?? [])) {
    if ('source' in item && !ids.has(item.source))
      return failure('config', 'nav/unknown', 'Menu source is not registered.', item.source);
    if (item.type === 'page') {
      if (manual.has(item.path) || (item.label !== undefined && !line(item.label)))
        return failure(
          'config',
          'nav/unknown',
          'Duplicate page or invalid label.',
          undefined,
          item.path,
        );
      manual.add(item.path);
    }
  }
  return success(config);
}
export function parseSiteConfig(bytes: Uint8Array): SiteResult<SiteConfig> {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('Expected site configuration bytes.');
  try {
    if (bytes.length <= 1024 * 1024) return checkSite(parseJSON(bytes));
  } catch {
    /* invalid UTF-8 or JSON */
  }
  return failure('config', 'site/config', 'Expected unique keys and valid UTF-8 JSON up to 1 MiB.');
}

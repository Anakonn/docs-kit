import { Ajv2020 } from 'ajv/dist/2020.js';
import schema from '../schemas/public-site-config-v1.schema.json' with { type: 'json' };
import {
  authorConfig,
  parseJSON,
  failure,
  success,
  line,
  type SourceBundle,
  type SiteResult,
} from '@anakonn/docs-core/integration';
import { MiB } from '@anakonn/docs-core/compiler';
import type { PublicSiteConfig, PublicSite, SitePlan, LocalSite, LocaleConfig } from './types.js';
import { checkSources } from './config.js';
import { assemble } from './plan.js';
import { contentDir } from './util.js';
import { publicMenu } from './public-menu.js';

const valid = new Ajv2020({ strict: true, ownProperties: true }).compile<PublicSiteConfig>(schema);
function checked(value: unknown): SiteResult<PublicSiteConfig> {
  if (!valid(value) || !value.locales.includes(value.defaultLocale))
    return failure('config', 'site/config', 'Select a default locale and valid public inputs.');
  const ids = checkSources(value);
  if (!ids.ok) return ids;
  const categories = new Set<string>();
  for (const { id, labels } of value.categories) {
    if (
      categories.has(id) ||
      Object.keys(labels).length !== value.locales.length ||
      value.locales.some((l) => !Object.hasOwn(labels, l) || !line(labels[l]))
    )
      return failure('config', 'site/category', 'Provide one category label per locale.');
    categories.add(id);
  }
  if (value.hidden?.some((h) => !value.locales.includes(h.locale)))
    return failure('config', 'site/locale', 'Unknown hidden locale.');
  return success(value);
}
export function parsePublicSiteConfig(bytes: Uint8Array): SiteResult<PublicSiteConfig> {
  try {
    if (bytes instanceof Uint8Array && bytes.length <= MiB) return checked(parseJSON(bytes));
  } catch {
    /* report a generic error, never echo the input */
  }
  return failure('config', 'site/config', 'Use a valid public configuration up to 1 MiB.');
}

function localInput(local: LocalSite, locale: string, locales: string[]): LocalSite {
  const prefix = '/' + locale + '/';
  const files = new Map<string, Uint8Array>();
  for (const [file, data] of local.files) {
    if (file.startsWith(contentDir)) {
      const path = file.slice(contentDir.length);
      if (path.startsWith(locale + '/')) files.set(contentDir + path.slice(locale.length + 1), data);
    } else if (file.startsWith('public/')) {
      const path = file.slice(7);
      if (!locales.some((l) => path.startsWith(l + '/'))) files.set(file, data);
      else if (path.startsWith(locale + '/')) files.set('public/' + path.slice(locale.length + 1), data);
    } else files.set(file, data);
  }
  const pages = local.pages
    .filter((p) => p.route.startsWith(prefix))
    .map((p) => ({
      ...p,
      file: contentDir + p.file.slice(contentDir.length + locale.length + 1),
      route: p.route.slice(locale.length + 1),
    }));
  const owners: Record<string, string[]> = {};
  for (const [file, refs] of Object.entries(local.owners ?? {})) {
    if (!file.startsWith('public/' + locale + '/')) continue;
    owners['public/' + file.slice(8 + locale.length)] = refs.map((r) => r.slice(locale.length + 1));
  }
  return { ...local, files, pages, owners };
}

function validateLocal(local: LocalSite, locales: string[]) {
  if (
    local.pages.some(
      (p) =>
        !locales.some(
          (l) => p.file.startsWith(contentDir + l + '/') && p.route.startsWith('/' + l + '/'),
        ),
    )
  )
    return false;
  for (const file of local.files.keys()) {
    if (!file.startsWith('public/')) continue;
    const path = file.slice(7);
    const locale = locales.find((l) => path.startsWith(l + '/'));
    if (locale && local.files.has('public/' + path.slice(locale.length + 1))) return false;
  }
  const known = new Set(local.pages.map((p) => p.route));
  return Object.entries(local.owners ?? {}).every(
    ([file, refs]) =>
      local.files.has(file) &&
      locales.some(
        (l) =>
          file.startsWith('public/' + l + '/') &&
          refs.every((r) => r.startsWith('/' + l + '/') && known.has(r)),
      ),
  );
}

function inspect(config: PublicSiteConfig, bundles: readonly SourceBundle[]) {
  const byId = new Map(bundles.map((b) => [b.pin.id, b]));
  if (config.sources.length !== bundles.length || byId.size !== bundles.length) throw Error();
  return config.sources.map((s) => {
    const b = byId.get(s.id);
    if (!b || b.configBytes.byteLength > MiB || b.existingRootFiles.length) throw Error();
    const author = authorConfig(parseJSON(b.configBytes));
    if (author.service !== s.id || !author.public) throw Error();
    const locales = author.public.locales.filter((l) => config.locales.includes(l));
    if (
      !locales.length ||
      [...b.files.keys()].some((k) => !locales.some((l) => k.startsWith('docs/public/' + l + '/')))
    )
      throw Error();
    return { source: { ...s, basePath: '/' + s.id + '/' }, bundle: b, locales };
  });
}

function localized(
  config: PublicSiteConfig,
  local: LocalSite,
  bundles: readonly SourceBundle[],
): SiteResult<SitePlan[]> {
  const all = inspect(config, bundles);
  const plans: SitePlan[] = [];
  for (const locale of config.locales) {
    const selected = all.filter((s) => s.locales.includes(locale));
    const slice = selected.map(({ bundle }) => ({
      ...bundle,
      files: new Map(
        [...bundle.files].filter(([path]) => path.startsWith('docs/public/' + locale + '/')),
      ),
    }));
    const current: LocaleConfig = {
      schemaVersion: 1,
      product: config.product,
      audience: 'public',
      categories: config.categories,
      locale,
      sources: selected.map((s) => s.source),
      hidden: config.hidden?.filter((h) => h.locale === locale),
    };
    const plan = assemble(current, localInput(local, locale, config.locales), slice);
    if (!plan.ok) return plan;
    const menu = publicMenu(config, plan.value);
    if (!menu.ok) return menu;
    plan.value.catalog.navigation = menu.value;
    plans.push(plan.value);
  }
  const nav = config.navigation;
  if (nav && nav.mode !== 'automatic') {
    const routes = new Set(plans.flatMap((p) => p.catalog.pages.map((page) => page.route)));
    for (const item of nav.items) {
      if (item.type === 'page' && !routes.has(item.path))
        return failure(
          'plan',
          'nav/unknown',
          'The page is unavailable in every language.',
          undefined,
          item.path,
        );
    }
  }
  return success(plans);
}

function connect(config: PublicSiteConfig, plans: SitePlan[]) {
  const byKey = new Map<string, Record<string, string>>();
  for (const plan of plans) {
    for (const p of plan.catalog.pages) {
      const key = p.source + ':' + p.slug;
      if (!byKey.has(key)) byKey.set(key, {});
      byKey.get(key)![plan.config.locale] = '/' + plan.config.locale + p.route;
    }
  }
  for (const plan of plans) {
    const locale = plan.config.locale;
    const translations = Object.fromEntries(
      plan.catalog.pages.map((p) => [p.route, byKey.get(p.source + ':' + p.slug)!]),
    );
    plan.publication = {
      locale,
      defaultLocale: config.defaultLocale,
      locales: config.locales,
      base: '/' + locale,
      translations,
    };
  }
}
export function preparePublicSite(
  config: PublicSiteConfig,
  local: LocalSite,
  bundles: readonly SourceBundle[] = [],
): SiteResult<PublicSite> {
  const parsed = checked(config);
  if (!parsed.ok) return parsed;
  if (!validateLocal(local, config.locales))
    return failure(
      'validate',
      'site/local',
      'Keep local pages and owned files in their declared locale.',
    );
  try {
    const result = localized(config, local, bundles);
    if (!result.ok) return result;
    connect(config, result.value);
    return success({ defaultLocale: config.defaultLocale, plans: result.value });
  } catch {
    return failure(
      'validate',
      'site/source-identity',
      'Expected one public bundle per approved repository and only selected languages.',
    );
  }
}

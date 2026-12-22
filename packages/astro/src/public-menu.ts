import { compare } from '@anakonn/docs-core/compiler';
import { failure, success, type SiteResult } from '@anakonn/docs-core/integration';
import type { PublicSiteConfig, SitePlan, NavItem, NavSection } from './types.js';

function compareItems(a: NavItem, b: NavItem) {
  return a.order - b.order || compare(a.source, b.source) || compare(a.key, b.key);
}
function menuEntries(plan: SitePlan) {
  const all: NavItem[] = plan.catalog.pages
    .filter((p) => p.route !== '/')
    .map((p) => ({
      label: p.label,
      href: p.route,
      external: false,
      source: p.source,
      group: p.group,
      order: p.order,
      key: p.slug,
    }));
  for (const { id, links } of plan.catalog.services)
    for (const link of links)
      all.push({
        label: link.label,
        href: link.url,
        external: true,
        source: id,
        group: link.group,
        order: link.order,
        key: link.url,
      });
  return all.sort(compareItems);
}
export function publicMenu(config: PublicSiteConfig, plan: SitePlan): SiteResult<NavSection[]> {
  const items = menuEntries(plan);
  const groups = config.categories.toSorted((a, b) => a.order - b.order || compare(a.id, b.id));
  const labels = new Map(groups.map((g) => [g.id, g.labels[plan.config.locale]]));
  const declared = plan.sources.flatMap((s) => s.snapshot.metadata.groups.map((g) => g.id));
  if (items.some((i) => !labels.has(i.group)) || declared.some((id) => !labels.has(id)))
    return failure(
      'plan',
      'site/category',
      'Use site-owned public category IDs in local and imported content.',
    );
  return sections(config.navigation, items, labels);
}
function sections(
  nav: PublicSiteConfig['navigation'],
  items: NavItem[],
  labels: Map<string, string>,
): SiteResult<NavSection[]> {
  const result: NavSection[] = [],
    used = new Set<string>();
  function append(group: string, label: string, rows: NavItem[]) {
    const selected = rows.filter((row) => {
      if (used.has(row.href)) return false;
      used.add(row.href);
      return true;
    });
    if (selected.length) result.push({ source: 'public', group, label, items: selected });
  }
  function category(id: string) {
    append(
      id,
      labels.get(id)!,
      items.filter((i) => i.group === id),
    );
  }
  if (nav && nav.mode !== 'automatic') {
    for (const block of nav.items) {
      if (block.type === 'category') {
        if (!labels.has(block.category))
          return failure('plan', 'nav/unknown', 'Unknown public category.');
        category(block.category);
      } else {
        const page = items.find((i) => i.href === block.path);
        if (page) append(page.group, '', [page]);
      }
    }
  }
  if (nav?.mode !== 'manual') for (const id of labels.keys()) category(id);
  return success(result);
}

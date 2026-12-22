import { compare } from '@anakonn/docs-core/compiler';
import type { SiteIssue } from '@anakonn/docs-core/integration';
import type { SiteConfig, Page, Block, NavItem, NavSection, RenderSource } from './types.js';
import { issue } from './util.js';

function row(p: Page): NavItem {
  return {
    source: p.source,
    group: p.group,
    key: p.slug,
    href: p.route,
    external: false,
    order: p.order,
    label: p.label,
  };
}
function sorted(items: NavItem[]) {
  return items.sort((a, b) => a.order - b.order || compare(a.key, b.key));
}
function blocks(c: SiteConfig): Block[] {
  if (c.navigation && c.navigation.mode !== 'automatic') return c.navigation.items;
  return [{ type: 'local' }, ...c.sources.map((s) => ({ type: 'source' as const, source: s.id }))];
}
export function navigation(
  c: SiteConfig,
  pages: Page[],
  sources: RenderSource[],
  localPaths: string[],
  issues: SiteIssue[],
) {
  const result: NavSection[] = [],
    used = new Set<string>();
  function add(source: string, group: string, label: string, items: NavItem[]) {
    const chosen = items.filter((item) => {
      const key = item.external ? source + ':' + item.href : item.href;
      if (used.has(key)) return false;
      used.add(key);
      return true;
    });
    if (chosen.length) result.push({ source, group, label, items: chosen });
  }

  function appendLocal(b: Extract<Block, { type: 'local' }>) {
    const prefix = b.directory ? '/' + b.directory + '/' : '/';
    if (b.directory && !localPaths.some((r) => r.startsWith(prefix)))
      issues.push(issue('plan', 'nav/unknown', 'Missing local directory.', 'local', prefix));
    const items = pages.filter((p) => p.source === 'local' && p.route.startsWith(prefix)).map(row);
    add('local', '', b.directory ?? '', sorted(items));
  }
  function appendGroup(b: Extract<Block, { source: string }>) {
    const s = sources.find((s) => s.pin.id === b.source);
    if (!s) return;
    const { metadata } = s.snapshot;
    const groups = metadata.groups.filter((g) => b.type === 'source' || b.group === g.id);
    if (!groups.length && b.type === 'group')
      issues.push(issue('plan', 'nav/unknown', 'Missing group.', b.source));
    const docs = pages.filter((p) => p.source === b.source);
    if (!docs.length) return;
    if (b.type === 'source') add(b.source, '', '', docs.filter((p) => p.home).map(row));
    for (const g of groups) {
      const items = docs.filter((p) => p.group === g.id).map(row);
      for (const l of metadata.links.filter((l) => l.group === g.id)) {
        items.push({
          source: b.source,
          group: g.id,
          key: l.url,
          href: l.url,
          external: true,
          label: l.label,
          order: l.order,
        });
      }
      add(b.source, g.id, g.label, sorted(items));
    }
  }
  for (const b of blocks(c)) {
    if (b.type === 'page') {
      const p = pages.find((p) => p.route === b.path);
      if (!p)
        issues.push(issue('plan', 'nav/unknown', 'Manual page is not published.', undefined, b.path));
      else add(p.source, p.group, '', [{ ...row(p), label: b.label ?? p.label }]);
    } else if (b.type === 'local') {
      appendLocal(b);
    } else appendGroup(b);
  }
  return result;
}

import { parseDocument, visit, isAlias, isNode, isScalar, LineCounter } from 'yaml';
import type { Service, Document, Target } from './types.js';
import { Invalid, line, fields, idPattern, order, compare } from './rules.js';

const icons = new Set([
  'key',
  'book',
  'database',
  'cloud',
  'sync',
  'code',
  'webhook',
  'shield',
  'layers',
]);

function mapping(text: string, rule: string, offset = 0) {
  const counter = new LineCounter();
  function fail(index = 0): never {
    const { line, col } = counter.linePos(index);
    throw new Invalid(
      rule,
      'Use a single YAML mapping without duplicate keys, aliases, anchors or tags.',
      { line: offset + Math.max(1, line), column: Math.max(1, col) },
    );
  }
  const yaml = parseDocument(text, { lineCounter: counter, schema: 'core', prettyErrors: false });
  const issue = yaml.errors[0] ?? yaml.warnings[0];
  if (issue) fail(issue.pos[0]);
  visit(yaml, (key, node, path) => {
    if (
      path.length > 32 ||
      isAlias(node) ||
      (isNode(node) && (node.tag || node.anchor)) ||
      (key === 'key' && (!isScalar(node) || typeof node.value !== 'string'))
    ) {
      fail(isNode(node) ? node.range?.[0] : 0);
    }
  });
  return {
    value: yaml.toJS({ maxAliasCount: 0 }) as unknown,
    at: (...keys: string[]) => {
      const node = yaml.getIn(keys, true);
      const { line, col } = counter.linePos(isNode(node) ? (node.range?.[0] ?? 0) : 0);
      return { line: offset + Math.max(1, line), column: Math.max(1, col) };
    },
  };
}

function groups(value: unknown): Service['groups'] {
  if (!Array.isArray(value) || !value.length || value.length > 20) {
    throw new Invalid('service/invalid', 'Define 1–20 sidebar groups.');
  }
  const ids = new Set<string>();
  const labels = new Set<string>();
  return value
    .map((group: unknown) => {
      if (
        !fields(group, ['id', 'label', 'order']) ||
        !line(group.id) ||
        !idPattern.test(group.id) ||
        !line(group.label) ||
        !order(group.order) ||
        ids.has(group.id) ||
        labels.has(group.label)
      ) {
        throw new Invalid(
          'service/invalid',
          'Give every group a unique ID, label and an integer order.',
        );
      }
      ids.add(group.id);
      labels.add(group.label);
      return { id: group.id, label: group.label, order: group.order };
    })
    .sort((a, b) => a.order - b.order || compare(a.id, b.id));
}

function links(value: unknown, menu: Service['groups'], allowed: readonly string[]): Service['links'] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20)
    throw new Invalid('service/invalid', 'Supply at most 20 menu links.');
  const seen = new Set<string>();
  const rank = new Map(menu.map((group, i) => [group.id, i]));
  return value
    .map((item: unknown) => {
      if (
        !fields(item, ['label', 'description', 'url', 'group', 'order']) ||
        !line(item.label) ||
        !line(item.description) ||
        !order(item.order) ||
        !line(item.url) ||
        !allowed.includes(item.url) ||
        seen.has(item.url)
      ) {
        throw new Invalid(
          'service/invalid',
          'Use unique, explicitly allowed menu URLs, labels, descriptions and integer orders.',
        );
      }
      if (!line(item.group) || !rank.has(item.group))
        throw new Invalid('service/unknown-group', 'Choose a declared group for every menu link.');
      seen.add(item.url);
      return {
        group: item.group,
        label: item.label,
        description: item.description,
        order: item.order,
        url: item.url,
      };
    })
    .sort(
      (a, b) => rank.get(a.group)! - rank.get(b.group)! || a.order - b.order || compare(a.url, b.url),
    );
}

export function readService(text: string, allowed: readonly string[]): Service {
  const { value: s } = mapping(text, 'service/invalid');
  if (
    !fields(s, ['name', 'alias', 'icon', 'tagline', 'description', 'groups', 'links']) ||
    !line(s.name) ||
    !line(s.alias) ||
    !line(s.icon) ||
    !icons.has(s.icon) ||
    !line(s.description) ||
    (s.tagline !== undefined && !line(s.tagline))
  )
    throw new Invalid('service/invalid', 'Check service name, alias, icon, description and tagline.');
  const menu = groups(s.groups);
  return {
    name: s.name,
    alias: s.alias,
    icon: s.icon,
    tagline: s.tagline ?? s.description,
    description: s.description,
    groups: menu,
    links: links(s.links, menu, allowed),
  };
}

const headerKeys = ['title', 'description', 'sidebar', 'tags', 'draft', 'visibility', 'locale'];

type Location = ReturnType<typeof mapping>['at'];
function validField(key: string, value: unknown, target: Target) {
  switch (key) {
    case 'visibility':
      return value === target.audience;
    case 'locale':
      return value === target.locale;
    case 'title':
      return line(value, 255);
    case 'description':
      return line(value);
    case 'draft':
      return typeof value === 'boolean';
    default:
      return headerKeys.includes(key);
  }
}
function checkFields(
  meta: unknown,
  target: Target,
  at: Location,
): asserts meta is Record<string, unknown> & { title?: string; description?: string; draft?: boolean } {
  function invalid(key?: string): never {
    throw new Invalid(
      'frontmatter/invalid',
      'Check the frontmatter keys, title, description, draft, visibility and locale.',
      key ? at(key) : { line: 2, column: 1 },
    );
  }
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) invalid();
  for (const [key, value] of Object.entries(meta as Record<string, unknown>)) {
    if (!validField(key, value, target)) invalid(key);
  }
}

function readTags(tags: unknown, at: ReturnType<typeof mapping>['at']): string[] {
  if (tags === undefined) return [];
  if (
    !Array.isArray(tags) ||
    tags.some((tag: unknown) => !line(tag) || tag !== tag.trim()) ||
    tags.length !== new Set(tags).size
  ) {
    throw new Invalid(
      'frontmatter/invalid',
      'Use unique, non-empty tags without surrounding spaces.',
      at('tags'),
    );
  }
  return tags as string[];
}

function readSidebar(
  sidebar: unknown,
  menu: Service | undefined,
  at: ReturnType<typeof mapping>['at'],
): Omit<Document['sidebar'], 'label'> & { label?: string } {
  if (
    !fields(sidebar, ['label', 'order', 'group']) ||
    !line(sidebar.group) ||
    (sidebar.order !== undefined && !order(sidebar.order)) ||
    (sidebar.label !== undefined && !line(sidebar.label))
  ) {
    throw new Invalid(
      'frontmatter/invalid',
      'Set sidebar.group and check the optional label and integer order.',
      at('sidebar'),
    );
  }
  if (menu && !menu.groups.some((group) => group.id === sidebar.group))
    throw new Invalid(
      'service/unknown-group',
      'Use a group ID declared in _service.yaml.',
      at('sidebar', 'group'),
    );
  return { group: sidebar.group, label: sidebar.label, order: sidebar.order ?? 100 };
}

export function readHeader(text: string, target: Target, menu?: Service) {
  const header = /^---\r?\n([\s\S]*?)^---(?:\r?\n|$)/m.exec(text);
  if (!header || header.index !== 0)
    throw new Invalid('frontmatter/invalid', 'Start the file with YAML between two --- lines.');
  const { value: meta, at } = mapping(header[1], 'frontmatter/invalid', 1);
  checkFields(meta, target, at);
  const tags = readTags(meta.tags, at);
  const sidebar = readSidebar(meta.sidebar, menu, at);
  const body = text.slice(header[0].length);
  return {
    body,
    offset: header[0].split('\n').length - 1,
    title: meta.title,
    description: meta.description,
    draft: meta.draft ?? false,
    sidebar,
    tags,
  };
}

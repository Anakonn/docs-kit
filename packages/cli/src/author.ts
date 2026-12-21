import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { stringify } from 'yaml';
import type { Snapshot, Target } from '@anakonn/docs-core';
import { documentPattern, rootOf } from '@anakonn/docs-core/compiler';
import { usage, type Arguments, type Options } from './args.js';
import { checkConfig, context, reload } from './config.js';
import { freePath, createFiles } from './files.js';
import { configFile, fail, interrupted, type Report, type Context } from './model.js';
import { inputFor, verified } from './source.js';

function template(locale: string, name: string) {
  const lang = locale.startsWith('ko') ? 'ko' : 'en';
  return readFileSync(new URL('../templates/' + lang + '/' + name, import.meta.url), 'utf8');
}
function page(frontmatter: object, body: string) {
  return '---\n' + stringify(frontmatter, { lineWidth: 0 }) + '---\n\n' + body;
}

function initial(target: Target, name: string) {
  const ko = target.locale.startsWith('ko');
  const service = {
    name,
    alias: name,
    description: ko ? name + ' 안내서' : name + ' documentation',
    icon: 'book',
    groups: [{ id: 'guides', label: ko ? '가이드' : 'Guides', order: 10 }],
  };
  const index = page(
    {
      title: name,
      description: service.description,
      sidebar: { group: 'guides', label: name, order: 10 },
      tags: [],
      draft: false,
    },
    template(target.locale, 'index.md'),
  );
  const root = rootOf(target);
  return new Map([
    [root + '/_service.yaml', stringify(service, { lineWidth: 0 })],
    [root + '/index.md', index],
  ]);
}

export function init(root: string, o: Options, report: Report) {
  const { service, name, locale } = o;
  if (!service || !name || !locale) usage();
  const audience = o.audience === 'public' ? 'public' : 'internal';
  const config = checkConfig({
    schemaVersion: 1,
    service,
    [audience]: audience === 'public' ? { locales: [locale], defaultLocale: locale } : { locale },
  });
  const target = { audience, locale } as Target;
  const ctx = context(root, config, target);
  report.targets = [target];
  const plan = initial(target, name);
  const settings = JSON.stringify(config, null, 2) + '\n';
  report.files = [configFile, ...plan.keys()];
  for (const path of report.files) freePath(root, path);
  const files = new Map([...plan].map(([p, text]) => [p, Buffer.from(text)]));
  verified({ service, target, files, policy: ctx.policy });
  if (o.write) createFiles(root, new Map([[configFile, settings], ...plan]));
  report.write = o.write ? 'written' : 'planned';
}

async function prompts(args: Arguments, source: Snapshot) {
  const { options: o, lang, json } = args;
  const ko = lang === 'ko';
  if (!shouldAsk(o, json)) return;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const controller = new AbortController();
  rl.once('SIGINT', () => controller.abort());
  async function ask(label: string) {
    try {
      return (await rl.question(label + ' ', { signal: controller.signal })).trim();
    } catch {
      interrupted();
    }
  }
  try {
    if (!o.format && !o.path?.match(/\.mdx?$/))
      o.format = (await ask(ko ? '형식 (md/mdx) [md]' : 'Format (md/mdx) [md]')) || 'md';
    if (!o.group) {
      const groups = source.metadata.groups.map((g) => g.id);
      o.group =
        (await ask((ko ? '그룹' : 'Group') + ' (' + groups.join(', ') + ') [' + groups[0] + ']')) ||
        groups[0];
    }
    if (!o.title) o.title = await ask(ko ? '제목' : 'Title');
    if (!o.path) o.path = await ask(ko ? '문서 경로' : 'Source path');
  } finally {
    rl.close();
  }
}

function destination(ctx: Context, options: Options) {
  const { path, format } = options;
  if (!path || !options.title || !options.group) usage();
  const ext = path.match(/\.(mdx?)$/)?.[1];
  if (format && (!['md', 'mdx'].includes(format) || (ext && ext !== format))) usage();
  const full = ext ? path : path + '.' + (format ?? 'md');
  if (!documentPattern.test(full) || full.startsWith('assets/'))
    fail('path/invalid', 'Enter a lowercase document path inside the source directory.', undefined, 1);
  return ctx.source + '/' + full;
}

function nextOrder(snapshot: Snapshot, group: string) {
  const entries = [...snapshot.documents.map((d) => d.sidebar), ...snapshot.metadata.links];
  const orders = entries.filter((item) => item.group === group).map((item) => item.order);
  const order = (orders.length ? Math.max(...orders) : 0) + 10;
  if (order > 2147483647)
    fail(
      'frontmatter/invalid',
      'Set --order explicitly. The next order exceeds the limit.',
      undefined,
      1,
    );
  return order;
}

export async function newDocument(ctx: Context, args: Arguments, report: Report) {
  const o = args.options;
  await prompts(args, verified(inputFor(ctx)));
  const current = reload(ctx);
  const input = inputFor(current);
  const snapshot = verified(input);
  const path = destination(current, o);
  const group = o.group!;
  const order = o.order === undefined ? nextOrder(snapshot, group) : Number(o.order);
  const label = o.label ?? o.title;
  const body = template(ctx.target.locale, path.endsWith('.mdx') ? 'draft.mdx' : 'draft.md');
  const text = page(
    {
      title: o.title,
      description: o.description ?? o.title,
      sidebar: { group, label, order },
      tags: [],
      draft: true,
    },
    body,
  );
  report.files = [path];
  freePath(current.root, path);
  verified({ ...input, files: new Map(input.files).set(path, Buffer.from(text)) });
  if (!o['dry-run']) createFiles(ctx.root, new Map([[path, text]]));
  report.write = o['dry-run'] ? 'planned' : 'written';
}

function shouldAsk(o: Options, json: boolean) {
  if (json || process.env.CI || !process.stdin.isTTY || !process.stdout.isTTY) return false;
  if (o.path && o.group && o.title && (o.format || /\.mdx?$/.test(o.path))) return false;
  return true;
}

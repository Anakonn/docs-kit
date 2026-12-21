import { Ajv2020 } from 'ajv/dist/2020.js';
import { visit } from 'jsonc-parser';
import schema from '@anakonn/docs-core/config.schema.json' with { type: 'json' };
import { menuUrl, rootOf } from '@anakonn/docs-core/compiler';
import type { Target } from '@anakonn/docs-core';
import { configFile, fail, type Context } from './model.js';
import type { Options } from './args.js';
import { inspect, read } from './files.js';

type Config = {
  schemaVersion: 1;
  service: string;
  internal?: { locale: string; allowedLinks?: string[]; repositoryFiles?: string[] };
  public?: { locales: string[]; defaultLocale: string; allowedLinks?: string[] };
};
const isConfig = new Ajv2020({ strict: true }).compile<Config>(schema);
function bad(): never {
  fail(
    'config/invalid',
    'Check the v1 JSON schema, unique keys, default locale and HTTPS allowlist.',
    configFile,
  );
}

function decode(bytes: Uint8Array): unknown {
  try {
    const text = new TextDecoder('utf8', { fatal: true, ignoreBOM: true }).decode(bytes);
    const config: unknown = JSON.parse(text);
    const stack: Set<string>[] = [];
    visit(text, {
      onObjectBegin() {
        stack.push(new Set());
      },
      onObjectProperty(key) {
        const keys = stack.at(-1)!;
        if (keys.has(key)) bad();
        keys.add(key);
      },
      onObjectEnd() {
        stack.pop();
      },
    });
    return config;
  } catch {
    bad();
  }
}
export function checkConfig(value: unknown): Config {
  if (!isConfig(value)) bad();
  const { internal, public: pub } = value;
  if (pub && !pub.locales.includes(pub.defaultLocale)) bad();
  for (const section of [internal, pub]) {
    if (section?.allowedLinks?.some((url) => !menuUrl(url))) bad();
  }
  return value;
}
export function loadConfig(root: string) {
  if (!inspect(root, configFile)?.isFile())
    fail('config/invalid', 'Add docs-kit.config.json at the selected root.', configFile);
  return checkConfig(decode(read(root, configFile, 1024 * 1024, 'config/invalid')));
}

export function targets(config: Config, o: Options): Target[] {
  const internal = config.internal;
  const pub = config.public;
  const all: Target[] = [];
  if (internal) all.push({ audience: 'internal', locale: internal.locale });
  for (const locale of pub?.locales ?? []) all.push({ audience: 'public', locale });
  if (o.all) return all;
  const audience = o.audience ?? all[0].audience;
  const locale = o.locale ?? (audience === 'internal' ? internal?.locale : pub?.defaultLocale);
  const target = all.find((t) => t.audience === audience && t.locale === locale);
  if (!target)
    fail('config/target', 'Choose an audience and locale declared in the configuration.', configFile);
  return [target];
}

export function context(root: string, config: Config, target: Target): Context {
  const { audience, locale } = target;
  const source = rootOf(target);
  const policy = {
    allowedLinks: config[audience]?.allowedLinks ?? [],
    repositoryFiles: audience === 'internal' ? (config.internal?.repositoryFiles ?? []) : [],
  };
  const workspace = ['tmp/docs-kit', config.service, audience, locale].join('/');
  return { root, service: config.service, source, workspace, target: { audience, locale }, policy };
}

export function reload(ctx: Context) {
  const config = loadConfig(ctx.root);
  if (config.service !== ctx.service)
    fail('config/target', 'Restart the server after changing the service ID.', configFile);
  const [target] = targets(config, ctx.target);
  return context(ctx.root, config, target);
}

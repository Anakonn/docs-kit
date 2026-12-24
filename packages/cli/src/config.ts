import { authorConfig, parseJSON, type Config } from '@anakonn/docs-core/integration';
import { rootOf } from '@anakonn/docs-core/compiler';
import type { Target } from '@anakonn/docs-core';
import { configFile, fail, type Context } from './model.js';
import type { Options } from './args.js';
import { inspect, read } from './files.js';

function bad(): never {
  fail(
    'config/invalid',
    'Check the v1 JSON schema, unique keys, default locale and HTTPS allowlist.',
    configFile,
  );
}

export function checkConfig(value: unknown) {
  try {
    return authorConfig(value);
  } catch {
    return bad();
  }
}
function decode(bytes: Uint8Array) {
  try {
    return parseJSON(bytes);
  } catch {
    return bad();
  }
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
  const suffix = ['docs-kit', config.service, audience, locale].join('/');
  const workspace = '.generated/' + suffix;
  const runtime = '.runtime/' + suffix;
  return {
    root,
    service: config.service,
    source,
    workspace,
    runtime,
    target: { audience, locale },
    policy,
  };
}

export function reload(ctx: Context) {
  const config = loadConfig(ctx.root);
  if (config.service !== ctx.service)
    fail('config/target', 'Restart the server after changing the service ID.', configFile);
  const [target] = targets(config, ctx.target);
  return context(ctx.root, config, target);
}

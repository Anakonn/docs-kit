import { Ajv2020 } from 'ajv/dist/2020.js';
import { visit } from 'jsonc-parser';
import schema from '../schemas/config-v1.schema.json' with { type: 'json' };
import { menuUrl } from './rules.js';
export type Config = {
  schemaVersion: 1;
  service: string;
  internal?: { locale: string; allowedLinks?: string[]; repositoryFiles?: string[] };
  public?: { locales: string[]; defaultLocale: string; allowedLinks?: string[] };
};
const isConfig = new Ajv2020({ strict: true }).compile<Config>(schema);
function bad(): never {
  throw new Error('Invalid configuration');
}
export function parseJSON(bytes: Uint8Array): unknown {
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
export function authorConfig(value: unknown): Config {
  if (!isConfig(value)) bad();
  const { internal, public: pub } = value;
  if (pub && !pub.locales.includes(pub.defaultLocale)) bad();
  for (const section of [internal, pub]) {
    if (section?.allowedLinks?.some((url) => !menuUrl(url))) bad();
  }
  return value;
}

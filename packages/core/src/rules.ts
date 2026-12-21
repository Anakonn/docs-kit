import type { Diagnostic, Target } from './types.js';

export const idPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
export const localePattern = /^[a-z]{2,3}(?:-[A-Z]{2})?$/;
export const documentPattern = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)*[a-z0-9]+(?:-[a-z0-9]+)*\.mdx?$/;
export const assetPattern =
  /^assets\/(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)*[a-z0-9]+(?:-[a-z0-9]+)*\.(?:png|jpe?g|gif|webp|pdf)$/;
export const MiB = 1024 * 1024;

export function rootOf(target: Target) {
  return target.audience === 'internal' ? 'docs/internal' : 'docs/public/' + target.locale;
}

export function compare(a: string, b: string) {
  return Buffer.compare(Buffer.from(a), Buffer.from(b));
}

export function menuUrl(value: string) {
  if (!/^https:\/\/[^/?#@\s\\]+(?:\/[^?#\s\\]*)?$/.test(value) || !URL.canParse(value)) return false;
  const url = new URL(value);
  return !!url.hostname && !url.username && !url.password && !url.search && !url.hash;
}

export type Point = { line: number; column: number };
export const start = { line: 1, column: 1 };

export function problem(path: string, ruleId: string, message: string, at: Point = start): Diagnostic {
  const issue: Diagnostic = { ruleId, severity: 'error', message };
  if (/^(?!\/)(?![A-Za-z]:)(?!.*(?:^|\/)\.{1,2}(?:\/|$))[^\\\p{Cc}]+$/u.test(path)) {
    issue.location = { path, line: at.line, column: at.column };
  }
  return issue;
}

function position(d: Diagnostic) {
  return d.location ?? { path: '', line: 0, column: 0 };
}
export function sortDiagnostics(a: Diagnostic, b: Diagnostic) {
  const x = position(a),
    y = position(b);
  return (
    compare(x.path, y.path) || x.line - y.line || x.column - y.column || compare(a.ruleId, b.ruleId)
  );
}

export class Invalid extends Error {
  constructor(
    readonly ruleId: string,
    message: string,
    readonly at: Point = start,
  ) {
    super(message);
  }
}

export function line(value: unknown, max = 512): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= max &&
    !/[\p{Cc}\u2028\u2029]/u.test(value)
  );
}

export function order(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && Math.abs(value) <= 2147483647;
}

export function fields(value: unknown, keys: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).every((key) => keys.includes(key))
  );
}

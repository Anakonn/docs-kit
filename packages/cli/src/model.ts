import { readFileSync } from 'node:fs';
import type { Diagnostic, Input, Target, Snapshot } from '@anakonn/docs-core';

export const version = (
  JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }
).version;
export const configFile = 'docs-kit.config.json';
export type Language = 'ko' | 'en';
export type Kind = 'dev' | 'preview';
export type Command = Kind | 'doctor' | 'init' | 'check' | 'new' | 'build' | 'unknown';
type Server = { state: 'stopped' } | { state: 'running'; url: string };
type Count = { documents: number; drafts: number; assets: number };
export type Report = {
  schemaVersion: 1;
  version: string;
  command: Command;
  exitCode: 0 | 1 | 2 | 130;
  targets: (Target & { counts?: Count })[];
  diagnostics: Diagnostic[];
  files: string[];
  write?: 'planned' | 'written';
  server?: Server;
};
export type Context = {
  root: string;
  source: string;
  workspace: string;
  runtime: string;
  target: Target;
  service: string;
  policy: Input['policy'];
};
export type Edition = { snapshot: Snapshot; files: Input['files']; digest: string };
export function diagnostic(ruleId: string, message: string, path?: string): Diagnostic {
  const d: Diagnostic = { ruleId, message, severity: 'error' };
  if (path && /^(?!\/)(?![A-Za-z]:)(?!.*(?:^|\/)\.{1,2}(?:\/|$))[^\\\p{Cc}]+$/u.test(path))
    d.location = { path, line: 1, column: 1 };
  return d;
}

export class Failure extends Error {
  constructor(
    readonly code: 1 | 2 | 130,
    readonly issues: readonly Diagnostic[],
  ) {
    super(issues[0].message);
  }
}

export function fail(rule: string, message: string, path?: string, code: 1 | 2 | 130 = 2): never {
  throw new Failure(code, [diagnostic(rule, message, path)]);
}

export function failure(error: unknown): Failure {
  if (error instanceof Failure) return error;
  return new Failure(2, [
    diagnostic(
      'runtime/unavailable',
      'Unable to complete the operation. Check installation and filesystem permissions.',
    ),
  ]);
}

export function interrupted(): never {
  fail('runtime/interrupted', 'Interrupted.', undefined, 130);
}

export function record(report: Report, error: unknown) {
  const { issues, code } = failure(error);
  if (code > report.exitCode) report.exitCode = code;
  report.diagnostics.push(...issues);
}

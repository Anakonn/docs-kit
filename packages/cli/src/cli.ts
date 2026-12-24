#!/usr/bin/env node
import { commandOf, help, parse, type Arguments } from './args.js';
import { init, newDocument } from './author.js';
import { render } from './build.js';
import { loadConfig, context, targets } from './config.js';
import { projectRoot, checkFolder, inspect } from './files.js';
import { fail, interrupted, record, version, configFile, type Report, type Context } from './model.js';
import { output } from './output.js';
import { server } from './server.js';
import { edition, ready, undeclared } from './source.js';
import { dependencies } from './stage.js';

async function doctor(ctx: Context, notes: string[]) {
  dependencies();
  // Check the actual optional native binaries, not just the JS wrapper packages.
  await import('sharp');
  const search = await import('pagefind');
  try {
    const { index, errors } = await search.createIndex();
    if (!index || errors.length)
      fail('runtime/unavailable', 'Pagefind is not installed for this platform.');
  } finally {
    await search.close();
  }
  ready(ctx);
  checkFolder(ctx.root, ctx.workspace);
  checkFolder(ctx.root, ctx.runtime);
  const paths = [ctx.source + '/_service.yaml', ctx.source + '/index.md', ctx.source + '/index.mdx'];
  if (
    !inspect(ctx.root, paths[0])?.isFile() ||
    !paths.slice(1).some((p) => inspect(ctx.root, p)?.isFile())
  ) {
    fail('source/missing', 'Prepare a service definition and root index.', ctx.source, 1);
  }
  notes.push(
    `docs-kit ${version} · Node ${process.versions.node} · ${process.platform}/${process.arch}`,
    configFile,
    ctx.source + ' → ' + ctx.workspace,
  );
}

function check(root: string, args: Arguments, report: Report) {
  const config = loadConfig(root);
  for (const target of report.targets) {
    try {
      edition(context(root, config, target), false, report);
    } catch (error) {
      record(report, error);
    }
  }
  if (args.options.all) {
    try {
      undeclared(root, report.targets);
    } catch (error) {
      record(report, error);
    }
  }
  const warnings = report.diagnostics.filter((d) => d.severity === 'warning').length;
  if (!report.exitCode && warnings > Number(args.options['max-warnings'] ?? Infinity))
    report.exitCode = 1;
}

async function run(args: Arguments, report: Report, notes: string[], signal: AbortSignal) {
  if (![24, 26].includes(Number(process.versions.node.split('.')[0]))) {
    fail('runtime/unavailable', 'Run docs-kit with Node.js 24 or 26.');
  }
  const root = projectRoot(args.options.root);
  if (args.command === 'init') return init(root, args.options, report);
  const config = loadConfig(root);
  report.targets = targets(config, args.options);
  if (args.command === 'check') return check(root, args, report);
  const ctx = context(root, config, report.targets[0]);
  switch (args.command) {
    case 'doctor':
      return doctor(ctx, notes);
    case 'new':
      return newDocument(ctx, args, report);
    case 'build':
      await render(ctx, edition(ctx, false, report), true, signal);
      report.files = [ctx.workspace + '/dist'];
      return;
    case 'dev':
    case 'preview':
      return server(ctx, args.command, args, report, notes, signal);
  }
}

function requestsHelp(argv: string[]) {
  const tail = argv.slice();
  if (commandOf(tail[0]) !== 'unknown') tail.shift();
  const rest = tail.join(' ');
  return (
    /^(?:--lang(?:=| )(?:en|ko) )?--help(?: --lang(?:=| )(?:en|ko))?$/.test(rest) &&
    tail.filter((s) => s.startsWith('--lang')).length <= 1
  );
}

async function main(argv: string[]) {
  const command = commandOf(argv[0]);
  const json = argv.includes('--json');
  if (!json && argv.length === 1 && argv[0] === '--version') return console.log(version);
  if (!json && requestsHelp(argv))
    return console.log(help(command, argv.includes('ko') || argv.includes('--lang=ko')));
  if (!argv.length) console.error(help());
  const report: Report = {
    command,
    version,
    schemaVersion: 1,
    targets: [],
    exitCode: 0,
    diagnostics: [],
    files: [],
  };
  const notes: string[] = [];
  let args: Arguments | undefined;
  const controller = new AbortController();
  process.once('SIGINT', () => controller.abort());
  try {
    args = parse(argv);
    await run(args, report, notes, controller.signal);
    if (controller.signal.aborted) interrupted();
  } catch (error) {
    delete report.server;
    delete report.write;
    record(report, error);
  }
  output(
    report,
    args?.lang ?? 'en',
    json,
    args?.options.reporter === 'github',
    notes,
    args?.action === 'logs',
  );
  process.exitCode = report.exitCode;
}
await main(process.argv.slice(2));

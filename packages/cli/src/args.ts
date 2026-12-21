import { fail, type Command, type Language } from './model.js';

const commands: Record<Command, string[]> = {
  init: ['service', 'name', 'write'],
  doctor: [],
  new: ['path', 'format', 'group', 'title', 'label', 'description', 'order', 'dry-run'],
  check: ['all', 'max-warnings', 'reporter'],
  build: [],
  dev: ['drafts', 'port'],
  preview: ['port'],
  unknown: [],
};
const globalOptions = ['root', 'json', 'audience', 'locale', 'lang'];
const flags = new Set(['write', 'all', 'drafts', 'dry-run', 'json']);
export type Options = Partial<Record<string, string>>;
export type Arguments = {
  command: Command;
  options: Options;
  action?: string;
  lang: Language;
  json: boolean;
};

export function commandOf(value?: string): Command {
  return value && Object.hasOwn(commands, value) ? (value as Command) : 'unknown';
}
export function usage(): never {
  fail('cli/usage', 'Invalid arguments. Run docs-kit <command> --help.');
}

function take(name: string, value: string | undefined, args: string[]) {
  if (flags.has(name)) {
    if (value !== undefined) usage();
    return 'true';
  }
  const v = value ?? args.shift();
  if (!v || v.startsWith('--')) usage();
  return v;
}

function validateAction(cmd: Command, options: Options, positionals: string[]) {
  if (positionals.length > 1) usage();
  const [action] = positionals;
  if (cmd === 'new') {
    if (action && options.path) usage();
    if (action) options.path = action;
    if (options.format && !['md', 'mdx'].includes(options.format)) usage();
    if (options.order !== undefined && !/^-?\d+$/.test(options.order)) usage();
    return undefined;
  }
  if (
    action &&
    (!['dev', 'preview'].includes(cmd) ||
      !['status', 'logs', 'stop'].includes(action) ||
      options.port ||
      options.drafts)
  )
    usage();
  return action;
}

function validateFlags(o: Options) {
  if (o.all && (o.audience || o.locale)) usage();
  if (o.audience && !['public', 'internal'].includes(o.audience)) usage();
  if (o.lang && o.lang !== 'en' && o.lang !== 'ko') usage();
  if (o.reporter && (o.json || !['text', 'github'].includes(o.reporter))) usage();
  validateLimits(o);
}
function validateLimits(o: Options) {
  if (o.port && (!/^\d+$/.test(o.port) || Number(o.port) < 1024 || Number(o.port) > 65535)) usage();
  const max = o['max-warnings'];
  if (max && (!/^\d+$/.test(max) || !Number.isSafeInteger(Number(max)))) usage();
}

export function parse(argv: string[]): Arguments {
  const command = commandOf(argv[0]);
  if (command === 'unknown') usage();
  const args = argv.slice(1);
  const options: Options = Object.create(null) as Options;
  const positionals: string[] = [];
  const valid = new Set([...globalOptions, ...commands[command]]);
  while (args.length) {
    const arg = args.shift()!;
    if (!arg.startsWith('-')) {
      if (!arg) usage();
      positionals.push(arg);
      continue;
    }
    const match = /^--([a-z-]+)(?:=([\s\S]*))?$/.exec(arg);
    if (!match || !valid.has(match[1]) || Object.hasOwn(options, match[1])) usage();
    options[match[1]] = take(match[1], match[2], args);
  }
  validateFlags(options);
  const action = validateAction(command, options, positionals);
  return { command, options, action, lang: options.lang === 'ko' ? 'ko' : 'en', json: !!options.json };
}

const signatures: Record<Command, string> = {
  init: '--service <id> --name <name> --locale <locale> [--write]',
  new: '[<path> | --path <path>] [--format md|mdx] [--group <id>] [--title <text>]\\n    [--description <text>] [--label <text>] [--order <int>] [--dry-run]',
  doctor: '',
  check: '[--all] [--reporter text|github | --json] [--max-warnings <n>]',
  build: '',
  dev: '[--drafts] [--port <port>] | dev status|logs|stop',
  preview: '[--port <port>] | preview status|logs|stop',
  unknown: '',
};
export function help(command: Command = 'unknown', ko = false) {
  const names =
    command === 'unknown' ? Object.keys(signatures).filter((n) => n !== 'unknown') : [command];
  return [
    ko ? 'Docs Kit · 로컬 문서 작성과 검사' : 'Docs Kit · local authoring and validation',
    ...names.map((n) => '  docs-kit ' + n + ' ' + signatures[n as Command].replace('\\n', '\n')),
    '  --root <dir>  --lang en|ko  --audience internal|public  --locale <locale>  --json',
    ko
      ? 'init은 --write에서만 파일을 만듭니다. dev와 preview는 로컬에서만 실행합니다.'
      : 'init requires --write to create files. dev and preview serve only on 127.0.0.1.',
  ].join('\n');
}

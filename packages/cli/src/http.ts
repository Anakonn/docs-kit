import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname } from 'node:path';
import { pageBase } from '@anakonn/docs-core/compiler';
import { inspect, read } from './files.js';
import { controlPath, type Start, type State } from './state.js';

const client = readFileSync(new URL('../templates/live.js', import.meta.url));
const mime = new Map(
  Object.entries({
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.pdf': 'application/pdf',
    '.json': 'application/json',
    '.woff2': 'font/woff2',
    '.html': 'text/html; charset=utf-8',
    '.wasm': 'application/wasm',
    '.pagefind': 'application/octet-stream',
    '.pf_fragment': 'application/octet-stream',
    '.pf_index': 'application/octet-stream',
    '.pf_meta': 'application/octet-stream',
  }),
);

export type Update = { revision: string; notice: string };
function send(
  res: ServerResponse,
  code: number,
  data: string | Buffer = '',
  type = 'text/plain; charset=utf-8',
) {
  res.writeHead(code, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(data) });
  res.end(data);
}
function route(url: string) {
  const path = url.split('?')[0];
  if (
    !/^\/[a-z0-9_./-]*$/i.test(path) ||
    path.includes('//') ||
    path.split('/').some((p) => p.startsWith('.'))
  )
    return;
  return path;
}

function serve(start: Start, res: ServerResponse, url: string, revision: string) {
  const { ctx, kind } = start;
  const page = route(url);
  if (!page) return send(res, 404);
  if (page === '/' || (!extname(page) && !page.endsWith('/'))) {
    const location = page === '/' ? pageBase(ctx.service, ctx.target) : page + '/';
    res.writeHead(302, { location });
    res.end();
    return;
  }
  const file = page + (page.endsWith('/') ? 'index.html' : '');
  const path = ctx.workspace + (kind === 'dev' ? '/live' : '/dist') + file;
  const type = mime.get(extname(file));
  if (!type || !inspect(ctx.root, path)?.isFile()) return send(res, 404);
  const bytes = read(ctx.root, path, 64 * 1024 * 1024);
  if (!file.endsWith('.html')) return send(res, 200, bytes, type);
  const script = `<script src="/.docs-kit/live.js" data-revision="${revision}" defer></script>`;
  send(
    res,
    200,
    bytes.toString().replace('</body>', () => script + '</body>'),
    type,
  );
}

export function handler(start: Start, state: State, update: Update, stop: () => void) {
  return (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (!update.revision) return send(res, 503);
    if (req.headers.host !== '127.0.0.1:' + start.port) return send(res, 403);
    if (req.url === controlPath && req.headers['x-docs-kit-instance'] === state.id) {
      if (req.method === 'POST') res.once('finish', stop);
      return send(res, 200, state.owner);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405);
    if (req.url === '/.docs-kit/live.js') return send(res, 200, client, 'text/javascript');
    if (req.url === '/.docs-kit/status')
      return send(res, 200, JSON.stringify(update), 'application/json');
    try {
      serve(start, res, req.url ?? '', update.revision);
    } catch {
      send(res, 404);
    }
  };
}

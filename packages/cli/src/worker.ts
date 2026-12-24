import { randomUUID } from 'node:crypto';
import { writeFileSync, unlinkSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { inspect, read } from './files.js';
import { handler } from './http.js';
import { failure, diagnostic, Failure } from './model.js';
import { filePath, log, identify, type Start } from './state.js';
import { locked } from './lock.js';
import { watch } from './watch.js';

async function run(start: Start) {
  const { ctx, port, kind } = start;
  const controller = new AbortController();
  const state = { port, pid: process.pid, owner: identify(ctx, kind), id: randomUUID() };
  const path = filePath(ctx, kind);
  const update = { revision: '', notice: '' };
  let started = false;
  const server = createServer(handler(start, state, update, close));
  function close() {
    if (controller.signal.aborted) return;
    controller.abort();
    server.close();
    server.closeIdleConnections();
    if (
      started &&
      inspect(ctx.root, path)?.isFile() &&
      read(ctx.root, path, 2048).toString() === JSON.stringify(state)
    ) {
      unlinkSync(join(ctx.root, path));
      log(ctx, kind, 'Stopped');
    }
  }
  process.on('SIGINT', close);
  process.on('SIGTERM', close);
  process.once('disconnect', () => {
    if (!started) close();
  });
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', () =>
        reject(new Failure(2, [diagnostic('server/port', 'Port unavailable. Select another --port.')])),
      );
      server.listen(port, '127.0.0.1', resolve);
    });
    await watch(start, update, controller.signal);
    if (controller.signal.aborted) return;
    writeFileSync(join(ctx.root, path), JSON.stringify(state), { flag: 'wx', mode: 0o600 });
    started = true;
    // A missing control record must not leave a detached server occupying its port.
    const guard = setInterval(() => {
      if (!inspect(ctx.root, path)) close();
    }, 500);
    server.once('close', () => clearInterval(guard));
    guard.unref();
    const stopped = new Promise<void>((resolve) => server.once('close', resolve));
    process.send?.({ ready: true });
    await stopped;
  } catch (error) {
    close();
    throw error;
  }
}

process.once('message', (start: Start) => {
  void locked(start.ctx, start.kind + '-listener', () => run(start)).catch((error: unknown) => {
    const { code, issues } = failure(error);
    process.send?.({ code, issues });
    process.exitCode = code;
  });
});

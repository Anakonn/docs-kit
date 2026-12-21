import { render, stale, lastBuild } from './build.js';
import { edition, fingerprint } from './source.js';
import { reload } from './config.js';
import { log, type Start } from './state.js';
import type { Update } from './http.js';
import { diagnostic, failure } from './model.js';
import { describe, localize } from './output.js';

function staleNotice(start: Start) {
  const d = diagnostic(
    'build/stale',
    'This preview is older than your sources. Run docs-kit build again.',
  );
  return localize(d, start.lang).message;
}

async function refresh(start: Start, update: Update, signal: AbortSignal) {
  const { ctx, kind, drafts } = start;
  if (kind === 'preview') {
    const stamp = lastBuild(ctx);
    update.revision = stamp.digest;
    update.notice = stale(ctx, stamp) ? staleNotice(start) : '';
    return;
  }
  const current = reload(ctx);
  const data = edition(current, drafts);
  if (update.revision !== data.digest) await render(current, data, false, signal);
  update.revision = data.digest;
  update.notice = '';
}

export async function watch(start: Start, update: Update, signal: AbortSignal) {
  const { ctx, kind } = start;
  let previous = '';
  async function tick(initial = false) {
    if (signal.aborted) return;
    let marker: string | undefined;
    try {
      marker = fingerprint(ctx, kind === 'preview');
      if (marker === previous) return;
      previous = marker;
      await refresh(start, update, signal);
      log(ctx, kind, update.notice || 'Ready');
    } catch (error) {
      if (initial) throw error;
      // A removed symlink can restore the very same fingerprint as the last good state.
      if (marker === undefined) previous = '';
      if (signal.aborted) return;
      const { issues } = failure(error);
      const notice = issues
        .slice(0, 5)
        .map((issue) => describe(localize(issue, start.lang)))
        .join('\n');
      if (notice !== update.notice) log(ctx, kind, notice);
      update.notice = notice;
    } finally {
      if (!initial && !signal.aborted)
        setTimeout(() => {
          void tick();
        }, 500);
    }
  }
  await tick(true);
  if (!signal.aborted)
    setTimeout(() => {
      void tick();
    }, 500);
}

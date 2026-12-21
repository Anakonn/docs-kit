// No source text, user data or analytics leave the loopback server.
(() => {
  const revision = document.currentScript.dataset.revision;
  const notice = document.createElement('div');
  notice.setAttribute('role', 'alert');
  notice.style.cssText = 'position:fixed;inset:auto 1rem 1rem;z-index:2147483647;padding:1rem;color:white;background:#7f1d1d;border-radius:.5rem;white-space:pre-wrap;max-height:35vh;overflow:auto';
  notice.hidden = true;
  document.body.append(notice);

  async function refresh() {
    try {
      const response = await fetch('/.docs-kit/status', { cache: 'no-store' });
      const state = await response.json();
      if (state.revision !== revision) return location.reload();
      notice.textContent = state.notice;
      notice.hidden = !state.notice;
    } catch {
      // A later restart can refresh a tab that was left open.
    }
    setTimeout(refresh, document.hidden ? 4500 : 850);
  }
  refresh();
})();

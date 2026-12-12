/* eslint-env browser */
(function () {
  let pending = null;
  let rejected = false;
  const startedWithoutAccess = !CookieManager.has('accessJS');
  let reloadNeeded = startedWithoutAccess && document.body.dataset.sessionAuthenticated === 'false';

  async function refreshIfNeeded() {
    if (CookieManager.has('accessJS')) { rejected = false; return true; }
    if (!CookieManager.has('loginJS') || rejected) return false;
    const endpoint = window.OWCore.getApiPaths().session.refresh;
    try {
      const response = await fetch(window.OWCore.apiUrl(endpoint.path), {
        method: endpoint.method, credentials: 'include', cache: 'no-store',
      });
      if (CookieManager.has('accessJS')) return true;
      // A 200 without a usable cookie cannot authenticate the next page.
      if (response.ok) { rejected = true; return false; }
      if (response.status === 401) {
        rejected = true;
        // Without the cross-tab lock, another tab may still be rotating the cookie.
        if (window.navigator && window.navigator.locks) {
          document.dispatchEvent(new Event('ow:session-refresh-rejected'));
        }
      }
      return false;
    } catch (_error) {
      return false;
    }
  }

  function ensure() {
    if (!pending) {
      const locks = window.navigator && window.navigator.locks;
      const operation = locks
        ? locks.request('ow-session-refresh', refreshIfNeeded)
        : refreshIfNeeded();
      pending = Promise.resolve(operation).finally(function () { pending = null; });
    }
    return pending;
  }

  window.OWSession = { ensure };

  async function checkPage() {
    if (await ensure() && reloadNeeded) {
      reloadNeeded = false;
      window.location.reload();
    }
  }
  window.addEventListener('focus', checkPage);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) checkPage();
  });
  checkPage();
})();

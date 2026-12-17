/* eslint-env browser */

/**
 * @typedef {'json'|'text'|'blob'} OWParseType
 *
 * @typedef {Object} OWRequestOptions
 * @property {string} [method]
 * @property {FormData|Object|string|undefined|null} [data]
 * @property {HeadersInit} [headers]
 * @property {RequestCredentials} [credentials]
 * @property {OWParseType} [parseAs]
 */

(function () {
  let configCache = null;

  function readConfigScript() {
    const configNode = document.getElementById('ow-config');
    if (!configNode) return {};

    try {
      return JSON.parse(configNode.textContent || '{}');
    } catch (error) {
      return {};
    }
  }

  function getConfig() {
    if (configCache == null) {
      configCache = readConfigScript();
    }
    return configCache;
  }

  function getApiPaths() {
    const cfg = getConfig();
    return (cfg.api && cfg.api.paths) || {};
  }

  function normalizeCollectionResponse(payload) {
    if (!payload || typeof payload !== 'object') {
      return payload;
    }

    const items = Array.isArray(payload.items)
      ? payload.items
      : Array.isArray(payload.results)
        ? payload.results
        : [];
    const pagination = payload.pagination && typeof payload.pagination === 'object'
      ? payload.pagination
      : {};
    const total = Number.isFinite(Number(pagination.total))
      ? Number(pagination.total)
      : Number.isFinite(Number(payload.database_size))
        ? Number(payload.database_size)
        : items.length;

    return {
      ...payload,
      items,
      results: items,
      pagination: {
        page: Number.isFinite(Number(pagination.page)) ? Number(pagination.page) : 0,
        page_size: Number.isFinite(Number(pagination.page_size)) ? Number(pagination.page_size) : items.length,
        offset: Number.isFinite(Number(pagination.offset)) ? Number(pagination.offset) : 0,
        total,
        has_next: Boolean(pagination.has_next),
        has_previous: Boolean(pagination.has_previous),
      },
      database_size: total,
    };
  }

  function getApiBase() {
    const cfg = getConfig();
    const base = (cfg.api && cfg.api.base) || '';
    return base || document.body.getAttribute('manager-url') || '';
  }

  function getImageFallback() {
    const cfg = getConfig();
    return (cfg.assets && cfg.assets.images && cfg.assets.images.fallback) || '';
  }

  // Only the configured Storage origin receives the browser's session cookie.
  function storageCredentials(url) {
    try {
      const base = getConfig()?.api?.storage?.base;
      if (!base) return 'omit';
      return new URL(url, window.location.origin).origin === new URL(base, window.location.origin).origin ? 'include' : 'omit';
    } catch (_) {
      return 'omit';
    }
  }

  function isAbsoluteUrl(url) {
    return /^https?:\/\//i.test(url);
  }

  function apiUrl(path) {
    if (!path) return getApiBase();
    return isAbsoluteUrl(path) ? path : `${getApiBase()}${path}`;
  }

  function formatPath(path, params) {
    if (!params) return path;
    return path.replace(/\{(\w+)\}/g, (match, key) => {
      return params[key] !== undefined ? params[key] : match;
    });
  }

  /**
   * @param {string} pathOrUrl
   * @param {OWRequestOptions} [options]
   */
  async function request(pathOrUrl, options = {}) {
    const {
      method = 'GET',
      data = undefined,
      headers = {},
      credentials = 'include',
      parseAs = 'json',
    } = options;

    const url = apiUrl(pathOrUrl);
    const init = { method, headers: { ...headers }, credentials };

    if (data instanceof FormData) {
      init.body = data;
    } else if (data !== undefined && data !== null) {
      if (typeof data === 'string') {
        init.body = data;
      } else {
        init.body = JSON.stringify(data);
        if (!init.headers['Content-Type']) {
          init.headers['Content-Type'] = 'application/json';
        }
      }
    }

    const response = await fetch(url, init);

    let payload = null;
    if (parseAs === 'text') {
      payload = await response.text();
    } else if (parseAs === 'blob') {
      payload = await response.blob();
    } else {
      payload = normalizeCollectionResponse(await response.json().catch(() => null));
    }

    return {
      ok: response.ok,
      status: response.status,
      data: payload,
      response,
    };
  }

  async function waitForUpload(transfer, options = {}) {
    const id = transfer && (transfer.id || transfer.job_id);
    if (!id) throw new Error('Не удалось получить номер задачи загрузки');
    const interval = options.intervalMs ?? 3000;
    const deadline = Date.now() + (options.timeoutMs ?? 20 * 60 * 1000);
    const url = apiUrl(`/uploads/${encodeURIComponent(id)}`);
    while (Date.now() < deadline) {
      let response = null;
      const controller = new AbortController();
      const requestTimeout = setTimeout(() => controller.abort(), Math.min(15000, Math.max(0, deadline - Date.now())));
      try {
        response = await fetch(url, { credentials: 'include', cache: 'no-store', signal: controller.signal });
      } catch (_) {
        // A brief network outage must not turn a queued upload into success.
      } finally {
        clearTimeout(requestTimeout);
      }
      if (response && response.ok) {
        const status = await response.json().catch(() => null);
        if (status && status.status === 'completed') return;
        if (status && status.status === 'failed') throw new Error('Обработка файла завершилась ошибкой');
      } else if (response && response.status >= 400 && response.status < 500 && ![408, 429].includes(response.status)) {
        throw new Error('Не удалось проверить результат загрузки');
      }
      await new Promise((resolve) => setTimeout(resolve, interval));
    }
    throw new Error('Обработка занимает слишком долго. Проверьте результат позже.');
  }

  // Reserve hot-queue capacity before sending a file. The same socket keeps
  // the ticket alive and tells us when a failed transfer can be retried.
  async function uploadQueued(transfer, file, options = {}) {
    const id = transfer && (transfer.id || transfer.job_id);
    if (!id || !transfer.transfer_url || !transfer.ws_url || !file || !Number.isSafeInteger(file.size) || file.size <= 0) {
      throw new Error('Не удалось подготовить загрузку файла');
    }
    const prepareUrl = new URL(transfer.transfer_url, window.location.origin);
    if (!prepareUrl.pathname.endsWith('/transfer/upload')) throw new Error('Неизвестный адрес загрузки');
    prepareUrl.pathname = prepareUrl.pathname.slice(0, -'upload'.length) + 'prepare';
    const prepared = await fetch(prepareUrl.toString(), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ size: file.size }), credentials: storageCredentials(prepareUrl.toString()),
    });
    if (!prepared.ok) throw new Error(`Не удалось встать в очередь (${prepared.status})`);
    const admission = await prepared.json();
    const retryInterval = admission && admission.retry_interval_ms;
    if (!Number.isSafeInteger(retryInterval) || retryInterval <= 0) {
      throw new Error('Не указан интервал переподключения к очереди');
    }

    let socket = null;
    let state = null;
    let waiter = null;
    let reconnectTimer = null;
    let refreshRequested = false;
    let sending = false;
    let renewalTimer = null;
    let renewalRetryTimer = null;
    let wakeRenewal = null;
    let renewing = null;
    let renewalError = null;
    let queueError = null;
    let stopped = false;
    const notify = (value) => {
      if (typeof options.onState === 'function') {
        try { options.onState(value); } catch (_) { /* UI callbacks cannot break transfer. */ }
      }
    };
    function settle(error, value) {
      if (!waiter) return;
      const current = waiter;
      waiter = null;
      if (error) current.reject(error); else current.resolve(value);
    }
    function connect() {
      if (stopped) return;
      const current = new WebSocket(String(transfer.ws_url).replace(/^http/, 'ws'));
      socket = current;
      current.onopen = () => {
        if (refreshRequested) { current.send('status'); refreshRequested = false; }
      };
      current.onmessage = (event) => {
        let value;
        try { value = JSON.parse(event.data); } catch (_) { return; }
        if (!(sending && value.event === 'queue' && value.status === 'receiving')) notify(value);
        if (value.event === 'queue') {
          state = value.status;
          if (state === 'ready') settle(null, 'ready');
          if (state === 'stored') { state = 'accepted'; settle(null, 'accepted'); }
          if (state === 'expired') {
            queueError = new Error('Место в очереди истекло. Начните загрузку заново.');
            settle(queueError);
          }
        } else if (value.event === 'complete' || (value.event === 'stage' && value.stage === 'processing')) {
          state = 'accepted';
          settle(null, 'accepted');
        } else if (value.event === 'error') {
          state = 'error';
          queueError = new Error(value.message || 'Не удалось обработать файл');
          settle(queueError);
        }
      };
      current.onerror = () => current.close();
      current.onclose = () => {
        if (stopped || socket !== current || ['accepted', 'stored', 'expired', 'error'].includes(state)) return;
        state = null;
        notify({ event: 'queue', status: 'reconnecting' });
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(connect, retryInterval);
      };
    }
    function waitReady(refresh) {
      if (renewalError) return Promise.reject(renewalError);
      if (queueError) return Promise.reject(queueError);
      if (state === 'accepted' || (!refresh && state === 'ready')) return Promise.resolve(state);
      return new Promise((resolve, reject) => {
        waiter = { resolve, reject };
        if (refresh) {
          if (socket && socket.readyState === WebSocket.OPEN) socket.send('status');
          else refreshRequested = true;
        }
      });
    }

    function scheduleRenewal() {
      if (stopped) return;
      clearTimeout(renewalTimer);
      const expiry = Date.parse(transfer.expires_at);
      if (!Number.isFinite(expiry)) throw new Error('Не указан срок действия загрузки');
      renewalTimer = setTimeout(function () {
        renewCredential().catch(function (error) {
          renewalError = error;
          settle(error);
          if (socket) socket.close();
        });
      }, Math.max(0, (expiry - Date.now()) / 2));
    }
    async function renewCredential() {
      if (renewing) return renewing;
      renewing = (async function () {
        while (!stopped) {
          let renewal;
          try {
            renewal = await fetch(apiUrl(`/uploads/${encodeURIComponent(id)}/credential`), {
              method: 'POST', credentials: 'include', headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
            });
          } catch (_) {
            renewal = null;
          }
          if (stopped) return;
          if (renewal && renewal.ok) {
            const renewed = await renewal.json();
            if (!renewed || !renewed.transfer_url || !renewed.ws_url) throw new Error('Не удалось обновить ссылку загрузки');
            Object.assign(transfer, renewed);
            scheduleRenewal();
            return;
          }
          if (renewal && ![408, 429, 500, 502, 503, 504].includes(renewal.status)) {
            throw new Error(`Не удалось обновить разрешение на загрузку (${renewal.status})`);
          }
          await new Promise(resolve => {
            wakeRenewal = resolve;
            renewalRetryTimer = setTimeout(() => { wakeRenewal = null; resolve(); }, retryInterval);
          });
        }
      })();
      try { return await renewing; } finally { renewing = null; }
    }

    function sendFile() {
      return new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open('POST', transfer.transfer_url, true);
        request.withCredentials = storageCredentials(transfer.transfer_url) === 'include';
        request.setRequestHeader('Content-Type', 'application/octet-stream');
        request.upload.onprogress = (event) => {
          notify({ event: 'progress', stage: 'uploading', bytes: event.loaded, total: event.lengthComputable ? event.total : file.size });
        };
        request.onload = () => resolve({
          ok: request.status >= 200 && request.status < 300,
          status: request.status,
          text: async () => request.responseText,
        });
        request.onerror = () => reject(new Error('Соединение при загрузке прервано'));
        request.onabort = () => reject(new Error('Загрузка прервана'));
        request.send(file);
      });
    }

    try {
      scheduleRenewal();
      connect();
      let next = await waitReady(false);
      while (next !== 'accepted') {
        await renewCredential();
        if (queueError) throw queueError;
        if (state !== 'ready') {
          next = await waitReady(false);
          continue;
        }
        notify({ event: 'stage', stage: 'uploading', bytes: 0, total: file.size });
        let response;
        sending = true;
        try {
          response = await sendFile();
        } catch (_) {
          sending = false;
          next = await waitReady(true);
          continue;
        }
        sending = false;
        if (response.ok) return response;
        if (![408, 429, 500, 502, 503, 504].includes(response.status)) {
          const detail = await response.text().catch(() => '');
          throw new Error(detail || `Ошибка загрузки (${response.status})`);
        }
        next = await waitReady(true);
      }
      // The upload completed while its HTTP response was lost.
      return { ok: true, status: 202 };
    } finally {
      stopped = true;
      clearTimeout(renewalTimer);
      clearTimeout(reconnectTimer);
      clearTimeout(renewalRetryTimer);
      if (wakeRenewal) wakeRenewal();
      if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) socket.close();
    }
  }

  window.OWCore = {
    getConfig,
    getApiPaths,
    getApiBase,
    getImageFallback,
    storageCredentials,
    apiUrl,
    formatPath,
    normalizeCollectionResponse,
    request,
    waitForUpload,
    uploadQueued,
  };
})();

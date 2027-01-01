// Queue protocol shared by archive, image and avatar uploads.
export function createTransferClient(
  config,
  t = (message, value) => message.replace('{0}', value),
) {
  const apiUrl = (path) => config.manager + path;
  const storageCredentials = (url) =>
    new URL(url, location.origin).origin === new URL(config.storage).origin ? 'include' : 'omit';
  async function waitForUpload(transfer, options = {}) {
    const id = transfer && (transfer.id || transfer.job_id);
    if (!id) throw new Error(t('Не удалось получить номер задачи загрузки'));
    const interval = options.intervalMs ?? config.uploadPollIntervalMs;
    const deadline = Date.now() + (options.timeoutMs ?? config.uploadPollTimeoutMs);
    const url = apiUrl(`/uploads/${encodeURIComponent(id)}`);
    while (Date.now() < deadline) {
      let response = null;
      const controller = new AbortController();
      const requestTimeout = setTimeout(
        () => controller.abort(),
        Math.min(config.requestTimeoutMs, Math.max(0, deadline - Date.now())),
      );
      try {
        response = await fetch(url, {
          credentials: 'include',
          cache: 'no-store',
          signal: controller.signal,
        });
      } catch (_) {
        // A brief network outage must not turn a queued upload into success.
      } finally {
        clearTimeout(requestTimeout);
      }
      if (response && response.ok) {
        const status = await response.json().catch(() => null);
        if (status?.progress) options.onProgress?.(status.progress);
        if (status && status.status === 'completed') return;
        if (status?.status === 'expired')
          throw new Error(t('Место в очереди истекло. Начните загрузку заново.'));
        if (status && status.status === 'failed')
          throw new Error(t('Обработка файла завершилась ошибкой'));
      } else if (
        response &&
        response.status >= 400 &&
        response.status < 500 &&
        ![408, 429].includes(response.status)
      ) {
        throw new Error(t('Не удалось проверить результат загрузки'));
      }
      await new Promise((resolve) => setTimeout(resolve, interval));
    }
    throw new Error(t('Обработка занимает слишком долго. Проверьте результат позже.'));
  }

  // Reserve hot-queue capacity before sending a file. The same socket keeps
  // the ticket alive and tells us when a failed transfer can be retried.
  async function uploadQueued(transfer, file, options = {}) {
    const id = transfer && (transfer.id || transfer.job_id);
    if (
      !id ||
      !transfer.transfer_url ||
      !transfer.ws_url ||
      !file ||
      !Number.isSafeInteger(file.size) ||
      file.size <= 0
    ) {
      throw new Error(t('Не удалось подготовить загрузку файла'));
    }
    const prepareUrl = new URL(transfer.transfer_url, window.location.origin);
    if (!prepareUrl.pathname.endsWith('/transfer/upload'))
      throw new Error(t('Неизвестный адрес загрузки'));
    prepareUrl.pathname = prepareUrl.pathname.slice(0, -'upload'.length) + 'prepare';
    const prepared = await fetch(prepareUrl.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ size: file.size }),
      credentials: storageCredentials(prepareUrl.toString()),
    });
    if (!prepared.ok) throw new Error(t('Не удалось встать в очередь ({0})', prepared.status));
    const admission = await prepared.json();
    const retryInterval = admission && admission.retry_interval_ms;
    if (!Number.isSafeInteger(retryInterval) || retryInterval <= 0) {
      throw new Error(t('Не указан интервал переподключения к очереди'));
    }

    let parts;
    const verified = new Map();
    async function resumeOffset(checkpoints) {
      let start = 0;
      if (checkpoints?.length) notify({ event: 'stage', stage: 'verifying' });
      for (const { end, sha256 } of checkpoints ?? []) {
        if (
          !Number.isSafeInteger(end) ||
          end <= start ||
          end >= file.size ||
          end - start > 128 * 1024 * 1024
        )
          throw new Error(t('Некорректная позиция загрузки'));
        if (!globalThis.crypto?.subtle)
          throw new Error(t('Для проверки файла откройте сайт через HTTPS'));
        const key = start + '-' + end;
        let digest = verified.get(key);
        if (!digest) {
          const bytes = await file.slice(start, end).arrayBuffer();
          const hash = await crypto.subtle.digest('SHA-256', bytes);
          digest = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join(
            '',
          );
          verified.set(key, digest);
        }
        if (digest !== sha256)
          throw new Error(t('Содержимое файла отличается. Выберите исходный файл.'));
        start = end;
      }
      return start;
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
        try {
          options.onState(value);
        } catch (_) {
          /* UI callbacks cannot break transfer. */
        }
      }
    };
    function settle(error, value) {
      if (!waiter) return;
      const current = waiter;
      waiter = null;
      if (error) current.reject(error);
      else current.resolve(value);
    }
    function connect() {
      if (stopped) return;
      const current = new WebSocket(String(transfer.ws_url).replace(/^http/, 'ws'));
      socket = current;
      current.onopen = () => {
        if (refreshRequested) {
          current.send('status');
          refreshRequested = false;
        }
      };
      current.onmessage = (event) => {
        let value;
        try {
          value = JSON.parse(event.data);
        } catch (_) {
          return;
        }
        if (!(sending && value.event === 'queue' && value.status === 'receiving')) notify(value);
        if (value.event === 'queue') {
          state = value.status;
          if (state === 'ready') {
            parts = value.parts;
            settle(null, 'ready');
          }
          if (state === 'stored') {
            state = 'accepted';
            settle(null, 'accepted');
          }
          if (state === 'expired') {
            queueError = new Error(t('Место в очереди истекло. Начните загрузку заново.'));
            settle(queueError);
          }
        } else if (
          value.event === 'complete' ||
          (value.event === 'stage' && ['queued', 'processing', 'finalizing'].includes(value.stage))
        ) {
          state = 'accepted';
          settle(null, 'accepted');
        } else if (value.event === 'error') {
          state = 'error';
          queueError = new Error(value.message || t('Не удалось обработать файл'));
          settle(queueError);
        }
      };
      current.onerror = () => current.close();
      current.onclose = () => {
        if (
          stopped ||
          socket !== current ||
          ['accepted', 'stored', 'expired', 'error'].includes(state)
        )
          return;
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
      if (!Number.isFinite(expiry)) throw new Error(t('Не указан срок действия загрузки'));
      renewalTimer = setTimeout(
        function () {
          renewCredential().catch(function (error) {
            renewalError = error;
            settle(error);
            if (socket) socket.close();
          });
        },
        Math.max(0, (expiry - Date.now()) / 2),
      );
    }
    async function renewCredential() {
      if (renewing) return renewing;
      renewing = (async function () {
        while (!stopped) {
          let renewal;
          try {
            renewal = await fetch(apiUrl(`/uploads/${encodeURIComponent(id)}/credential`), {
              method: 'POST',
              credentials: 'include',
              headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
            });
          } catch (_) {
            renewal = null;
          }
          if (stopped) return;
          if (renewal && renewal.ok) {
            const renewed = await renewal.json();
            if (!renewed || !renewed.transfer_url || !renewed.ws_url)
              throw new Error(t('Не удалось обновить ссылку загрузки'));
            Object.assign(transfer, renewed);
            scheduleRenewal();
            return;
          }
          if (renewal && ![408, 429, 500, 502, 503, 504].includes(renewal.status)) {
            throw new Error(t('Не удалось обновить разрешение на загрузку ({0})', renewal.status));
          }
          await new Promise((resolve) => {
            wakeRenewal = resolve;
            renewalRetryTimer = setTimeout(() => {
              wakeRenewal = null;
              resolve();
            }, retryInterval);
          });
        }
      })();
      try {
        return await renewing;
      } finally {
        renewing = null;
      }
    }

    function sendFile(offset) {
      return new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        const target = new URL(transfer.transfer_url, window.location.origin);
        if (parts !== undefined) target.searchParams.set('offset', String(offset));
        request.open('POST', target.toString(), true);
        request.withCredentials = storageCredentials(transfer.transfer_url) === 'include';
        request.setRequestHeader('Content-Type', 'application/octet-stream');
        request.upload.onprogress = (event) => {
          notify({
            event: 'progress',
            stage: 'uploading',
            bytes: offset + event.loaded,
            total: file.size,
          });
        };
        request.onload = () =>
          resolve({
            ok: request.status >= 200 && request.status < 300,
            status: request.status,
            text: async () => request.responseText,
          });
        request.onerror = () => reject(new Error(t('Соединение при загрузке прервано')));
        request.onabort = () => reject(new Error(t('Загрузка прервана')));
        request.send(offset ? file.slice(offset) : file);
      });
    }

    try {
      scheduleRenewal();
      connect();
      let next = await waitReady(false);
      let conflictOffset;
      while (next !== 'accepted') {
        await renewCredential();
        if (queueError) throw queueError;
        if (state !== 'ready') {
          next = await waitReady(false);
          continue;
        }
        const checkpoints = parts;
        const offset = await resumeOffset(checkpoints);
        if (state !== 'ready' || checkpoints !== parts) {
          next = await waitReady(false);
          continue;
        }
        if (conflictOffset !== undefined && offset <= conflictOffset)
          throw new Error(t('Ошибка загрузки ({0})', 409));
        notify({ event: 'stage', stage: 'uploading', bytes: offset, total: file.size });
        let response;
        sending = true;
        try {
          response = await sendFile(offset);
        } catch (_) {
          sending = false;
          next = await waitReady(true);
          continue;
        }
        sending = false;
        if (response.ok) return response;
        // Another tab can commit a part after the ready event. Ask Loader
        // for its current position before re-verifying and sending a suffix.
        if (response.status === 409 && checkpoints !== undefined) {
          conflictOffset = offset;
          next = await waitReady(true);
          continue;
        }
        if (![408, 429, 500, 502, 503, 504].includes(response.status)) {
          const detail = await response.text().catch(() => '');
          throw new Error(detail || t('Ошибка загрузки ({0})', response.status));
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
      if (
        socket &&
        (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)
      )
        socket.close();
    }
  }

  return { waitForUpload, uploadQueued, storageCredentials };
}

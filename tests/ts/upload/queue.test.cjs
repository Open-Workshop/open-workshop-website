const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function makeCore(fetch, WebSocketImpl, XMLHttpRequestImpl) {
  const window = { location: { origin: 'https://site.example' } };
  const document = {
    getElementById: (id) =>
      id === 'ow-config'
        ? { textContent: JSON.stringify({ api: { storage: { base: 'https://storage.example' } } }) }
        : null,
    body: { getAttribute: () => 'https://manager.example' },
  };
  class FetchBackedXHR {
    constructor() {
      this.upload = {};
      this.headers = {};
    }
    open(method, url) {
      this.method = method;
      this.url = url;
    }
    setRequestHeader(name, value) {
      this.headers[name] = value;
    }
    send(body) {
      Promise.resolve(
        fetch(this.url, {
          method: this.method,
          body,
          headers: this.headers,
          credentials: this.withCredentials ? 'include' : 'omit',
        }),
      ).then(
        async (response) => {
          this.status = response.status || (response.ok ? 200 : 0);
          this.responseText = response.text ? await response.text() : '';
          this.onload();
        },
        () => this.onerror(),
      );
    }
  }
  const source = fs
    .readFileSync(path.join(__dirname, '../../../src/lib/api/transfer.js'), 'utf8')
    .replace('export function ', 'function ');
  vm.runInNewContext(
    source +
      `;window.OWCore = createTransferClient({ manager: "https://manager.example", storage: "https://storage.example", uploadPollIntervalMs: 1, uploadPollTimeoutMs: 1000, requestTimeoutMs: 1000 });`,
    {
      window,
      location: window.location,
      document,
      fetch,
      setTimeout,
      clearTimeout,
      crypto: require('node:crypto').webcrypto,
      AbortController,
      Date,
      FormData,
      URL,
      WebSocket: WebSocketImpl,
      XMLHttpRequest: XMLHttpRequestImpl || FetchBackedXHR,
    },
  );
  return window.OWCore;
}

test('queued upload waits for durable completion, including transient errors', async () => {
  const calls = [];
  const replies = [
    { ok: false, status: 503 },
    ...['queued', 'processing', 'finalizing'].map((state) => ({
      ok: true,
      json: async () => ({ status: 'created', progress: { state, bytes: 42, total: 42 } }),
    })),
    { ok: true, json: async () => ({ status: 'completed' }) },
  ];
  const core = makeCore(async (url, options) => {
    calls.push({ url, options });
    return replies.shift();
  });
  const progress = [];
  await core.waitForUpload(
    { id: 'job-123' },
    { intervalMs: 0, timeoutMs: 1000, onProgress: (value) => progress.push(value.state) },
  );
  assert.deepEqual(progress, ['queued', 'processing', 'finalizing']);
  assert.equal(calls.length, 5);
  assert.equal(calls[0].url, 'https://manager.example/uploads/job-123');
  assert.equal(calls[0].options.credentials, 'include');
  assert.equal(calls[0].options.cache, 'no-store');
});

test('file waits for websocket admission and uses a renewed credential', async () => {
  let socket;
  class FakeSocket {
    static OPEN = 1;
    static CONNECTING = 0;
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      socket = this;
    }
    open() {
      this.readyState = 1;
      this.onopen();
    }
    event(value) {
      this.onmessage({ data: JSON.stringify(value) });
    }
    send() {}
    close() {
      this.readyState = 3;
    }
  }
  const calls = [];
  const expires = new Date(Date.now() + 60000).toISOString();
  const transfer = {
    id: 'job-123',
    transfer_url: 'https://storage.example/transfer/upload?token=old',
    ws_url: 'wss://storage.example/transfer/ws/job-123?token=old',
    expires_at: expires,
  };
  const file = { size: 4 };
  const core = makeCore(async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).includes('/prepare'))
      return { ok: true, json: async () => ({ retry_interval_ms: 1 }) };
    if (String(url).includes('/credential'))
      return {
        ok: true,
        json: async () => ({
          transfer_url: 'https://storage.example/transfer/upload?token=new',
          ws_url: transfer.ws_url,
          expires_at: expires,
        }),
      };
    return { ok: true, status: 202 };
  }, FakeSocket);
  const events = [];
  const result = core.uploadQueued(transfer, file, { onState: (event) => events.push(event) });
  await new Promise((resolve) => setTimeout(resolve, 0));
  socket.open();
  socket.event({ event: 'queue', status: 'waiting', position: 2 });
  assert.equal(calls.length, 1);
  socket.event({ event: 'queue', status: 'ready' });
  assert.equal((await result).status, 202);
  assert.equal(calls[1].url, 'https://manager.example/uploads/job-123/credential');
  assert.equal(calls[2].url, 'https://storage.example/transfer/upload?token=new');
  assert.equal(calls[2].options.body, file);
  assert.equal(calls[0].options.credentials, 'include');
  assert.equal(calls[2].options.credentials, 'include');
  assert.equal(core.storageCredentials('https://other.example/transfer/upload'), 'omit');
  assert.equal(events[0].position, 2);
});

test('interrupted upload waits for recovery before retrying', async () => {
  let socket;
  class FakeSocket {
    static OPEN = 1;
    static CONNECTING = 0;
    constructor() {
      this.readyState = 0;
      socket = this;
    }
    open() {
      this.readyState = 1;
      this.onopen();
    }
    event(value) {
      this.onmessage({ data: JSON.stringify(value) });
    }
    send() {
      queueMicrotask(() => this.event({ event: 'queue', status: 'receiving' }));
      setTimeout(() => this.event({ event: 'queue', status: 'ready' }), 0);
    }
    close() {
      this.readyState = 3;
    }
  }
  let sends = 0;
  const expires = new Date(Date.now() + 60000).toISOString();
  const transfer = {
    id: 'job-2',
    transfer_url: 'https://storage.example/transfer/upload?token=old',
    ws_url: 'wss://storage.example/transfer/ws/job-2?token=old',
    expires_at: expires,
  };
  const core = makeCore(async (url) => {
    if (String(url).includes('/prepare'))
      return { ok: true, json: async () => ({ retry_interval_ms: 1 }) };
    if (String(url).includes('/credential'))
      return {
        ok: true,
        json: async () => ({
          transfer_url: 'https://storage.example/transfer/upload?token=new',
          ws_url: transfer.ws_url,
          expires_at: expires,
        }),
      };
    sends += 1;
    return sends === 1 ? { ok: false, status: 503 } : { ok: true, status: 202 };
  }, FakeSocket);
  const result = core.uploadQueued(transfer, { size: 4 });
  await new Promise((resolve) => setTimeout(resolve, 0));
  socket.open();
  socket.event({ event: 'queue', status: 'ready' });
  assert.equal((await result).status, 202);
  assert.equal(sends, 2);
});

test('failed or unidentifiable queued uploads do not report success', async () => {
  const core = makeCore(async () => ({ ok: true, json: async () => ({ status: 'failed' }) }));
  await assert.rejects(core.waitForUpload({ id: 'job-123' }, { intervalMs: 0 }), /ошибкой/);
  await assert.rejects(core.waitForUpload({}), /номер задачи/);
  await assert.rejects(core.waitForUpload({ id: 'job-123' }, { timeoutMs: 0 }), /слишком долго/);
});

test('a dropped queue socket reconnects without uploading before renewed readiness', async () => {
  const sockets = [];
  class FakeSocket {
    static OPEN = 1;
    static CONNECTING = 0;
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      sockets.push(this);
    }
    open() {
      this.readyState = 1;
      this.onopen();
    }
    event(value) {
      this.onmessage({ data: JSON.stringify(value) });
    }
    send() {}
    close() {
      this.readyState = 3;
      if (this.onclose) this.onclose();
    }
  }
  const expires = new Date(Date.now() + 60000).toISOString();
  const transfer = {
    id: 'job-3',
    transfer_url: 'https://storage.example/transfer/upload?token=old',
    ws_url: 'wss://storage.example/transfer/ws/job-3?token=old',
    expires_at: expires,
  };
  let uploads = 0;
  const events = [];
  const core = makeCore(async (url) => {
    if (String(url).includes('/prepare'))
      return { ok: true, json: async () => ({ retry_interval_ms: 1 }) };
    if (String(url).includes('/credential'))
      return {
        ok: true,
        json: async () => ({
          transfer_url: 'https://storage.example/transfer/upload?token=new',
          ws_url: transfer.ws_url,
          expires_at: expires,
        }),
      };
    uploads += 1;
    return { ok: true, status: 202 };
  }, FakeSocket);
  const result = core.uploadQueued(
    transfer,
    { size: 4 },
    { onState: (event) => events.push(event) },
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  sockets[0].open();
  sockets[0].event({ event: 'queue', status: 'waiting', position: 1 });
  sockets[0].close();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(sockets.length, 2);
  assert.equal(uploads, 0);
  assert.ok(events.some((event) => event.status === 'reconnecting'));
  sockets[1].open();
  sockets[1].event({ event: 'queue', status: 'ready' });
  assert.equal((await result).status, 202);
  assert.equal(uploads, 1);
});

test('a terminal queue error received during upload survives a lost HTTP response', async () => {
  let socket;
  let failUpload;
  class FakeSocket {
    static OPEN = 1;
    static CONNECTING = 0;
    constructor() {
      this.readyState = 0;
      socket = this;
    }
    open() {
      this.readyState = 1;
      this.onopen();
    }
    event(value) {
      this.onmessage({ data: JSON.stringify(value) });
    }
    send() {}
    close() {
      this.readyState = 3;
      if (this.onclose) this.onclose();
    }
  }
  const expires = new Date(Date.now() + 60000).toISOString();
  const transfer = {
    id: 'job-4',
    transfer_url: 'https://storage.example/transfer/upload?token=old',
    ws_url: 'wss://storage.example/transfer/ws/job-4?token=old',
    expires_at: expires,
  };
  const core = makeCore(async (url) => {
    if (String(url).includes('/prepare'))
      return { ok: true, json: async () => ({ retry_interval_ms: 1 }) };
    if (String(url).includes('/credential'))
      return {
        ok: true,
        json: async () => ({
          transfer_url: transfer.transfer_url,
          ws_url: transfer.ws_url,
          expires_at: expires,
        }),
      };
    return new Promise((resolve, reject) => {
      failUpload = reject;
    });
  }, FakeSocket);
  const result = core.uploadQueued(transfer, { size: 4 });
  await new Promise((resolve) => setTimeout(resolve, 0));
  socket.open();
  socket.event({ event: 'queue', status: 'ready' });
  await new Promise((resolve) => setTimeout(resolve, 0));
  socket.event({ event: 'error', message: 'ошибка очереди' });
  socket.close();
  failUpload(new Error('connection lost'));
  await assert.rejects(result, /ошибка очереди/);
});

test('temporary Manager outage retries credential renewal while preserving the queue entry', async () => {
  let socket;
  let renewals = 0;
  class FakeSocket {
    static OPEN = 1;
    static CONNECTING = 0;
    constructor() {
      this.readyState = 0;
      socket = this;
    }
    open() {
      this.readyState = 1;
      this.onopen();
    }
    event(value) {
      this.onmessage({ data: JSON.stringify(value) });
    }
    send() {}
    close() {
      this.readyState = 3;
    }
  }
  const expires = new Date(Date.now() + 60000).toISOString();
  const transfer = {
    id: 'job-5',
    transfer_url: 'https://storage.example/transfer/upload?token=old',
    ws_url: 'wss://storage.example/transfer/ws/job-5?token=old',
    expires_at: expires,
  };
  let uploads = 0;
  const core = makeCore(async (url) => {
    if (String(url).includes('/prepare'))
      return { ok: true, json: async () => ({ retry_interval_ms: 1 }) };
    if (String(url).includes('/credential')) {
      renewals += 1;
      if (renewals === 1) return { ok: false, status: 503 };
      return {
        ok: true,
        json: async () => ({
          transfer_url: transfer.transfer_url,
          ws_url: transfer.ws_url,
          expires_at: expires,
        }),
      };
    }
    uploads += 1;
    return { ok: true, status: 202 };
  }, FakeSocket);
  const result = core.uploadQueued(transfer, { size: 4 });
  await new Promise((resolve) => setTimeout(resolve, 0));
  socket.open();
  socket.event({ event: 'queue', status: 'ready' });
  assert.equal((await result).status, 202);
  assert.equal(renewals, 2);
  assert.equal(uploads, 1);
});

test('a disconnect during credential renewal requires a fresh ready event', async () => {
  const sockets = [];
  let finishRenewal;
  let uploads = 0;
  class FakeSocket {
    static OPEN = 1;
    static CONNECTING = 0;
    constructor() {
      this.readyState = 0;
      sockets.push(this);
    }
    open() {
      this.readyState = 1;
      this.onopen();
    }
    event(value) {
      this.onmessage({ data: JSON.stringify(value) });
    }
    send() {}
    close() {
      this.readyState = 3;
      if (this.onclose) this.onclose();
    }
  }
  const expires = new Date(Date.now() + 60000).toISOString();
  const transfer = {
    id: 'job-6',
    transfer_url: 'https://storage.example/transfer/upload?token=old',
    ws_url: 'wss://storage.example/transfer/ws/job-6?token=old',
    expires_at: expires,
  };
  let renewals = 0;
  const core = makeCore(async (url) => {
    if (String(url).includes('/prepare'))
      return { ok: true, json: async () => ({ retry_interval_ms: 1 }) };
    if (String(url).includes('/credential')) {
      renewals += 1;
      if (renewals === 1)
        return new Promise((resolve) => {
          finishRenewal = resolve;
        });
      return {
        ok: true,
        json: async () => ({
          transfer_url: transfer.transfer_url,
          ws_url: transfer.ws_url,
          expires_at: expires,
        }),
      };
    }
    uploads += 1;
    return { ok: true, status: 202 };
  }, FakeSocket);
  const result = core.uploadQueued(transfer, { size: 4 });
  await new Promise((resolve) => setTimeout(resolve, 0));
  sockets[0].open();
  sockets[0].event({ event: 'queue', status: 'ready' });
  await new Promise((resolve) => setTimeout(resolve, 0));
  sockets[0].close();
  finishRenewal({
    ok: true,
    json: async () => ({
      transfer_url: transfer.transfer_url,
      ws_url: transfer.ws_url,
      expires_at: expires,
    }),
  });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(uploads, 0);
  sockets[1].open();
  sockets[1].event({ event: 'queue', status: 'ready' });
  assert.equal((await result).status, 202);
  assert.equal(uploads, 1);
});

test('upload reports real browser transfer progress', async () => {
  let socket;
  class FakeSocket {
    static OPEN = 1;
    static CONNECTING = 0;
    constructor() {
      this.readyState = 0;
      socket = this;
    }
    open() {
      this.readyState = 1;
      this.onopen();
    }
    event(value) {
      this.onmessage({ data: JSON.stringify(value) });
    }
    send() {}
    close() {
      this.readyState = 3;
    }
  }
  let sentBody;
  class ProgressXHR {
    constructor() {
      this.upload = {};
    }
    open(method, url) {
      assert.equal(method, 'POST');
      assert.match(url, /transfer\/upload/);
    }
    setRequestHeader() {}
    send(body) {
      sentBody = body;
      this.upload.onprogress({ loaded: 3, total: 8, lengthComputable: true });
      this.upload.onprogress({ loaded: 8, total: 8, lengthComputable: true });
      this.status = 202;
      this.responseText = '';
      this.onload();
    }
  }
  const expires = new Date(Date.now() + 60000).toISOString();
  const transfer = {
    id: 'job-7',
    transfer_url: 'https://storage.example/transfer/upload?token=old',
    ws_url: 'wss://storage.example/transfer/ws/job-7?token=old',
    expires_at: expires,
  };
  const events = [];
  const file = { size: 8 };
  const core = makeCore(
    async (url) =>
      String(url).includes('/prepare')
        ? { ok: true, json: async () => ({ retry_interval_ms: 1 }) }
        : {
            ok: true,
            json: async () => ({
              transfer_url: transfer.transfer_url,
              ws_url: transfer.ws_url,
              expires_at: expires,
            }),
          },
    FakeSocket,
    ProgressXHR,
  );
  const result = core.uploadQueued(transfer, file, { onState: (event) => events.push(event) });
  await new Promise((resolve) => setTimeout(resolve, 0));
  socket.open();
  socket.event({ event: 'queue', status: 'ready' });
  assert.equal((await result).status, 202);
  assert.equal(sentBody, file);
  assert.deepEqual(
    events.filter((event) => event.event === 'progress').map((event) => [event.bytes, event.total]),
    [
      [3, 8],
      [8, 8],
    ],
  );
});

test('resumed POST sends only verified tail and reports progress for the complete file', async () => {
  const { createHash } = require('node:crypto');
  const hash = (s) => createHash('sha256').update(s).digest('hex');
  const parts = [
    { end: 3, sha256: hash('abc') },
    { end: 6, sha256: hash('def') },
  ];
  class Socket {
    static OPEN = 1;
    constructor() {
      this.readyState = 1;
      queueMicrotask(() =>
        this.onmessage({ data: JSON.stringify({ event: 'queue', status: 'ready', parts }) }),
      );
    }
    send(message) {
      assert.equal(message, 'status');
      this.onmessage({ data: JSON.stringify({ event: 'queue', status: 'ready', parts }) });
    }
    close() {
      this.readyState = 3;
    }
  }
  const transfer = {
    id: 'j',
    transfer_url: 'https://storage.example/transfer/upload?token=old',
    ws_url: 'wss://storage.example/transfer/ws/j',
    expires_at: new Date(Date.now() + 60000).toISOString(),
  };
  const sent = [];
  let conflict = false;
  const core = makeCore(async (url, options) => {
    if (url.includes('/prepare')) return { ok: true, json: async () => ({ retry_interval_ms: 1 }) };
    if (url.includes('/credential')) return { ok: true, json: async () => transfer };
    sent.push([new URL(url).searchParams.get('offset'), await options.body.text()]);
    if (conflict) {
      if (parts.length === 2) parts.push({ end: 8, sha256: hash('gh') });
      return { ok: false, status: 409 };
    }
    return { ok: true, status: 202 };
  }, Socket);
  await assert.rejects(core.uploadQueued(transfer, new Blob(['abcXYZghi'])), /отличается/);
  assert.equal(sent.length, 0);
  const states = [];
  await core.uploadQueued(transfer, new Blob(['abcdefghi']), { onState: (s) => states.push(s) });
  assert.deepEqual(sent, [['6', 'ghi']]);
  assert.ok(states.some((s) => s.bytes === 6 && s.total === 9));

  // A new checkpoint is honored, a repeated conflict at the same offset stops.
  sent.length = 0;
  conflict = true;
  await assert.rejects(core.uploadQueued(transfer, new Blob(['abcdefghi'])), /409/);
  assert.deepEqual(sent, [
    ['6', 'ghi'],
    ['8', 'i'],
  ]);
});

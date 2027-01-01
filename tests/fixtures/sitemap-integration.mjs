import { connect } from '@nats-io/transport-node';
import { jetstream, jetstreamManager } from '@nats-io/jetstream';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
const base = process.env.OW_SITE_ORIGIN;
const nc = await connect({ servers: process.env.OW_NATS_URL });
try {
  const js = jetstream(nc);
  const jsm = await jetstreamManager(nc);
  const stream = process.env.OW_NATS_STREAM,
    durable = process.env.OW_NATS_DURABLE;
  const subject = process.env.OW_NATS_SUBJECT.replace('*', 'test');
  const request = async (path) => {
    const response = await fetch(base + path);
    assert.equal(response.status, 200, path);
    return await response.text();
  };
  async function send(event, id, visibility = 0, condition = 0) {
    const info = await js.publish(
      subject,
      JSON.stringify({
        event,
        id,
        public: visibility,
        condition,
        occurred_at: '2026-12-19T15:00:00Z',
      }),
    );
    for (let i = 0; i < 60; i++) {
      const state = await jsm.consumers.info(stream, durable);
      if (state.ack_floor.stream_seq >= info.seq) return;
      await delay(250);
    }
    throw new Error('NATS event was not acknowledged');
  }
  await send('mod.added', 1);
  await send('mod.added', 49001);
  await send('mod.added', 2, 2);
  await send('mod.added', 3, 0, 1);
  const index = await request('/sitemap.xml');
  assert.match(index, /mods-0\.xml/);
  assert.match(index, /mods-1\.xml/);
  const first = await request('/sitemaps/mods-0.xml');
  assert.match(first, /\/mod\/1<\/loc>/);
  assert.doesNotMatch(first, /\/mod\/[23]<\/loc>/);
  assert.match(await request('/sitemaps/mods-1.xml'), /\/mod\/49001<\/loc>/);
  assert.equal(await request('/sitemaps/mods-0.xml'), first); // cache hit
  await send('mod.deleted', 1);
  assert.doesNotMatch(await request('/sitemaps/mods-0.xml'), /\/mod\/1<\/loc>/);
  await send('mod.changed', 49001, 2);
  assert.doesNotMatch(await request('/sitemap.xml'), /mods-1\.xml/);
  console.log('Sitemap stream, cache, event indexing, visibility and deletion passed');
} finally {
  await nc.close();
}

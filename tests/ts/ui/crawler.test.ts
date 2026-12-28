import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crawlerPolicy } from '../../../src/lib/server/crawler.server.ts';
import { canShowAdult } from '../../../src/lib/age.ts';

const visitor = { get: () => undefined };
const confirmed = { get: (name: string) => (name === 'ow_age_confirmed' ? '1' : undefined) };
function policy(status: string, engine: string) {
  return crawlerPolicy(new Headers({ 'X-Crawler-Status': status, 'X-Crawler-Engine': engine }));
}

test('public indexing and behavioral analytics use different criteria', () => {
  for (const status of ['verified', 'pending']) {
    const crawler = policy(status, 'bing');
    assert.deepEqual(crawler, { indexPublic: true, measure: false });
    assert.equal(canShowAdult(crawler.indexPublic, 0, visitor), true);
    for (const visibility of [1, 2, null, undefined]) {
      assert.equal(canShowAdult(crawler.indexPublic, visibility, visitor), false);
    }
  }
  const impostor = policy('impersonated', 'yandex');
  assert.deepEqual(impostor, { indexPublic: false, measure: false });
  assert.equal(canShowAdult(impostor.indexPublic, 0, visitor), false);
  assert.equal(canShowAdult(impostor.indexPublic, 0, confirmed), true);
  assert.deepEqual(policy('not_claimed', 'none'), { indexPublic: false, measure: true });
});

test('unknown or incomplete headers never trigger indexing', () => {
  assert.equal(crawlerPolicy(new Headers({ 'user-agent': 'Googlebot' })).indexPublic, false);
  assert.equal(crawlerPolicy(new Headers({ 'x-crawler-status': 'verified' })).indexPublic, false);
  for (const [status, engine] of [
    ['verified', 'none'],
    ['pending', ''],
    ['pending', 'one, two'],
    ['other', 'google'],
    ['verified, pending', 'google'],
    ['not_claimed', 'bing'],
  ]) {
    assert.deepEqual(policy(status, engine), { indexPublic: false, measure: false });
  }
});

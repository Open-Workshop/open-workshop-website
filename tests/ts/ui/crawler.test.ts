import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aiPageAllowed,
  crawlerPolicy,
  publishedForCrawling,
} from '../../../src/lib/server/crawler.server.ts';
import { canShowAdult } from '../../../src/lib/age.ts';

const visitor = { get: () => undefined };
const confirmed = { get: (name: string) => (name === 'ow_age_confirmed' ? '1' : undefined) };
function policy(status: string, engine: string) {
  return crawlerPolicy(new Headers({ 'X-Crawler-Status': status, 'X-Crawler-Engine': engine }));
}

test('public indexing and behavioral analytics use different criteria', () => {
  for (const status of ['verified', 'pending']) {
    const crawler = policy(status, 'bing');
    assert.deepEqual(crawler, { social: false, ai: false, indexPublic: true, measure: false });
    assert.equal(canShowAdult(crawler.indexPublic, 0, visitor), true);
    for (const visibility of [1, 2, null, undefined]) {
      assert.equal(canShowAdult(crawler.indexPublic, visibility, visitor), false);
    }
  }
  const impostor = policy('impersonated', 'yandex');
  assert.deepEqual(impostor, { social: false, ai: false, indexPublic: false, measure: false });
  assert.equal(canShowAdult(impostor.indexPublic, 0, visitor), false);
  assert.equal(canShowAdult(impostor.indexPublic, 0, confirmed), true);
  assert.deepEqual(policy('not_claimed', 'none'), {
    social: false,
    ai: false,
    indexPublic: false,
    measure: true,
  });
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
    assert.deepEqual(policy(status, engine), {
      social: false,
      ai: false,
      indexPublic: false,
      measure: false,
    });
  }
});

test('social is an anonymous metadata request even with an invalid engine', () => {
  for (const engine of ['discord', 'none', 'bad engine']) {
    assert.deepEqual(policy('social', engine), {
      social: true,
      ai: false,
      indexPublic: false,
      measure: false,
    });
  }
  assert.equal(crawlerPolicy(new Headers({ 'user-agent': 'Discordbot/2.0' })).social, false);
});

test('AI reads anonymous HTML without search, preview, or tracking privileges', () => {
  for (const engine of ['bytespider', 'gptbot', 'none', 'bad engine']) {
    assert.deepEqual(policy('ai', engine), {
      social: false,
      ai: true,
      indexPublic: false,
      measure: false,
    });
  }
  assert.equal(crawlerPolicy(new Headers({ 'user-agent': 'GPTBot/1.2' })).ai, false);
  for (const path of ['/', '/[kind=entity]/[id=integer]', '/robots.txt', '/sitemap.xml']) {
    assert.equal(aiPageAllowed('GET', path, false), true);
    assert.equal(aiPageAllowed('HEAD', path, false), true);
    assert.equal(aiPageAllowed('POST', path, false), false);
    assert.equal(aiPageAllowed('GET', path, true), false);
  }
  for (const path of [
    null,
    '/api/catalog/translation',
    '/api/catalog',
    '/mod/[id=integer]/download',
    '/user/[id=integer]/settings',
    '/[kind=entity]/[id=integer]/edit',
  ]) {
    assert.equal(aiPageAllowed('GET', path, false), false);
    assert.equal(aiPageAllowed('POST', path, false), false);
  }
});

test('AI can only read published, public, age-unrestricted entries', () => {
  const mod = { condition: 'published', public: 0, adult: false };
  const allowed = (fields: object) =>
    publishedForCrawling('mod', { ...mod, ...fields } as Parameters<
      typeof publishedForCrawling
    >[1]);
  assert.equal(allowed({}), true);
  for (const change of [
    { public: 1 },
    { public: 2 },
    { adult: true },
    { condition: 'draft' },
    { condition: undefined },
  ]) {
    assert.equal(allowed(change), false);
  }
});

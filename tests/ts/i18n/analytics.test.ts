import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  initAnalytics,
  track,
  trackInterfacePage,
  trackLanguageChoice,
} from '../../../src/lib/analytics.ts';
import type { PublicConfig } from '../../../src/lib/config.ts';
import type { Session } from '../../../src/lib/api/types.ts';

test('interface and download events are independent of former experiment cookies', () => {
  const events: unknown[] = [];
  const live = { event: (...args: unknown[]) => events.push(args) };
  let ready!: (api: typeof live) => void;
  const doc = {
    cookie: 'ow_ui=new',
    createElement: () => ({}),
    head: {
      appendChild: (script: HTMLScriptElement) => script.onload?.call(script, new Event('load')),
    },
  };
  Object.assign(globalThis, {
    document: doc,
    window: { rybbit: { onReady: (callback: typeof ready) => (ready = callback) } },
  });
  try {
    trackInterfacePage('en', false);
    initAnalytics(
      {
        analyticsSiteId: 'test',
        analyticsScriptUrl: 'https://example.test/script.js',
      } as PublicConfig,
      { known: false } as Session,
    );
    trackLanguageChoice('en', 'en', 'notice');
    assert.deepEqual(events, []);
    ready(live);
    trackLanguageChoice('en', 'zh', 'footer');
    trackInterfacePage('zh', true);
    doc.cookie = 'ow_ui=manual_old';
    trackInterfacePage('ru', true);
    track('mod_download_click', { id: 1 });
    doc.cookie = '';
    trackInterfacePage('ru', false);
    assert.deepEqual(events, [
      ['ow_language_view', { ui_language: 'en', language_source: 'auto' }],
      [
        'ow_language_choice',
        { previous_language: 'en', ui_language: 'en', picker: 'notice', action: 'confirm' },
      ],
      [
        'ow_language_choice',
        { previous_language: 'en', ui_language: 'zh', picker: 'footer', action: 'switch' },
      ],
      ['ow_language_view', { ui_language: 'zh', language_source: 'saved' }],
      ['ow_language_view', { ui_language: 'ru', language_source: 'saved' }],
      ['mod_download_click', { id: 1 }],
      ['ow_language_view', { ui_language: 'ru', language_source: 'auto' }],
    ]);
  } finally {
    Reflect.deleteProperty(globalThis, 'document');
    Reflect.deleteProperty(globalThis, 'window');
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  initAnalytics,
  trackInterfacePage,
  trackLanguageChoice,
} from '../../../src/lib/analytics.ts';
import type { PublicConfig } from '../../../src/lib/config.ts';
import type { Session } from '../../../src/lib/api/types.ts';

test('interface languages preserve A/B page counts and exclude forced variants', () => {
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
    for (const forced of ['manual_new', 'manual_old', 'old']) {
      doc.cookie = 'ow_ui=' + forced;
      trackInterfacePage('ru', true);
      trackLanguageChoice('ru', 'zh', 'notice');
    }
    doc.cookie = '';
    trackInterfacePage('ru', false);
    assert.deepEqual(events, [
      ['feature_flag_exposure', { key: 'ow_website_ui_202612', value: 'new', reason: 'variant' }],
      ['ow_ui_pageview', { variant: 'new', ui_language: 'en', language_source: 'auto' }],
      [
        'ow_language_choice',
        { previous_language: 'en', ui_language: 'en', picker: 'notice', action: 'confirm' },
      ],
      [
        'ow_language_choice',
        { previous_language: 'en', ui_language: 'zh', picker: 'footer', action: 'switch' },
      ],
      ['ow_ui_pageview', { variant: 'new', ui_language: 'zh', language_source: 'saved' }],
      ['ow_language_view', { ui_language: 'ru', language_source: 'auto' }],
    ]);
  } finally {
    Reflect.deleteProperty(globalThis, 'document');
    Reflect.deleteProperty(globalThis, 'window');
  }
});

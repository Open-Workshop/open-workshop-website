import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectLanguage } from '../../../src/lib/i18n/locale.ts';
import { translations } from '../../../src/lib/i18n/translations.ts';
import { translate } from '../../../src/lib/i18n/messages.ts';
import { groupTags, localizedName, explicitName } from '../../../src/lib/tag-groups.ts';
import { filterChips } from '../../../src/lib/catalog/empty.ts';
import { parseCatalog } from '../../../src/lib/catalog/query.ts';
import { createFormatters } from '../../../src/lib/format.ts';

test('initial language respects browser priorities, regions and saved preferences', () => {
  for (const [header, expected] of [
    ['de-DE, en-GB;q=0.4, zh-Hans-CN;q=0.8', 'zh'],
    ['en-AU, ru;q=0.8', 'en'],
    ['ZH-TW, en', 'zh'],
    ['ru-RU, en;q=0.1', 'ru'],
    ['en;q=0, zh-CN;q=0.3', 'zh'],
    ['zh;q=invalid, en;q=1.0', 'en'],
    ['fr-FR, ja', 'ru'],
    [null, 'ru'],
  ] as const) {
    assert.deepEqual(selectLanguage(undefined, header), { language: expected, confirmed: false });
  }
  assert.deepEqual(selectLanguage('zh', 'en'), { language: 'zh', confirmed: true });
  assert.deepEqual(selectLanguage('invalid', 'en'), { language: 'en', confirmed: false });
});

test('both translations keep every placeholder and contain no untranslated Russian text', () => {
  const tokens = (s: string) => s.match(/\{\d+\}/g)?.sort() ?? [];
  for (const [key, values] of Object.entries(translations)) {
    assert.equal(values.length, 2);
    for (const text of values) {
      assert.ok(text.trim().length, key);
      assert.doesNotMatch(text, /[а-яё]/i, key);
      assert.deepEqual(tokens(text), tokens(key), key);
    }
  }
});

test('only site labels are translated, even if an API value matches a translation key', () => {
  const name = 'Моды';
  const tags = [
    { id: 1, name, group: { id: 2, name: 'Основные' } },
    { id: 2, name: 'Игры' },
  ];
  assert.deepEqual(
    groupTags(tags, translate('en', 'Основные')).map((group) => group.name),
    ['General', 'Основные'],
  );
  const chips = filterChips(
    parseCatalog(new URLSearchParams('kind=mod&name=Моды&tags=1&excluded_tags=2')),
    tags,
    [],
    [],
    (key) => translate('en', key),
  );
  assert.deepEqual(
    chips.map((chip) => chip.label),
    ['Моды', 'Моды', 'Without tag Игры'],
  );
  assert.equal(translate('zh', 'Моды {0}', 'Моды $& {0}'), 'Моды $& {0} 模组');
});

test('tag and group names switch independently, retaining every ID and the original fallback', () => {
  const group = {
    id: 8,
    language: 'en',
    name: 'Версия',
    original_name: 'Version',
    translations: { ru: 'Версия', zh: '版本' },
  } as const;
  const tags = [
    {
      id: 42,
      name: 'Мод',
      original_name: 'Mod',
      group,
      language: 'en',
      translations: { ru: 'Мод' },
    },
    { id: 43, name: 'Мод', group, language: 'zh' },
    { id: 44, name: '1.6', group, language: 'all' },
  ] as const;
  assert.equal(localizedName(group, 'en'), 'Version');
  assert.equal(explicitName(tags[0], 'zh'), undefined);
  assert.equal(explicitName(tags[2], 'zh'), '1.6');
  assert.deepEqual(
    groupTags(tags, 'Основные', 'ru')[0].tags.map((item) => [item.id, item.name]),
    [
      [42, 'Мод'],
      [43, 'Мод'],
      [44, '1.6'],
    ],
  );
  const [chinese] = groupTags(tags, '常规', 'zh');
  assert.equal(chinese.name, '版本');
  assert.equal(chinese.tags[0].name, 'Mod');
  assert.equal(tags[0].name, 'Мод');
});

test('formatting stays local to the selected language', () => {
  const en = createFormatters('en');
  const zh = createFormatters('zh');
  const ru = createFormatters('ru');
  assert.equal(en.formatSize(1536), '1.5 KiB');
  assert.equal(zh.formatSize(1536), '1.5 KiB');
  assert.equal(ru.formatSize(1536), '1,5 КиБ');
  assert.equal(en.plural(1, 'mod', 'mods', 'mods'), 'mod');
  assert.equal(ru.plural(3, 'мод', 'мода', 'модов'), 'мода');
  assert.match(zh.dateLabel('2025-01-02T00:00:00Z', Date.UTC(2025, 0, 3)), /昨天/);
});

test('initial timestamps match to the second, regardless of offset or fractional precision', () => {
  const { entityDates } = createFormatters('ru');
  const created = '2026-02-17T18:04:38';
  for (const updated of [
    created,
    '2026-02-17T18:04:38.999999Z',
    '2026-02-17T21:04:38+03:00',
    null,
  ]) {
    const dates = entityDates(created, updated);
    assert.match(dates.created!.text, /17 февраля 2026/);
    assert.equal(dates.updated, null);
  }
});

test('only real same-day updates need time to distinguish the two labels', () => {
  for (const lang of ['ru', 'en', 'zh'] as const) {
    const { entityDates } = createFormatters(lang);
    const created = '2026-02-17T00:00:10.999';
    const sameDay = entityDates(created, '2026-02-17T00:00:11Z');
    assert.match(sameDay.created!.text, /:00:10/);
    assert.match(sameDay.updated!.text, /:00:11/);
    const nextDay = entityDates(created, '2026-02-18T00:00:00Z');
    assert.doesNotMatch(nextDay.created!.text, /:/);
    assert.doesNotMatch(nextDay.updated!.text, /:/);
    assert.equal(entityDates(null, created).updated?.text, nextDay.created?.text);
  }
});

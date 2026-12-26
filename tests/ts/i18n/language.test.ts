import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectLanguage } from '../../../src/lib/i18n/locale.ts';
import { translations } from '../../../src/lib/i18n/translations.ts';
import { translate } from '../../../src/lib/i18n/messages.ts';
import { groupTags } from '../../../src/lib/tag-groups.ts';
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

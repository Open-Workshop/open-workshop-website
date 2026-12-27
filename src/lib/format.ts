import type { Language } from './i18n/locale.ts';

function managerTimestamp(raw?: string | null) {
  if (!raw) return null;
  // Manager timestamps without an explicit offset are UTC, including in the browser.
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
  const date = new Date(raw.includes('T') && !hasZone ? raw + 'Z' : raw);
  if (!Number.isFinite(date.getTime())) return null;
  date.setUTCMilliseconds(0);
  return date;
}

export function createFormatters(language: Language) {
  const locale = { ru: 'ru-RU', en: 'en-US', zh: 'zh-CN' }[language];
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' });
  const dateTimeFormat = new Intl.DateTimeFormat(locale, {
    dateStyle: 'long',
    timeStyle: 'medium',
    timeZone: 'UTC',
  });
  const numberFormatter = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  function formatNumber(value: number | null | undefined): string {
    return value == null ? '—' : numberFormatter.format(value);
  }
  function formatSize(value: number | null | undefined): string {
    if (value == null) return '—';
    const units =
      language === 'ru' ? ['Б', 'КиБ', 'МиБ', 'ГиБ', 'ТиБ'] : ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
      value /= 1024;
      unit++;
    }
    return `${numberFormatter.format(value)} ${units[unit]}`;
  }
  function dateLabel(raw?: string | null, now = Date.now()): string {
    if (!raw) return '—';
    const date = new Date(raw);
    if (!Number.isFinite(date.getTime())) return '—';
    const days = Math.trunc((date.getTime() - now) / 86400000);

    const age =
      Math.abs(days) >= 365
        ? relative.format(Math.round(days / 365), 'year')
        : Math.abs(days) >= 30
          ? relative.format(Math.round(days / 30), 'month')
          : relative.format(days, 'day');
    return `${dateFormat.format(date)} · ${age}`;
  }

  function entityDates(createdAt?: string | null, updatedAt?: string | null) {
    const created = managerTimestamp(createdAt);
    const updated = managerTimestamp(updatedAt);
    // The initial upload also populates the update timestamp.
    const changed = updated?.getTime() === created?.getTime() ? null : updated;
    const sameDay =
      created &&
      changed &&
      created.toISOString().slice(0, 10) === changed.toISOString().slice(0, 10);
    const format = sameDay ? dateTimeFormat : dateFormat;
    const label = (date: Date | null) =>
      date && { text: format.format(date), title: dateLabel(date.toISOString()) };
    return { created: label(created), updated: label(changed) };
  }

  const pluralRules = new Intl.PluralRules(locale);
  function plural(value: number, one: string, few: string, many: string) {
    const rule = pluralRules.select(value);
    return rule === 'one' ? one : rule === 'few' ? few : many;
  }
  return { formatSize, formatNumber, dateLabel, entityDates, plural };
}

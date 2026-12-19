const numberFormatter = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
export function formatNumber(value: number | null | undefined): string {
  return value == null ? '—' : numberFormatter.format(value);
}
export function formatSize(value: number | null | undefined): string {
  if (value == null) return '—';
  const units = ['Б', 'КиБ', 'МиБ', 'ГиБ', 'ТиБ'];
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${numberFormatter.format(value)} ${units[unit]}`;
}
export function dateLabel(raw?: string | null, now = Date.now()): string {
  if (!raw) return '—';
  const date = new Date(raw);
  if (!Number.isFinite(date.getTime())) return '—';
  const days = Math.trunc((date.getTime() - now) / 86400000);
  const relative = new Intl.RelativeTimeFormat('ru', { numeric: 'auto' });
  const age =
    Math.abs(days) >= 365
      ? relative.format(Math.round(days / 365), 'year')
      : Math.abs(days) >= 30
        ? relative.format(Math.round(days / 30), 'month')
        : relative.format(days, 'day');
  return `${new Intl.DateTimeFormat('ru', { dateStyle: 'long', timeZone: 'UTC' }).format(date)} · ${age}`;
}

const pluralRules = new Intl.PluralRules('ru');
export function plural(value: number, one: string, few: string, many: string) {
  const rule = pluralRules.select(value);
  return rule === 'one' ? one : rule === 'few' ? few : many;
}

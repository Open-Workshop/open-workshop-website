import type { Translator } from '#lib/i18n/messages.ts';
import type { M } from './types.ts';

export function workStage(work: M['UploadWork'], t: Translator): string {
  switch (work.phase) {
    case 'waiting':
      return t('В очереди на обработку');
    case 'restoring':
      return t('Чтение файла');
    case 'checking':
      return t('Проверка целостности');
    case 'checking_jar':
      return t('Проверка содержимого JAR');
    case 'unpacking':
      return t('Распаковка архива');
    case 'preparing':
      return t('Подготовка к записи');
    case 'storing':
      return t('Запись и проверка данных');
    case 'retrying':
      return t('Ожидание повторной обработки');
    case 'publishing':
      return t('Завершение загрузки');
  }
}

export function workMeter(work: M['UploadWork'], sourceTotal?: number | null) {
  const writing = work.phase === 'storing';
  if (!writing && work.phase !== 'restoring' && work.phase !== 'checking') return;
  const bytes = writing ? work.verified_bytes : work.processed_bytes;
  const total = writing ? work.write_bytes : sourceTotal;
  if (!total || bytes == null || bytes < 0 || bytes > total) return;
  return { bytes, total, percent: Math.floor((100 * bytes) / total) };
}

export function uploadStage(state: M['UploadProgress']['state'] | undefined, t: Translator) {
  switch (state) {
    case 'receiving':
      return t('Идёт загрузка файла');
    case 'queued':
      return t('В очереди на обработку');
    case 'finalizing':
      return t('Завершение загрузки');
    case 'unavailable':
      return t('Не удалось получить статус загрузки');
    case 'processing':
      return t('Обработка файла');
    case 'paused':
      return t('Загрузка приостановлена');
    case 'expired':
      return t('Срок дозагрузки истёк');
    case 'interrupted':
      return t('Загрузка прервана');
    case 'failed':
      return t('Обработка файла завершилась ошибкой');
    default:
      return t('Проверяем статус загрузки');
  }
}

export type UploadState = {
  stage: string;
  server?: M['UploadProgress'];
  name: string;
  current?: number;
  count?: number;
  transfer?: {
    bytes: number;
    total: number;
    rate?: number;
  };
};
export type UploadListener = (state: UploadState) => void;

export function batchProgress<T extends { id?: number }>(files: T[], notify: UploadListener) {
  // Freeze the order for this save. Earlier successes are skipped on retry.
  const pending = files.filter((file) => !file.id);
  return (file: T): UploadListener => {
    const current = pending.indexOf(file) + 1;
    return (state) => notify({ ...state, current, count: pending.length });
  };
}

export const sampleWindow = 5000;

export function transferMeter() {
  const samples: { at: number; bytes: number }[] = [];
  return (bytes: number, total: number, at = performance.now()) => {
    const last = samples.at(-1);
    if (!bytes || (last && bytes < last.bytes)) samples.length = 0;
    while (samples.length && samples[0].at < at - sampleWindow) samples.shift();
    samples.push({ at, bytes });
    const first = samples[0];
    const elapsed = at - first.at;
    const rate = elapsed >= 1000 ? ((bytes - first.bytes) * 1000) / elapsed : undefined;
    return { bytes, total, rate };
  };
}

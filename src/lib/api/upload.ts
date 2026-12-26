import { browserText } from '#lib/i18n/messages.ts';
import type { M } from './types';
import type { PublicConfig } from '#lib/config.ts';
import { managerClient, checked } from './browser';
import { createTransferClient } from './transfer.js';

export async function uploadFile(
  config: PublicConfig,
  body: M['UploadCreate'],
  file: File,
  onState: (value: string, progress: number) => void,
  options: { transfer?: M['UploadRead']; onCreated?: (transfer: M['UploadRead']) => void } = {},
) {
  const client = managerClient(config);
  const transfer = options.transfer ?? checked(await client.POST('/uploads', { body }));
  if (!transfer) throw new Error(browserText('Сервис не выдал задание загрузки'));
  if (!options.transfer) options.onCreated?.(transfer);
  const { uploadQueued, waitForUpload } = createTransferClient(config, browserText);
  await uploadQueued(transfer, file, {
    onState: (event: {
      event: string;
      stage?: string;
      status?: string;
      position?: number;
      bytes?: number;
      total?: number;
    }) => {
      const labels: Record<string, string> = {
        waiting: browserText('Ожидание места в очереди'),
        queued: browserText('В очереди'),
        ready: browserText('Готово к загрузке'),
        receiving: browserText('Приём файла'),
        stored: browserText('Файл принят'),
        reconnecting: browserText('Восстановление соединения'),
        uploading: browserText('Загрузка файла'),
        processing: browserText('Обработка файла'),
      };
      const position = event.position ? browserText(' · позиция ') + event.position : '';
      onState(
        (labels[event.stage ?? event.status ?? ''] ?? browserText('Ожидание обработки')) + position,
        event.total && event.bytes !== undefined
          ? Math.floor((event.bytes / event.total) * 100)
          : 0,
      );
    },
  });
  onState(browserText('Обработка файла'), 100);
  await waitForUpload(transfer);
  onState(browserText('Завершено'), 100);
  return transfer;
}

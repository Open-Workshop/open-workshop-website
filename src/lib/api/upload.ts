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
  if (!transfer) throw new Error('Сервис не выдал задание загрузки');
  if (!options.transfer) options.onCreated?.(transfer);
  const { uploadQueued, waitForUpload } = createTransferClient(config);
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
        waiting: 'Ожидание места в очереди',
        queued: 'В очереди',
        ready: 'Готово к загрузке',
        receiving: 'Приём файла',
        stored: 'Файл принят',
        reconnecting: 'Восстановление соединения',
        uploading: 'Загрузка файла',
        processing: 'Обработка файла',
      };
      const position = event.position ? ' · позиция ' + event.position : '';
      onState(
        (labels[event.stage ?? event.status ?? ''] ?? 'Ожидание обработки') + position,
        event.total && event.bytes !== undefined
          ? Math.floor((event.bytes / event.total) * 100)
          : 0,
      );
    },
  });
  onState('Обработка файла', 100);
  await waitForUpload(transfer);
  onState('Завершено', 100);
  return transfer;
}

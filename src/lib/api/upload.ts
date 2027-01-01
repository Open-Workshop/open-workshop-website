import { browserText } from '#lib/i18n/messages.ts';
import type { M } from './types';
import type { PublicConfig } from '#lib/config.ts';
import { managerClient, checked } from './browser.ts';
import { createTransferClient } from './transfer.js';
import { uploadStage, transferMeter, type UploadListener } from './upload-progress.ts';

type TransferOptions = {
  transfer?: M['UploadRead'];
  onCreated?: (transfer: M['UploadRead']) => void;
};

export async function uploadFile(
  config: PublicConfig,
  body: M['UploadCreate'],
  file: File,
  onState: UploadListener,
  options: TransferOptions = {},
) {
  const transfer = await queueFile(config, body, file, onState, options);
  await confirmFile(config, transfer, file.name, onState);
  return transfer;
}

export async function queueFile(
  config: PublicConfig,
  body: M['UploadCreate'],
  file: File,
  onState: UploadListener,
  options: TransferOptions,
) {
  const client = managerClient(config);
  const name = file.name;
  const measure = transferMeter();
  onState({ name, stage: browserText('Ожидание места в очереди') });
  const transfer = options.transfer ?? checked(await client.POST('/uploads', { body }));
  if (!transfer) throw new Error(browserText('Сервис не выдал задание загрузки'));
  if (!options.transfer) options.onCreated?.(transfer);
  const { uploadQueued } = createTransferClient(config, browserText);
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
        verifying: browserText('Проверка файла'),
        processing: uploadStage('processing', browserText),
        finalizing: uploadStage('finalizing', browserText),
      };
      const position = event.position ? browserText(' · позиция ') + event.position : '';
      const stage =
        event.stage === 'queued'
          ? uploadStage('queued', browserText)
          : (labels[event.stage ?? event.status ?? ''] ?? browserText('Ожидание обработки')) +
            position;
      const transfer =
        event.stage === 'uploading' && event.bytes !== undefined
          ? measure(event.bytes, event.total || file.size)
          : undefined;
      onState({ name, stage, transfer });
    },
  });
  onState({ name, stage: browserText('Файл принят') });
  return transfer;
}

export async function confirmFile(
  config: PublicConfig,
  transfer: M['UploadRead'],
  name: string,
  onState: UploadListener,
) {
  const { waitForUpload } = createTransferClient(config, browserText);
  await waitForUpload(transfer, {
    onProgress: (progress: M['UploadProgress']) =>
      onState({ name, stage: uploadStage(progress.state, browserText), server: progress }),
  });
  onState({ name, stage: browserText('Завершено') });
}

<script lang="ts">
  import Dialog from './Dialog.svelte';
  import type { M } from '#lib/api/types.ts';
  import { useLanguage } from '#lib/i18n/context.ts';
  import FilePicker from '#lib/ui/FilePicker.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import UploadMeter from '#lib/ui/UploadMeter.svelte';
  import UploadWork from '#lib/ui/UploadWork.svelte';
  import type { Row } from './editor.svelte.ts';
  import { localFile } from './files.ts';
  let {
    row,
    upload,
    label,
    statusError,
    progressAt,
    onCancel,
  }: {
    onCancel: () => Promise<void>;
    progressAt: number;
    row: Row;
    upload: M['BuildUploadRead'];
    label: string;
    statusError: boolean;
  } = $props();
  const { t, formatSize } = useLanguage();
  let now = $state(Date.now());
  const deadline = $derived(
    upload.state === 'paused' && upload.resume_seconds != null
      ? progressAt + upload.resume_seconds * 1000
      : null,
  );
  const remaining = $derived(
    deadline == null ? 0 : Math.max(0, Math.ceil((deadline - now) / 1000)),
  );
  const clock = $derived(
    [Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60]
      .map((n) => String(n).padStart(2, '0'))
      .join(':'),
  );
  $effect(() => {
    if (deadline == null) return;
    const tick = () => {
      now = Date.now();
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  });
  const selected = $derived(row.local?.resume?.id === upload.id);
  const paused = $derived(deadline !== null && remaining > 0);
  const expired = $derived(upload.state === 'expired');
  const retry = $derived(expired || upload.state === 'interrupted' || upload.state === 'failed');
  const checking = $derived(deadline !== null && !remaining);
  const title = $derived(checking ? t('Проверяем статус загрузки') : label);
  const showProgress = $derived(
    !!upload.total && upload.bytes > 0 && (paused || upload.state === 'receiving'),
  );
  const accepted = $derived(['queued', 'processing', 'finalizing'].includes(upload.state));
  let confirming = $state(false);
  let canceling = $state(false);
  let failed = $state(false);
  function close() {
    if (!canceling) confirming = false;
  }
  async function cancel() {
    if (canceling) return;
    canceling = true;
    failed = false;
    try {
      await onCancel();
      confirming = false;
    } catch {
      failed = true;
    } finally {
      canceling = false;
    }
  }
  let mismatch = $state(false);
  function choose(file: File | null) {
    if (!file) return;
    mismatch =
      file.name !== upload.filename ||
      (paused && upload.total != null && file.size !== upload.total);
    if (!mismatch) row.local = { ...localFile(file), resume: upload };
  }
</script>

<div class="resume">
  <div class="panel">
    {#if upload.work && !statusError}
      <UploadWork
        work={upload.work}
        total={upload.total}
        name={upload.mode === 'replace' ? t('Замена файла') + ' · ' + upload.filename : undefined}
      />
    {:else}
      <div class="top">
        <strong
          role="status"
          class:problem={upload.state === 'failed' || upload.state === 'unavailable'}
        >
          <Icon
            name={paused ? 'pause' : retry || upload.state === 'unavailable' ? 'info' : 'upload'}
            size={17}
            passive
          />
          {title}
        </strong>
        {#if showProgress && upload.total}
          <span class="amount">
            {formatSize(upload.bytes)} / {formatSize(upload.total)}
            <b>{Math.floor((100 * upload.bytes) / upload.total)}%</b>
          </span>
        {:else if accepted && upload.total}
          <span class="amount">{t('Файл принят')} · {formatSize(upload.total)}</span>
        {/if}
      </div>
      {#if upload.mode === 'replace'}
        <span class="replacement">{t('Замена файла')} · {upload.filename}</span>
      {/if}
      {#if showProgress && upload.total}
        <UploadMeter {label} bytes={upload.bytes} total={upload.total} {paused} />
      {/if}
    {/if}
    {#if paused || retry || selected}
      <div class="actions">
        {#if paused}
          <span class="time" role="timer">
            <Icon name="clock" size={16} passive />{t('До удаления частей')} <b>{clock}</b>
          </span>
        {:else if retry && !selected}
          <span>{t('Загрузка начнётся заново')}</span>
        {/if}
        {#if selected}
          <div class="chosen">
            <Icon name="check" size={17} passive />
            {paused ? t('Загрузка продолжится при сохранении') : t('Загрузится при сохранении')}
            <button
              type="button"
              class="icon-button"
              aria-label={t('Убрать файл')}
              onclick={() => {
                row.local = undefined;
              }}
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        {:else if !row.local && (paused || retry)}
          <FilePicker
            archive
            action
            bind:file={() => null, choose}
            label={t('Выбрать исходный файл')}
          />
        {/if}
        {#if paused || retry}
          <button
            type="button"
            class="icon-button danger"
            title={t('Отменить загрузку')}
            aria-label={t('Отменить загрузку')}
            onclick={() => {
              failed = false;
              confirming = true;
            }}
          >
            <Icon name="trash" size={17} />
          </button>
        {/if}
      </div>
    {/if}
    {#if mismatch && !selected}
      <small role="alert">{t('Имя или размер не совпадает. Выберите исходный файл.')}</small>
    {/if}
  </div>
</div>

{#if confirming}
  <Dialog title={t('Отменить загрузку?')} {close}>
    {#snippet subtitle()}{upload.filename}{/snippet}
    <p>
      {upload.mode === 'replace'
        ? t('Загруженные части будут удалены. Текущий файл и статус публикации сохранятся.')
        : t('Загруженные части и черновик билда вместе с тегами и связями будут удалены.')}
    </p>
    {#if failed}<small role="alert">
        {t('Отменить загрузку не удалось. Проверьте её статус и повторите попытку.')}
      </small>{/if}
    {#snippet actions()}
      <button type="button" disabled={canceling} onclick={close}>{t('Назад')}</button>
      <button type="button" class="danger" disabled={canceling} onclick={cancel}>
        <Icon name="trash" />{t('Отменить загрузку')}
      </button>
    {/snippet}
  </Dialog>
{/if}

<style>
  .resume {
    container-type: inline-size;
    margin-bottom: 16px;
  }
  .panel {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    padding: 14px 16px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 5px;
    color: var(--muted);
    font-size: 14px;
    font-variant-numeric: tabular-nums;
  }
  .top,
  .actions,
  strong,
  .time,
  .amount,
  .chosen {
    display: flex;
    align-items: center;
    gap: 7px;
  }
  .top,
  .actions {
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px 10px;
  }
  .actions > :first-child {
    margin-inline-end: auto;
  }
  .actions .danger {
    color: var(--danger);
    width: 38px;
    height: 38px;
  }
  strong {
    color: var(--text);
    font-size: 16px;
  }
  strong :global(svg),
  .amount b {
    color: var(--link);
  }
  .amount {
    gap: 12px;
    white-space: nowrap;
  }
  .amount b {
    font-size: 16px;
  }
  .replacement {
    margin-top: -7px;
    overflow-wrap: anywhere;
  }
  .time {
    flex-wrap: wrap;
    gap: 3px 6px;
  }
  .time b {
    color: var(--secondary);
    white-space: nowrap;
  }
  .chosen {
    color: var(--link);
    margin-inline-start: auto;
  }
  .chosen :global(svg[data-icon='check']) {
    color: var(--success);
  }
  .icon-button {
    width: 32px;
    height: 32px;
    flex: none;
  }
  .problem,
  .problem :global(svg),
  [role='alert'] {
    color: var(--danger);
  }
  @container (max-width: 448px) {
    .panel {
      padding: 12px;
      gap: 10px;
    }
    .top,
    .actions {
      flex-direction: column;
      align-items: stretch;
    }
    .top {
      gap: 4px;
    }
    .amount {
      justify-content: space-between;
    }
    .actions {
      gap: 12px;
    }
    .time b,
    .icon-button {
      margin-inline-start: auto;
    }
    .chosen {
      margin-inline-start: 0;
    }
  }
</style>

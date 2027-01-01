<script lang="ts">
  import UploadMeter from './UploadMeter.svelte';
  import UploadWork from './UploadWork.svelte';
  import { sampleWindow, type UploadState } from '#lib/api/upload-progress.ts';
  import { useLanguage } from '#lib/i18n/context.ts';
  const { t, formatSize } = useLanguage();
  let { state: upload }: { state: UploadState } = $props();
  let transfer = $derived(upload.transfer);
  let percent = $derived(transfer && Math.floor((100 * transfer.bytes) / transfer.total));
  let stalled = $state(false);
  $effect(() => {
    stalled = false;
    if (!transfer || transfer.bytes === transfer.total) return;
    const timeout = setTimeout(() => (stalled = true), sampleWindow);
    return () => clearTimeout(timeout);
  });

  function estimate(seconds: number) {
    if (seconds < 60) return t('≈ {0} с', seconds);
    if (seconds < 3600) return t('≈ {0} мин {1} с', Math.floor(seconds / 60), seconds % 60);
    return t('≈ {0} ч {1} мин', Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60);
  }
</script>

{#if upload.server?.work}
  {#key upload.current}
    <UploadWork
      work={upload.server.work}
      total={upload.server.total}
      name={upload.name}
      current={upload.current}
      count={upload.count}
    />
  {/key}
{:else}
  <div class="upload-progress">
    <div class="top">
      <div class="title" role="status">
        <b>{upload.stage}</b>
        {#if upload.count && upload.count > 1}
          <strong>{upload.current} / {upload.count}</strong>
        {/if}
        <span title={upload.name}>{upload.name}</span>
      </div>
      {#if transfer}<b>{percent} %</b>{/if}
    </div>
    {#if transfer}
      {@const remaining = transfer.total - transfer.bytes}
      {@const speed = stalled ? 0 : transfer.rate}
      <UploadMeter
        label={upload.stage + ' · ' + upload.name}
        total={transfer.total}
        bytes={transfer.bytes}
      />
      <div class="metrics">
        <span>
          {t('Отправлено {0} из {1}', formatSize(transfer.bytes), formatSize(transfer.total))}
        </span>
        {#if remaining > 0}
          <span>{t('Осталось {0}', formatSize(remaining))}</span>
          {#if speed !== undefined}
            <span class="rate">{t('{0}/с', formatSize(speed))}</span>
            {#if speed > 0}<span>{estimate(Math.ceil(remaining / speed))}</span>{/if}
          {/if}
        {/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .upload-progress {
    min-width: 0;
    font-variant-numeric: tabular-nums;
  }
  .top,
  .title,
  .metrics {
    display: flex;
    align-items: baseline;
    gap: 4px 14px;
  }
  .top {
    justify-content: space-between;
    margin-bottom: 7px;
  }
  .title {
    flex-wrap: wrap;
    min-width: 0;
    gap: 2px 10px;
  }
  b,
  strong {
    white-space: nowrap;
  }
  strong {
    color: var(--link);
  }
  .title span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .metrics,
  .title span {
    font-size: 14px;
    color: var(--muted);
  }
  .metrics {
    margin-top: 7px;
    flex-wrap: wrap;
  }
  .rate {
    margin-left: auto;
    color: var(--text);
  }
  @media (max-width: 740px) {
    .rate {
      margin-left: 0;
    }
  }
</style>

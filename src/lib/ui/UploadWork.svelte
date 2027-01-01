<script lang="ts">
  import { untrack } from 'svelte';
  import type { M } from '#lib/api/types.ts';
  import { workStage, workMeter } from '#lib/api/upload-progress.ts';
  import { useLanguage } from '#lib/i18n/context.ts';
  import UploadMeter from './UploadMeter.svelte';
  import Icon from './Icon.svelte';
  let {
    work,
    total,
    name,
    current,
    count,
  }: {
    work: M['UploadWork'];
    total?: number | null;
    name?: string;
    current?: number;
    count?: number;
  } = $props();
  const { t, formatSize, formatNumber } = useLanguage();
  const label = $derived(workStage(work, t));
  const meter = $derived(workMeter(work, total));
  const retrying = $derived(work.phase === 'retrying');
  const icon = $derived(
    retrying
      ? 'retry'
      : work.phase === 'waiting'
        ? 'clock'
        : work.phase === 'unpacking'
          ? 'archive'
          : work.phase === 'storing'
            ? 'package'
            : work.phase === 'publishing'
              ? 'check'
              : 'upload',
  );
  let elapsed = $state(0);
  $effect(() => {
    const seconds = work.elapsed_seconds;
    const start = performance.now();
    const tick = () => {
      // A slow poll may have been sampled just before the last local tick.
      elapsed = Math.max(elapsed, seconds + Math.round((performance.now() - start) / 1000));
    };
    untrack(tick);
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  });
  const clock = $derived(
    [
      ...(elapsed >= 3600 ? [Math.floor(elapsed / 3600)] : []),
      Math.floor(elapsed / 60) % 60,
      elapsed % 60,
    ]
      .map((n) => String(n).padStart(2, '0'))
      .join(':'),
  );
</script>

<div class="work" class:retrying>
  <div class="summary">
    <strong role="status">
      <Icon name={icon} size={17} passive />{label}
      {#if count && count > 1}<b>{current} / {count}</b>{/if}
    </strong>
    <span
      class="time"
      title={t('Время на сервере')}
      aria-label={t('Время на сервере') + ' ' + clock}
    >
      <Icon name="clock" size={15} passive />{clock}
    </span>
  </div>
  {#if meter}
    <UploadMeter {label} bytes={meter.bytes} total={meter.total} />
  {/if}
  <div class="details">
    {#if name}<span class="filename" title={name}>{name}</span>{/if}
    {#if retrying}<span class="note">{t('Сервер повторит попытку автоматически')}</span>
    {:else if work.attempt > 1}<span>{t('Попытка {0}', work.attempt)}</span>{/if}
    {#if meter}
      <span>{formatSize(meter.bytes)} / {formatSize(meter.total)} <b>{meter.percent}%</b></span>
    {:else if work.processed_bytes != null}
      <span>
        {work.phase === 'checking_jar'
          ? t('Проверено {0}', formatSize(work.processed_bytes))
          : t('Распаковано {0}', formatSize(work.processed_bytes))}
      </span>
    {:else if work.verified_bytes != null}
      <span>{t('Записано и проверено {0}', formatSize(work.verified_bytes))}</span>
    {:else if total && !retrying}
      <span>{t('Файл принят')} · {formatSize(total)}</span>
    {/if}
    {#if work.files != null}
      <span>{t('Файлов')} <b>{formatNumber(work.files)}</b></span>
    {/if}
  </div>
</div>

<style>
  .work {
    display: grid;
    gap: 9px;
    min-width: 0;
    font-variant-numeric: tabular-nums;
    color: var(--text);
  }
  .summary,
  .details,
  strong,
  .time {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .summary {
    justify-content: space-between;
  }
  strong {
    font-size: 16px;
    flex-wrap: wrap;
    gap: 4px 8px;
  }
  strong :global(svg),
  b {
    color: var(--link);
  }
  .retrying strong :global(svg) {
    color: var(--warning, var(--link));
  }
  .time,
  .details {
    font-size: 14px;
    color: var(--muted);
    line-height: 1.35;
  }
  .time {
    flex: none;
    gap: 5px;
  }
  .details {
    flex-wrap: wrap;
    gap: 5px 16px;
  }
  .details span {
    max-width: 100%;
    overflow-wrap: anywhere;
  }
  .filename {
    margin-inline-end: auto;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .details b {
    margin-inline-start: 4px;
  }
</style>

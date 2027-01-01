<script lang="ts">
  import { managerClient } from '#lib/api/browser.ts';
  import type { M } from '#lib/api/types.ts';
  import type { PublicConfig } from '#lib/config.ts';
  import { useLanguage } from '#lib/i18n/context.ts';
  import Icon from '#lib/ui/Icon.svelte';

  let {
    config,
    modId,
    revision = '',
  }: { config: PublicConfig; modId: number; revision?: string } = $props();
  const { t, formatSize, plural } = useLanguage();
  let sizes = $state.raw<M['BuildSizes']>();
  let failed = $state(false);
  const rows = $derived(
    sizes &&
      ([
        { icon: 'archive', label: t('Размер архивов'), size: sizes.size_direct },
        { icon: 'package', label: t('После распаковки'), size: sizes.size_unpacked },
        { icon: 'copy', label: t('Фактически занято'), size: sizes.size_torrent },
      ] as const),
  );
  $effect(() => {
    // When an upload leaves the queue the server may have committed a new file.
    void revision;
    const controller = new AbortController();
    const { signal } = controller;
    sizes = undefined;
    failed = false;
    void managerClient(config)
      .GET('/mods/{mod_id}/sizes', {
        params: { path: { mod_id: modId } },
        signal,
      })
      .then(({ data, response }) => {
        if (signal.aborted || response.status === 401 || response.status === 403) return;
        sizes = data;
        failed = !data;
      })
      .catch(() => {
        if (!signal.aborted) failed = true;
      });
    return () => controller.abort();
  });
</script>

{#if sizes}
  <section class="build-sizes" aria-label={t('Все билды')}>
    <div class="heading" title={t('Включая готовые черновики и снятые с публикации файлы')}>
      <b>{t('Все билды')}</b>
      <span>
        {sizes.builds_count}
        {plural(sizes.builds_count, t('файл'), t('файла'), t('файлов'))}
      </span>
    </div>
    <dl>
      {#each rows ?? [] as row}
        <div>
          <dt><Icon name={row.icon} size={15} />{row.label}</dt>
          <dd>{row.size === null ? '—' : formatSize(row.size)}</dd>
        </div>
      {/each}
    </dl>
  </section>
{:else if failed}
  <p class="muted">{t('Размеры недоступны')}</p>
{/if}

<style>
  .build-sizes {
    margin: 12px 0;
    padding: 11px 13px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--surface);
    font-size: 14px;
    font-variant-numeric: tabular-nums;
  }
  .heading,
  dl > div,
  dt {
    display: flex;
    align-items: center;
    gap: 7px;
  }
  .heading,
  dl > div {
    justify-content: space-between;
  }
  dl {
    display: grid;
    gap: 5px;
    margin: 9px 0 0;
  }
  dt,
  .heading span {
    color: var(--muted);
  }
  dd {
    margin: 0;
    white-space: nowrap;
  }
</style>

<script lang="ts">
  import Icon from '#lib/ui/Icon.svelte';
  import { onMount } from 'svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import type { Version } from '#lib/builds/files.ts';
  import type { PackDraft } from './draft.svelte.ts';
  import type { Entry } from './graph.ts';
  let { draft, item }: { draft: PackDraft; item: Entry } = $props();
  const { t } = useLanguage();
  let versions = $state.raw<Version[]>([]);
  let error = $state(''),
    pending = $state(true);
  let preview = $state<number>();
  let file = $state<number>();
  let current = $derived(versions.find((v) => v.builds.some((b) => b.id === item.build_id)));
  let choice = $derived(versions.find((v) => v.id === preview) ?? current);
  let selected = $derived(file ?? (choice === current ? item.build_id : undefined) ?? 0);
  onMount(() => {
    const controller = new AbortController();
    draft
      .versions(item.id, controller.signal)
      .then((result) => (versions = result))
      .catch((e) => (error = e.message))
      .finally(() => (pending = false));
    return () => controller.abort();
  });
  function selectVersion(id: number) {
    const files = versions.find((v) => v.id === id)?.builds;
    preview = id;
    file = files?.length === 1 ? files[0].id : undefined;
  }
  async function apply() {
    if (!selected) return;
    if (item.build_id === selected) await draft.retry();
    else await draft.chooseFile(item.id, selected);
    if (!draft.failed) preview = file = undefined;
  }
</script>

<div class="choices">
  {#if error}<small>{error}</small>{:else if pending}<small>{t('Загрузка…')}</small>{:else}
    <label>
      {t('Версия')}
      <select
        value={choice?.id ?? 0}
        disabled={draft.pending}
        onchange={(e) => selectVersion(Number(e.currentTarget.value))}
      >
        {#if !choice}<option value={0}>{t('Выберите версию')}</option>{/if}
        {#each versions as v}<option value={v.id}>{v.name}</option>{/each}
      </select>
    </label>
    <label>
      {t('Билд')}
      <span class="filename">
        <Icon name="archive" size={16} />
        <select
          value={selected}
          disabled={!choice || draft.pending}
          onchange={(e) => (file = Number(e.currentTarget.value))}
        >
          {#if !selected}<option value={0}>{t('Выберите файл')}</option>{/if}
          {#each choice?.builds ?? [] as b}<option value={b.id}>{b.filename}</option>{/each}
        </select>
      </span>
    </label>
    <button
      class="primary"
      onclick={apply}
      disabled={!selected || draft.pending || draft.removal !== null}
    >
      <Icon name="check" size={16} />{t('Выбрать и проверить')}
    </button>
  {/if}
</div>

<style>
  .choices {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    padding: 10px 11px 12px;
  }
  label,
  select,
  button {
    min-width: 0;
    width: 100%;
    font-size: 14px;
  }
  label {
    display: grid;
    align-items: center;
    grid-template-columns: 68px minmax(0, 1fr);
    color: var(--muted);
  }
  select {
    text-overflow: ellipsis;
    padding: 6px 9px;
    color: var(--text);
    height: 36px;
  }
  .filename {
    position: relative;
    display: flex;
    align-items: center;
  }
  .filename :global(svg) {
    position: absolute;
    left: 10px;
    pointer-events: none;
  }
  .filename select {
    padding-left: 34px;
  }
  button.primary {
    position: relative;
    padding: 6px 28px;
    min-height: 36px;
  }
  button :global(svg) {
    position: absolute;
    left: 12px;
  }
</style>

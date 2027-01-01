<script lang="ts">
  import type { M } from '#lib/api/types.ts';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { localizedName } from '#lib/tag-groups.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import MenuSelect from '#lib/ui/MenuSelect.svelte';
  import type { Choice } from './files.ts';

  let {
    file,
    files,
    tags,
    onchange,
  }: {
    file: Choice;
    files: Choice[];
    tags: M['TagRead'][];
    onchange: (file: Choice) => void;
  } = $props();
  const { current, formatSize, t } = useLanguage();
  const choices = $derived(new Map(files.map((item) => [String(item.id), item])));
  const options = $derived(files.map((item) => ({ value: String(item.id), label: item.filename })));
  const summary = (item: Choice) =>
    tags
      .filter((tag) => item.tag_ids.includes(tag.id))
      .map((tag) => localizedName(tag, current()))
      .join(' · ') || item.pack_format.toUpperCase();
</script>

{#snippet archive(item: Choice, option: boolean)}
  <span class="archive" class:option>
    <Icon name="archive" size={option ? 20 : 26} />
    <span class="name"><b>{item.filename}</b><small>{summary(item)}</small></span>
    {#if option}<span class="bytes">{formatSize(item.size_direct)}</span>{/if}
  </span>
{/snippet}
{#if files.length > 1}
  <MenuSelect
    label={t('Сменить билд') + ' · ' + file.filename}
    {options}
    value={String(file.id)}
    onchange={(id) => {
      const next = choices.get(id);
      if (next && next.id !== file.id) onchange(next);
    }}
  >
    {#snippet content(id, option)}
      {@render archive(choices.get(id)!, option)}
    {/snippet}
  </MenuSelect>
{:else}
  <div class="single-file">{@render archive(file, false)}</div>
{/if}

<style>
  .single-file {
    padding: 10px 13px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--surface);
  }
  .archive {
    display: flex;
    align-items: center;
    gap: 12px;
    flex: 1;
    min-width: 0;
    color: #b8a8ff;
    text-align: left;
  }
  .archive.option {
    gap: 8px;
  }
  .name {
    flex: 1;
    min-width: 0;
    color: var(--text);
    overflow-wrap: anywhere;
    white-space: normal;
  }
  small {
    display: block;
    margin-top: 3px;
    color: var(--muted);
  }
  .bytes {
    color: var(--secondary);
    white-space: nowrap;
    font-size: 13px;
  }
</style>

<script lang="ts">
  import { placePopup } from '#lib/ui/anchored-popup.ts';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { groupTags, localizedName } from '#lib/tag-groups.ts';
  import type { M } from '#lib/api/types.ts';
  import Icon from '#lib/ui/Icon.svelte';
  let {
    tags,
    ids = $bindable(),
    disabled = false,
    inline = false,
    label,
  }: {
    tags: M['TagRead'][];
    ids: number[];
    disabled?: boolean;
    inline?: boolean;
    label: string;
  } = $props();
  const { t, current } = useLanguage();
  const uid = $props.id();
  const listId = uid + '-choices';
  let field = $state<HTMLDivElement>(null!);
  let open = $state(false);
  let q = $state('');
  let index = $state(0);
  let query = $derived(q.trim().toLowerCase());
  let groups = $derived.by(() => {
    const language = current();
    const available = tags.filter((tag) => !ids.includes(tag.id));
    let offset = 0;
    return groupTags(available, t('Основные'), language)
      .map((group) => {
        const items = group.name.toLowerCase().includes(query)
          ? group.tags
          : group.tags.filter((tag) => tag.name.toLowerCase().includes(query));
        const start = offset;
        offset += items.length;
        return { ...group, tags: items, start };
      })
      .filter((group) => group.tags.length);
  });
  let choices = $derived(groups.flatMap((group) => group.tags));
  let grouped = $derived(tags.some((tag) => tag.group));

  function close() {
    open = false;
    q = '';
    index = 0;
  }
  function select(id: number) {
    ids = [...ids, id];
    close();
  }
  function keydown(event: KeyboardEvent) {
    if (event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      if (open && choices[index]) select(choices[index].id);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      if (open && choices.length) {
        index = (index + step + choices.length) % choices.length;
        document.getElementById(listId + '-' + index)?.scrollIntoView({ block: 'nearest' });
      }
      open = true;
    }
  }
</script>

<div class="tags" class:inline bind:this={field}>
  {#if disabled}
    {#if !ids.length}<small class="muted">{t('Без тегов')}</small>{/if}
  {:else}
    <label class="hit" for={uid} aria-label={label}></label>
  {/if}
  {#each tags.filter((x) => ids.includes(x.id)) as tag (tag.id)}
    <button
      type="button"
      class="chip"
      {disabled}
      onclick={() => (ids = ids.filter((id) => id !== tag.id))}
    >
      {localizedName(tag, current())}<Icon name="close" size={13} />
    </button>
  {/each}
  {#if !disabled}
    <input
      id={uid}
      role="combobox"
      aria-label={label}
      aria-expanded={open}
      aria-autocomplete="list"
      aria-controls={open ? listId : undefined}
      aria-activedescendant={open && choices[index] ? listId + '-' + index : undefined}
      placeholder={t('Найти тег')}
      autocomplete="off"
      bind:value={q}
      onfocus={() => (open = true)}
      onclick={() => (open = true)}
      oninput={() => {
        index = 0;
        open = true;
      }}
      onkeydown={keydown}
      onblur={close}
    />
  {/if}
</div>
{#if open && !disabled}
  <div
    class="picks"
    id={listId}
    role="listbox"
    aria-label={label}
    popover="manual"
    use:placePopup={{ input: field, close, minWidth: 220 }}
  >
    {#each groups as group (group.id)}
      <div class="section" role="group" aria-label={group.name}>
        {#if grouped}<small class="muted">{group.name}</small>{/if}
        {#each group.tags as tag, j (tag.id)}
          {@const i = group.start + j}
          <button
            type="button"
            role="option"
            id={listId + '-' + i}
            aria-selected={i === index}
            tabindex="-1"
            onpointerdown={(event) => event.preventDefault()}
            onclick={() => select(tag.id)}
          >
            {tag.name}
          </button>
        {/each}
      </div>
    {:else}
      <small>{t('Ничего не найдено')}</small>
    {/each}
  </div>
{/if}

<style>
  .tags,
  .section {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }
  .tags {
    position: relative;
    border: 1px solid var(--border);
    border-radius: 4px;
    padding: 4px 7px;
    min-height: 40px;
  }
  .tags:not(:has(input)) {
    border: 0;
    padding: 0;
    min-height: 0;
  }
  .tags:has(input:focus) {
    border-color: var(--link);
  }
  .hit {
    position: absolute;
    inset: 0;
    cursor: text;
  }
  .chip,
  input {
    position: relative;
  }
  input {
    flex: 1 1 110px;
    min-width: 0;
    min-height: 28px;
    padding: 2px 3px;
    font-size: 14px;
    background: transparent;
    border: 0;
  }
  input:focus-visible {
    outline: none;
  }
  .tags.inline {
    padding: 4px 0 0;
    border: 0;
    min-height: 30px;
  }
  .inline .chip {
    color: #afd3ff;
    background: #21334b;
    border-color: #354962;
  }
  .chip,
  .picks button {
    background: var(--card);
    font-size: 13px;
    padding: 3px 8px;
    min-height: 25px;
    overflow-wrap: anywhere;
  }
  .picks {
    position: fixed;
    inset: auto;
    margin: 0;
    overflow: auto;
    color: var(--text);
    padding: 9px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--card);
  }
  .section small {
    flex-basis: 100%;
    font-size: 13px;
    font-weight: 600;
  }
  .section + .section {
    margin-top: 10px;
    padding-top: 9px;
    border-top: 1px solid var(--border);
  }
  .picks button[aria-selected='true'] {
    border-color: var(--link);
    color: var(--link);
  }
</style>

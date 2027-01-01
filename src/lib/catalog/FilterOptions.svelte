<script lang="ts">
  import AdultBadge from '#lib/ui/AdultBadge.svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { onDestroy, untrack } from 'svelte';
  import type { PublicConfig } from '#lib/config.ts';
  import type { M } from '#lib/api/types.ts';
  import { fallbackImage } from '#lib/config.ts';
  import { placePopup } from '#lib/ui/anchored-popup.ts';
  import { createSearchRequest } from '#lib/ui/search-request.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import { groupTags } from '#lib/tag-groups.ts';
  const { current: language, t } = useLanguage();
  type Entry = Pick<
    M['TagRead'],
    'id' | 'name' | 'group' | 'original_name' | 'language' | 'translations'
  > & { logo?: string; adult?: boolean };
  type Action = {
    label: string;
    icon: string;
    active: (id: number) => boolean;
    run: (entry: Entry) => void;
    disabled?: boolean;
    danger?: boolean;
  };
  let {
    config,
    kind,
    gameId,
    initial = [],
    actions,
  }: {
    config: PublicConfig;
    kind: 'tag' | 'mod';
    gameId?: number;
    initial?: Entry[];
    actions: Action[];
  } = $props();
  let query = $state('');
  let entries = $state<Entry[]>([]);
  let loading = $state(false);
  let failed = $state('');
  let open = $state(false);
  let root: HTMLDivElement;
  let input = $state<HTMLInputElement>(null!);
  const uid = $props.id();
  const popupId = uid + '-results';
  const request = createSearchRequest(180);
  let rows = $derived.by(() => {
    if (kind === 'mod') return entries;
    const term = query.trim().toLowerCase();
    return !term
      ? initial
      : initial.filter((tag) =>
          [tag.name, tag.original_name, ...Object.values(tag.translations ?? {})].some((name) =>
            name?.toLowerCase().includes(term),
          ),
        );
  });
  let groups = $derived(groupTags(rows, t('Основные'), language()));
  let expanded = $state<Record<string, boolean>>({});
  let searching = $derived(Boolean(query.trim()));
  onDestroy(request.cancel);
  function closePopup() {
    request.cancel();
    loading = false;
    open = false;
  }
  let scope = untrack(() => kind + ':' + (gameId ?? ''));
  $effect(() => {
    const next = kind + ':' + (gameId ?? '');
    if (scope === next) return;
    scope = next;
    expanded = {};
    request.cancel();
    query = '';
    entries = [];
    loading = false;
    failed = '';
    open = false;
  });
  function search() {
    if (kind === 'tag') return;
    request.cancel();
    entries = [];
    failed = '';
    loading = Boolean(query.trim());
    open = loading;
    if (!loading) return;
    request.schedule(() => void load());
  }
  function outside(event: PointerEvent) {
    if (open && !root?.contains(event.target as Node)) closePopup();
  }
  function focusout(event: FocusEvent) {
    if (open && event.relatedTarget && !root?.contains(event.relatedTarget as Node)) closePopup();
  }
  function keydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && open && root?.contains(event.target as Node)) {
      event.preventDefault();
      event.stopPropagation();
      input.focus();
      closePopup();
    }
  }
  async function load() {
    const { signal, isCurrent } = request.begin(config.requestTimeoutMs);
    loading = true;
    failed = '';
    const params = new URLSearchParams({ kind, name: query.trim() });
    if (gameId) params.set('game', String(gameId));
    try {
      const response = await fetch('/api/catalog/options?' + params, { signal });
      if (!response.ok) throw new Error(t('Не удалось выполнить поиск'));
      const data = (await response.json()) as { items: Entry[] };
      if (isCurrent()) entries = data.items;
    } catch (cause) {
      if (isCurrent())
        failed =
          signal.reason?.name === 'TimeoutError' ||
          (cause instanceof Error && cause.name === 'TimeoutError')
            ? t('Поиск занял слишком много времени')
            : t('Не удалось выполнить поиск');
    } finally {
      if (isCurrent()) loading = false;
    }
  }
</script>

{#snippet row(entry: Entry)}
  <div class="option-row">
    {#if kind === 'mod'}<img
        class="option-logo"
        src={entry.logo || fallbackImage}
        alt=""
        onerror={(event) => {
          if (event.currentTarget.getAttribute('src') !== fallbackImage)
            event.currentTarget.setAttribute('src', fallbackImage);
        }}
      />{/if}
    <span><AdultBadge adult={entry.adult} />{entry.name}</span>
    <div class="option-actions">
      {#each actions as action (action.label)}
        <button
          type="button"
          class:active={action.active(entry.id)}
          class:danger={action.danger}
          aria-label={action.label + ' ' + entry.name}
          title={action.label}
          aria-pressed={action.active(entry.id)}
          disabled={action.disabled}
          onclick={() => action.run(entry)}
        >
          <Icon name={action.icon} size={15} />
        </button>
      {/each}
    </div>
  </div>
{/snippet}
{#snippet status()}
  {#if loading}<small role="status">{t('Поиск…')}</small>{:else if failed}<small
      class="error-text"
      role="alert"
    >
      {failed}
    </small><button onclick={load}>
      {t('Повторить')}
    </button>{:else if query.trim() && !rows.length}<small>
      {t('Ничего не найдено')}
    </small>{/if}
{/snippet}
<svelte:window onpointerdown={outside} onkeydown={keydown} />
<div class="options" role="group" bind:this={root} onfocusout={focusout} aria-busy={loading}>
  <input
    type="search"
    aria-label={kind === 'tag' ? t('Найти тег') : t('Найти зависимость или конфликт')}
    placeholder={kind === 'tag' ? t('Найти тег') : t('Найти мод')}
    bind:value={query}
    bind:this={input}
    oninput={search}
    onfocus={() => {
      if (kind === 'mod' && query.trim()) {
        open = true;
        if (!entries.length && !failed) search();
      }
    }}
    aria-controls={kind === 'mod' && open ? popupId : undefined}
  />
  {#if kind === 'mod' && open && query.trim()}
    <div
      class="option-popup"
      id={popupId}
      popover="manual"
      use:placePopup={{ input, close: closePopup }}
      role="region"
      aria-label={t('Результаты поиска модов')}
    >
      {#if rows.length}<div class="action-legend">
          {#each actions as action (action.label)}<span class:disabled={action.disabled}>
              <Icon name={action.icon} size={13} />{action.icon === 'plus'
                ? t('Зависимость')
                : action.icon === 'minus'
                  ? t('Без зависимости')
                  : t('Без конфликта')}
            </span>{/each}
        </div>{/if}
      <div class="option-list">
        {#each rows as entry (entry.id)}{@render row(entry)}{/each}
      </div>
      {@render status()}
    </div>
  {:else if kind === 'tag'}
    {#each groups as group (`${gameId}:${group.id}`)}
      {@const key = String(group.id)}
      {@const openGroup = searching || expanded[key] === true}
      <details
        open={openGroup}
        ontoggle={(event) => {
          if (!searching) expanded[key] = event.currentTarget.open;
        }}
      >
        <summary>
          <Icon name="summary" size={14} />
          {group.name}<small class="tag-count">{group.tags.length}</small>
        </summary>
        {#if openGroup}
          {#each group.tags as entry (entry.id)}{@render row(entry)}{/each}
        {/if}
      </details>
    {/each}
    {@render status()}
  {/if}
</div>

<style>
  .options {
    display: grid;
    gap: 8px;
    min-width: 0;
  }
  input {
    width: 100%;
    min-width: 0;
  }
  .option-list {
    display: grid;
  }
  .option-popup {
    position: fixed;
    margin: 0;
    padding: 8px;
    background: var(--card);
    color: var(--text);
    border: 1px solid var(--line);
    border-radius: 6px;
    box-shadow: 0 10px 24px #0008;
    overflow: auto;
    overscroll-behavior: contain;
  }
  .action-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 8px;
    color: var(--muted);
    font-size: 11px;
    padding: 3px 4px 8px;
    border-bottom: 1px solid var(--line);
  }
  .action-legend span {
    display: flex;
    gap: 3px;
    align-items: center;
  }
  .option-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 4px 0;
    font-size: 13px;
  }
  .option-row > span {
    min-width: 0;
    flex: 1;
    overflow-wrap: anywhere;
  }
  .option-popup .option-row {
    padding: 5px 3px;
    border-bottom: 1px solid var(--border);
  }
  .option-logo {
    flex: none;
    width: 42px;
    height: 32px;
    object-fit: contain;
    background: var(--background);
    border-radius: 3px;
  }
  .option-actions {
    display: flex;
    gap: 3px;
    flex: none;
  }
  .option-actions button {
    padding: 3px;
    width: 25px;
    height: 25px;
    color: var(--muted);
  }
  .option-actions button.active {
    color: var(--success);
    background: #263b30;
    border-color: var(--success);
  }
  .option-actions button.danger.active {
    color: var(--danger);
    background: #3c292c;
    border-color: var(--danger);
  }
  .option-actions button:disabled {
    color: var(--muted);
    background: transparent;
    border-color: var(--border);
    opacity: 0.35;
    cursor: not-allowed;
  }
  .action-legend span.disabled {
    opacity: 0.45;
  }
  summary {
    cursor: pointer;
    color: var(--secondary);
    font-size: 13px;
    margin: 4px 0;
  }
  small {
    color: var(--muted);
  }
  .tag-count {
    float: right;
    font-variant-numeric: tabular-nums;
  }
</style>

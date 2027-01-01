<script lang="ts">
  import { canShowAdult } from '#lib/age.ts';
  import { page } from '$app/state';
  import AdultBadge from '#lib/ui/AdultBadge.svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { placePopup } from './anchored-popup';
  import { onDestroy, onMount, untrack, type Snippet } from 'svelte';
  import { createSearchRequest } from './search-request.ts';
  import type { PublicConfig } from '#lib/config.ts';
  import { managerClient, checked } from '#lib/api/browser.ts';
  import { fallbackImage } from '#lib/config.ts';
  import type { AvatarProfile } from '#lib/avatar.ts';
  import CardImage from '#lib/catalog/CardImage.svelte';
  import Icon from './Icon.svelte';
  import ProfileIdentity from './ProfileIdentity.svelte';
  import type { CatalogKind, Resource, M } from '#lib/api/types.ts';
  import { localizedName } from '#lib/tag-groups.ts';
  const { t, current: language } = useLanguage();
  let {
    config,
    kind,
    gameId,
    onselect,
    placeholder: hint,
    disabled = false,
    excludedIds = [],
    selected,
    beside,
  }: {
    config: PublicConfig;
    kind: CatalogKind | 'profile' | 'tag' | 'genre';
    gameId?: number | null;
    onselect: (value: Picked) => void;
    excludedIds?: number[];
    selected?: Picked | null;
    beside?: Snippet;
    placeholder?: string;
    disabled?: boolean;
  } = $props();
  let placeholder = $derived(hint ?? t('Поиск'));
  let query = $state('');
  type Picked = {
    id: number;
    name: string;
    logo?: string;
    summary?: string | null;
    adult?: boolean;
    profile?: AvatarProfile;
    group?: M['TagRead']['group'];
  };
  let results = $state<Picked[]>([]);
  function withLogo(
    items: {
      id: number;
      name: string;
      adult?: boolean;
      public?: number;
      resources?: Resource[] | null;
      short_description?: string | null;
    }[],
  ): Picked[] {
    return items.map((item) => ({
      id: item.id,
      name: item.name,
      summary:
        item.adult && !canShowAdult(page.data.indexPublic, item.public)
          ? null
          : item.short_description,
      adult: item.adult,
      logo:
        item.adult && !canShowAdult(page.data.indexPublic, item.public)
          ? fallbackImage
          : item.resources?.find((r) => r.type === 'logo')?.url || fallbackImage,
    }));
  }
  let open = $state(false);
  let pending = $state(false);
  let message = $state('');
  let root: HTMLDivElement;
  let input = $state<HTMLInputElement>(null!);
  let selectedIndex = $state(0);
  const uid = $props.id();
  const listId = uid + '-options';
  function close() {
    request.cancel();
    open = false;
    pending = false;
  }
  function outside(event: PointerEvent) {
    if (beside) return;
    if (open && !root?.contains(event.target as Node)) close();
  }
  function focusout(event: FocusEvent) {
    if (beside) return;
    if (!root?.contains(event.relatedTarget as Node)) {
      close();
      if (selected) query = '';
    }
  }
  function keydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && open && !beside) {
      event.preventDefault();
      event.stopPropagation();
      close();
      if (selected) input.blur();
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        search();
        return;
      }
      selectedIndex = Math.max(
        0,
        Math.min(results.length - 1, selectedIndex + (event.key === 'ArrowDown' ? 1 : -1)),
      );
      root?.querySelectorAll('.choice')[selectedIndex]?.scrollIntoView({ block: 'nearest' });
    }
    if (event.key === 'Enter' && open) {
      event.preventDefault();
      if (!pending && !message && results[selectedIndex]) choose(results[selectedIndex]);
    }
  }
  const request = createSearchRequest(180);
  onDestroy(request.cancel);
  let scope = untrack(() => ({ kind, gameId }));
  $effect(() => {
    if (kind === scope.kind && gameId === scope.gameId && !disabled) return;
    scope = { kind, gameId };
    close();
    query = '';
    results = [];
  });

  onMount(() => {
    if (beside) {
      input.focus();
      if (!open) search();
    }
  });
  function popup(node: HTMLElement) {
    if (!beside) return placePopup(node, { input, close, minWidth: 220 });
  }
  function search() {
    if (disabled) return;
    pending = true;
    open = true;
    selectedIndex = 0;
    results = [];
    message = '';
    request.schedule(async () => {
      if (disabled) return;
      const { signal, isCurrent } = request.begin(config.requestTimeoutMs);
      const client = managerClient(config);
      const common = { name: query.trim() || undefined, page_size: 15 };
      try {
        let next: Picked[] = [];
        if (kind === 'game')
          next = withLogo(
            checked(
              await client.GET('/games', {
                params: { query: { ...common, include: ['resources'] } },
                signal,
              }),
            )?.items ?? [],
          );
        if (kind === 'mod')
          next = withLogo(
            checked(
              await client.GET('/mods', {
                params: {
                  query: {
                    ...common,
                    game_id: gameId ?? undefined,
                    include: ['resources', 'short_description'],
                  },
                },
                signal,
              }),
            )?.items ?? [],
          );
        if (kind === 'modpack')
          next = withLogo(
            checked(
              await client.GET('/modpacks', {
                params: {
                  query: { ...common, game_id: gameId ?? undefined, include: ['resources'] },
                },
                signal,
              }),
            )?.items ?? [],
          );
        if (kind === 'tag')
          next =
            checked(
              await client.GET('/tags', {
                params: {
                  query: {
                    ...common,
                    page_size: 50,
                    game_id: gameId ?? undefined,
                    include: ['group'],
                  },
                },
                signal,
              }),
            )?.items ?? [];
        if (kind === 'genre')
          next =
            checked(await client.GET('/genres', { params: { query: common }, signal }))?.items ??
            [];
        if (kind === 'profile') {
          const response = checked(
            await client.GET('/profiles', {
              params: { query: { username: query.trim(), page_size: 15 } },
              signal,
            }),
          );
          next =
            response?.items.map((item) => ({
              id: item.id,
              name: item.username,
              profile: item,
            })) ?? [];
        }
        if (isCurrent()) results = next.filter((item) => !excludedIds.includes(item.id));
      } catch (cause) {
        if (isCurrent())
          message =
            signal.reason?.name === 'TimeoutError'
              ? t('Поиск занял слишком много времени')
              : cause instanceof Error
                ? cause.message
                : t('Ошибка поиска');
      } finally {
        if (isCurrent()) pending = false;
      }
    });
  }
  function choose(value: Picked) {
    onselect(value);
    if (selected !== undefined) input.blur();
    query = '';
    results = [];
    close();
  }
</script>

<svelte:window onpointerdown={outside} />
<div
  class="picker"
  class:inline={!!beside}
  class:game={kind === 'game'}
  class:selectable={selected !== undefined}
  bind:this={root}
  onfocusout={focusout}
>
  <div class="searchbox">
    {#if beside}<b>{placeholder}</b><Icon name="search" size={18} />{/if}
    <input
      type="search"
      bind:this={input}
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={open}
      aria-controls={open ? listId : undefined}
      aria-activedescendant={open && results.length && !pending
        ? listId + '-' + selectedIndex
        : undefined}
      onkeydown={keydown}
      aria-label={selected && !open ? placeholder + ': ' + selected.name : placeholder}
      placeholder={selected && !open ? '' : placeholder}
      onclick={() => {
        if (!open) search();
      }}
      bind:value={query}
      {disabled}
      onfocus={search}
      oninput={search}
    />
  </div>
  {#if beside}{@render beside()}<b>{t('Результаты поиска')}</b>{/if}
  {#if selected !== undefined}
    <span class="selection" class:empty={!selected || open} aria-hidden="true">
      {#if selected && !open}
        <CardImage src={selected.logo || fallbackImage} thumbnail />
        <strong><AdultBadge adult={selected.adult} />{selected.name}</strong>
      {/if}
      <Icon name="expand" size={16} active={open} />
    </span>
  {/if}
  {#if open}<div
      class="results"
      popover={beside ? undefined : 'manual'}
      use:popup
      id={listId}
      role="listbox"
      aria-label={placeholder}
    >
      {#if pending}<p>{t('Поиск…')}</p>{:else if message}<p class="error-text">
          {message}
        </p>{:else if results.length === 0}<p class="muted">
          {t('Ничего не найдено')}
        </p>{:else}{#each results as result, index (result.id)}<button
            type="button"
            tabindex="-1"
            role="option"
            id={listId + '-' + index}
            aria-selected={selectedIndex === index}
            class:highlight={selectedIndex === index}
            class="choice"
            onpointerdown={(e) => e.preventDefault()}
            onclick={() => choose(result)}
          >
            {#if result.profile}<ProfileIdentity
                name={result.name}
                profile={result.profile}
                manager={config.manager}
                size={30}
              />{:else}{#if result.logo}<CardImage src={result.logo} thumbnail />{/if}<span>
                <AdultBadge adult={result.adult} />{kind === 'tag' || kind === 'genre'
                  ? localizedName(result, language())
                  : result.name}
                {#if result.summary}<small class="summary">{result.summary}</small>{/if}
              </span>{#if beside}<Icon name="summary" size={17} />{/if}{/if}
            {#if kind === 'tag'}<small>
                {result.group ? localizedName(result.group, language()) : t('Основные')}
              </small>{/if}
          </button>{/each}{/if}
    </div>{/if}
</div>

<style>
  .summary {
    display: block;
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 100%;
  }
  .picker {
    position: relative;
    min-width: 0;
  }
  .picker input {
    width: 100%;
  }
  .selectable input {
    height: 40px;
    padding-right: 30px;
    cursor: pointer;
  }
  .selectable input:focus {
    cursor: text;
  }
  .selection {
    pointer-events: none;
    position: absolute;
    inset: 1px;
    padding: 0 10px 0 6px;
    display: flex;
    align-items: center;
    gap: 9px;
  }
  .selection,
  .choice {
    --thumb-width: 42px;
    --thumb-height: 30px;
  }
  .game .selection,
  .game .choice {
    --thumb-width: 60px;
    --thumb-height: 28px;
  }
  .selection strong {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    flex: 1;
  }
  .selection.empty {
    justify-content: flex-end;
    color: var(--muted);
  }
  .searchbox:has(input:disabled) + .selection {
    opacity: 0.6;
  }
  .results {
    position: fixed;
    inset: auto;
    margin: 0;
    color: var(--text);
    z-index: 10;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 4px;
    padding: 6px;
    max-height: 300px;
    overflow: auto;
    box-shadow: 0 10px 24px #0006;
  }
  .results p {
    padding: 9px;
  }
  .choice {
    width: 100%;
    display: flex;
    justify-content: space-between;
    text-align: left;
    background: transparent;
    border: 0;
    padding: 7px;
  }
  .choice span {
    flex: 1;
    min-width: 0;
  }
  .choice small {
    margin-left: auto;
    flex: none;
    color: var(--muted);
  }
  .choice.highlight {
    background: var(--control);
  }
  .inline {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
    gap: 20px 16px;
  }
  .inline > .searchbox {
    position: relative;
    display: grid;
    gap: 7px;
    min-width: 0;
  }
  .inline .searchbox :global(svg) {
    position: absolute;
    bottom: 11px;
    left: 11px;
    color: var(--muted);
  }
  .inline input {
    padding-left: 36px;
    background: var(--background);
    min-width: 0;
    height: 40px;
  }
  .inline > b,
  .inline .results {
    grid-column: 1/-1;
  }
  .inline .results {
    position: static;
    background: none;
    border: 0;
    padding: 0;
    box-shadow: none;
    max-height: 274px;
    min-height: 180px;
    margin-top: -10px;
    scrollbar-width: thin;
  }
  .inline .choice {
    --thumb-width: 44px;
    --thumb-height: 44px;
    min-height: 67px;
    padding: 8px 11px;
    border-bottom: 1px solid var(--border);
    gap: 12px;
    font-weight: bold;
  }
  .inline .choice :global(svg) {
    color: var(--link);
  }
  .inline .choice.highlight,
  .inline .choice:hover:enabled {
    background: #243345;
  }
  .inline .summary {
    font-size: 14px;
    font-weight: 400;
    margin-top: 2px;
  }
  @media (max-width: 570px) {
    .inline {
      grid-template-columns: minmax(0, 1fr);
      gap: 14px;
    }
  }
</style>

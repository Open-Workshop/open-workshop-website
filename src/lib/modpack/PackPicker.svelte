<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { page } from '$app/state';
  import { createSearchRequest } from '#lib/ui/search-request.ts';
  import type { CatalogCard, Session } from '#lib/api/types.ts';
  import type { PublicConfig } from '#lib/config.ts';
  import type { fetchCatalog, fetchCatalogFilters } from '#lib/server/catalog.server.ts';
  import Catalog from '#lib/catalog/Catalog.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { bytes, reachable, type Entry } from './graph.ts';
  import type { PackDraft } from './draft.svelte.ts';
  import PackItem from './PackItem.svelte';

  let {
    draft,
    game,
    config,
    session,
    showComposition,
  }: {
    draft: PackDraft;
    game: number;
    config: PublicConfig;
    session: Session;
    showComposition: () => void;
  } = $props();
  const { t, formatSize, plural } = useLanguage();
  const mobile = new MediaQuery('(max-width:912px)');
  type Page = Awaited<ReturnType<typeof fetchCatalog>> &
    Awaited<ReturnType<typeof fetchCatalogFilters>>;
  let result = $state.raw<Page>();
  let url = $state.raw(untrack(() => new URL('/api/catalog?kind=mod&game=' + game, page.url.href)));
  let loading = $state(false);
  let failed = $state(false);
  const request = createSearchRequest(250);
  let scroller: HTMLElement;
  let selected = $state.raw<CatalogCard[]>([]);
  let batch = $derived(selected.filter((m) => !draft.byId.has(m.id)));
  $effect(() => {
    if (batch.length !== selected.length) selected = batch;
  });
  let added = $derived(draft.items.filter((m) => !draft.originalIds.has(m.id)));
  let removed = $derived(draft.original.filter((m) => !draft.byId.has(m.id)));
  let delta = $derived(bytes(draft.items) - bytes(draft.original));

  async function change(next: URL) {
    const { signal, isCurrent } = request.begin(config.requestTimeoutMs);
    loading = true;
    failed = false;
    url = next;
    const target = new URL(next);
    if (!result) target.searchParams.set('filters', '1');
    try {
      const response = await fetch(target, { signal });
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();
      if (!isCurrent()) return;
      result = { ...result, ...data };
      scroller.scrollTop = 0;
    } catch {
      if (isCurrent()) failed = true;
    } finally {
      if (isCurrent()) loading = false;
    }
  }
  onMount(() => {
    void change(url);
    return request.cancel;
  });
  function count(items: Entry[]) {
    const n = items.length;
    return n + ' ' + plural(n, t('мод'), t('мода'), t('модов'));
  }
  function toggle(card: CatalogCard) {
    if (!mobile.current) {
      void draft.add([card]);
      return;
    }
    selected = batch.some((m) => m.id === card.id)
      ? batch.filter((m) => m.id !== card.id)
      : [...batch, card];
  }
  function remove(id: number) {
    draft.previewRemoval(id);
    showComposition();
  }
  function groups() {
    const seen = new Set<number>();
    const manual = added
      .filter((m) => !m.auto_added)
      .map((item) => {
        const ids = reachable(draft.dependencies, [item.id]);
        const deps = draft.items.filter((m) => m.id !== item.id && ids.has(m.id));
        for (const dep of deps) seen.add(dep.id);
        return { item, deps };
      });
    return manual.concat(
      added.filter((m) => m.auto_added && !seen.has(m.id)).map((item) => ({ item, deps: [] })),
    );
  }
  let changes = $derived(groups());
</script>

{#snippet action(card: CatalogCard)}
  {@const included = draft.byId.has(card.id)}
  {@const chosen = batch.some((m) => m.id === card.id)}
  {#if !card.buildId && !included}
    <span class="separate">{t('Установите отдельно')}</span>
  {:else}
    <button
      class="pick-toggle"
      class:remove={included}
      class:add={!included}
      class:chosen={!included && chosen}
      disabled={draft.pending || draft.failed || draft.removal !== null}
      aria-label={included ? t('Убрать «{0}»', card.name) : t('Добавить в модпак «{0}»', card.name)}
      aria-pressed={!included && mobile.current ? chosen : undefined}
      title={included ? t('Убрать из сборки') : t('Добавить в модпак')}
      onclick={() => (included ? remove(card.id) : toggle(card))}
    >
      <Icon name={included ? 'close' : chosen ? 'check' : 'plus'} />
    </button>
  {/if}
{/snippet}

{#snippet totals(items: Entry[], label: string)}
  <div class="total">
    <span>{label}</span><span>{count(items)} · {formatSize(bytes(items))}</span>
  </div>
{/snippet}
<div class="picker">
  <div class="feed" bind:this={scroller}>
    {#if failed}<div class="problem" role="alert">
        {t('Не удалось загрузить каталог')}
        <button onclick={() => change(url)}>{t('Повторить')}</button>
      </div>{/if}
    {#if result}
      <Catalog
        data={{ ...result, config, session, catalogMode: mobile.current ? 'table' : 'grid' }}
        picker={{
          url,
          loading: loading || failed,
          change,
          has: (id) => draft.byId.has(id),
          action,
        }}
      />
    {:else if loading}<div class="problem">{t('Загрузка…')}</div>{/if}
  </div>
  <aside>
    <div class="summary">
      <h2>{t('Добавлено в модпак')}</h2>
      {#if delta !== 0}<span class:negative={delta < 0}>
          {delta > 0 ? '+' : '−'}{formatSize(Math.abs(delta))}
        </span>{/if}
    </div>
    <div class="changes">
      {#each changes as { item, deps } (item.id)}
        <div class="change">
          <div class="item">
            <PackItem {item} detail={formatSize(item.sizeDirect)} /><button
              class="quiet"
              disabled={draft.pending || draft.failed || draft.removal !== null}
              aria-label={t('Убрать «{0}»', item.name)}
              onclick={() => remove(item.id)}
            >
              <Icon name="close" size={15} />
            </button>
          </div>
          {#if deps.length}
            <div class="dependencies">
              <b>{t('Зависимости')}</b>
              {#each deps as dep (dep.id)}
                {@const old = draft.originalIds.has(dep.id)}
                <div class="dep" class:new={!old}>
                  <PackItem
                    item={dep}
                    detail={old
                      ? t('Уже в модпаке')
                      : dep.auto_added
                        ? t('Добавлен автоматически')
                        : t('Добавлен')}
                  />{#if !old}<small>{formatSize(dep.sizeDirect)}</small>{/if}
                </div>
              {/each}
            </div>
          {/if}
        </div>
      {:else}
        {#if !removed.length}<p class="muted">
            {t('Здесь появятся выбранные моды и их зависимости.')}
          </p>{/if}
      {/each}
      {#if removed.length}<h3>{t('Убрано из модпака')}</h3>
        {#each removed as item (item.id)}<div class="item">
            <PackItem {item} detail={formatSize(item.sizeDirect)} />
          </div>{/each}{/if}
    </div>
    <div class="totals">
      {#if !draft.changed}
        <span class="muted">{t('Нет изменений')}</span>
      {:else if !added.length && !removed.length}
        <span>{t('Состав изменён')}</span>
      {:else}
        {@render totals(draft.original, t('До изменений'))}
        {@render totals(draft.items, t('В черновике'))}
      {/if}
    </div>
  </aside>
  {#if mobile.current || batch.length}
    <div class="mobile-actions">
      <button onclick={showComposition}><Icon name="arrow-left" />{t('К составу')}</button>
      {#if batch.length}<strong>{t('Выбрано:')} {batch.length}</strong><button
          class="primary"
          disabled={draft.pending || draft.failed}
          onclick={() => draft.add(batch, true)}
        >
          {t('Далее')}<Icon name="arrow-right" />
        </button>{/if}
    </div>
  {/if}
</div>

<style>
  .picker {
    height: var(--builder-height);
    display: grid;
    grid-template-columns: minmax(0, 1fr) clamp(258px, 21.7vw, 480px);
    position: relative;
    grid-template-rows: minmax(0, 1fr);
  }
  .feed {
    container-type: size;
    --feed-fade: 44px;
  }
  .feed::after {
    content: '';
    display: block;
    position: sticky;
    bottom: 0;
    height: var(--feed-fade);
    background: linear-gradient(transparent, var(--background));
    pointer-events: none;
    z-index: 3;
  }
  .feed,
  .changes {
    overflow: auto;
    scrollbar-width: thin;
    min-width: 0;
  }
  .separate {
    padding: 5px 8px;
    background: #111418ee;
    border-radius: 4px;
    font-size: 13px;
  }
  .pick-toggle {
    height: 32px;
    padding: 0;
    width: 34px;
    background: #111418ee;
    border-color: #ffffff30;
    color: #fff;
  }
  .pick-toggle.remove {
    color: #b1e0c3;
    background: #152b23;
    border-color: #b1e0c344;
  }
  .pick-toggle.remove:hover:enabled {
    color: var(--danger);
    background: #392327;
    border-color: var(--danger);
  }
  .add:hover:enabled,
  .add.chosen {
    background: #285281;
    border-color: var(--link);
  }
  aside {
    min-height: 0;
    border-left: 1px solid var(--border);
    padding: 0 clamp(12px, 1.35vw, 22px);
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .summary,
  .total,
  .mobile-actions,
  .item,
  .dep {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .summary {
    min-height: 60px;
    border-bottom: 1px solid var(--line);
    padding-block: 8px;
  }
  .summary span {
    font-size: 14px;
    color: var(--success);
    white-space: nowrap;
  }
  .summary span.negative {
    color: var(--danger);
  }
  .summary h2 {
    margin: 0;
    font-size: 19px;
  }
  .muted {
    margin-top: 16px;
    font-size: 14px;
  }
  .changes {
    flex: 1;
  }
  .change {
    padding: 10px 0;
    border-bottom: 1px solid var(--line);
  }
  .item {
    padding: 6px 0;
  }
  .item button {
    padding: 6px;
    color: var(--muted);
    background: none;
    border-color: transparent;
  }
  .item button:hover:enabled {
    color: var(--danger);
    background: var(--control);
  }
  .dependencies {
    --thumb: 30px;
    --name-size: 13px;
    position: relative;
    margin: 10px 0 0 16px;
    padding-left: 22px;
    font-size: 13px;
  }
  .dependencies b {
    margin-left: 7px;
  }
  .dep {
    position: relative;
    padding: 8px;
    margin-top: 3px;
    border-radius: 4px;
  }
  .dep::before,
  .dep::after {
    content: '';
    position: absolute;
    left: -22px;
    border-left: 1px solid #485263;
  }
  .dep::before {
    top: -3px;
    bottom: 50%;
    width: 18px;
    border-bottom: 1px solid #485263;
  }
  .dep:not(:last-child)::after {
    top: 50%;
    bottom: 0;
  }
  .dep.new {
    background: #1c2938;
  }
  .dep.new :global(small) {
    color: var(--link);
  }
  .dep small {
    white-space: nowrap;
  }
  .totals {
    border-top: 1px solid var(--line);
    font-size: 14px;
    padding-block: 12px;
  }
  .total:first-child {
    color: var(--muted);
    margin-bottom: 10px;
  }
  .total:last-child {
    font-weight: bold;
  }
  .problem {
    text-align: center;
    padding: 24px;
  }
  .mobile-actions {
    padding: 8px 12px;
    background: var(--surface);
    border-top: 1px solid var(--line);
    grid-column: 1/-1;
  }
  @media (max-width: 912px) {
    .picker {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: minmax(0, 1fr) auto;
    }
    aside {
      display: none;
    }
    .mobile-actions button {
      padding: 7px;
    }
    .mobile-actions {
      font-size: 13px;
      gap: 4px;
    }
    .mobile-actions strong {
      font-size: 12px;
    }
  }
</style>

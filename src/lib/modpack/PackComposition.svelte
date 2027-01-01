<script lang="ts">
  import VersionChoice from './VersionChoice.svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import Icon from '#lib/ui/Icon.svelte';
  import MenuSelect from '#lib/ui/MenuSelect.svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { bytes, reachable } from './graph.ts';
  import type { PackDraft } from './draft.svelte.ts';
  import PackItem from './PackItem.svelte';
  import DependencyGraph from './DependencyGraph.svelte';

  let { draft, pick }: { draft: PackDraft; pick: () => void } = $props();
  const { t, formatSize, plural } = useLanguage();
  const mobile = new MediaQuery('(max-width:912px)');
  type Source = 'all' | 'manual' | 'auto';
  let query = $state('');
  let source = $state<Source>('all');
  let expanded = $state(false);
  let dragged = $state<number | null>(null);
  let target = $state<number | null>(null);
  let list = $state<HTMLElement>();
  let graph = $state<DependencyGraph>();
  let search = $derived(query.trim().toLowerCase());
  let matches = $derived(
    search ? draft.items.filter((item) => item.name.toLowerCase().includes(search)) : draft.items,
  );
  let automatic = $derived(matches.filter((item) => item.auto_added).length);
  let rows = $derived(
    source === 'all' ? matches : matches.filter((item) => item.auto_added === (source === 'auto')),
  );
  function filterSource(next: Source) {
    source = next;
    if (list) list.scrollTop = 0;
  }
  let active = $derived(
    draft.byId.get(draft.removal ?? 0) ??
      rows.find((m) => m.id === draft.selected) ??
      rows[0] ??
      draft.items[0],
  );
  let details = $derived(mobile.current && active && (expanded || draft.removal !== null));
  let deps = $derived.by(() => {
    if (!active) return [];
    const ids = reachable(draft.dependencies, [active.id]);
    return draft.items.filter((m) => m.id !== active.id && ids.has(m.id));
  });
  function choose(id: number) {
    draft.selected = id;
    expanded = mobile.current;
    const item = draft.byId.get(id);
    if (item && !rows.includes(item)) {
      if (!matches.includes(item)) query = '';
      if (!rows.includes(item)) source = 'all';
    }
    requestAnimationFrame(() =>
      list?.querySelector('[data-id="' + id + '"]')?.scrollIntoView({ block: 'nearest' }),
    );
  }
  function locate(id: number) {
    const again = id === active.id;
    choose(id);
    if (again) graph?.focusSelected();
  }
  function move(id: number, other: number | undefined) {
    if (other !== undefined)
      draft.move(
        id,
        draft.items.findIndex((m) => m.id === other),
      );
  }
  function drag(event: PointerEvent) {
    if (dragged === null || !list) return;
    const point = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-order]');
    target = point ? Number(point.dataset.id) : null;
    const bounds = list.getBoundingClientRect();
    if (event.clientY > bounds.bottom - 32) list.scrollTop += 14;
    if (event.clientY < bounds.top + 32) list.scrollTop -= 14;
  }
  function finish(apply = false) {
    if (apply && dragged !== null && target !== null) move(dragged, target);
    target = dragged = null;
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape') finish();
  }}
/>
<div class="composition">
  {#if !draft.items.length}
    <div class="empty">
      <h2>{t('В модпаке пока нет модов')}</h2>
      <button class="primary" onclick={pick}><Icon name="plus" />{t('Добавить моды')}</button>
    </div>
  {:else if details}
    <div class="details">
      <button
        class="quiet"
        onclick={() => {
          expanded = false;
          draft.removal = null;
        }}
      >
        <Icon name="arrow-left" />{t('К составу')}
      </button>
      <PackItem
        item={active}
        build
        detail={(active.auto_added ? t('Добавлен автоматически') : t('Выбран вручную')) +
          ' · ' +
          formatSize(active.sizeDirect)}
      />
      {#if draft.removal === null}{#key active.id}<VersionChoice {draft} item={active} />{/key}{/if}
      <h2>
        {draft.removal !== null ? t('Что изменится при удалении') : t('Зависимости')} ({deps.length})
      </h2>
      {#each deps as dep (dep.id)}
        <button class="dep" disabled={draft.removal !== null} onclick={() => choose(dep.id)}>
          <PackItem
            item={dep}
            build={draft.removal === null}
            detail={draft.removal !== null
              ? draft.remaining.includes(dep)
                ? t('Останется в сборке')
                : t('Убрать из сборки')
              : formatSize(dep.sizeDirect)}
          />
          {#if draft.removal === null}<Icon name="chevron" size={14} />{/if}
        </button>
      {/each}
      {#if draft.removal === null}
        <p>{t('Всего с зависимостями')} <b>{formatSize(bytes([active, ...deps]))}</b></p>
        <button
          disabled={draft.pending || draft.failed}
          onclick={() => draft.previewRemoval(active.id)}
        >
          <Icon name="minus" />{t('Убрать из состава')}
        </button>
      {:else}
        <p>{t('Освободится {0}', formatSize(bytes(draft.items) - bytes(draft.remaining)))}</p>
        {#if draft.parents.has(active.id)}<small>
            {t('Этот мод нужен другим модам в сборке.')}
          </small>{/if}
        <button
          class="danger"
          disabled={draft.pending}
          onclick={async () => {
            await draft.remove();
            expanded = false;
          }}
        >
          {t('Убрать')}
          {draft.items.length - draft.remaining.length}
        </button>
      {/if}
    </div>
  {:else}
    <section>
      <div class="split">
        <b>{t('Порядок загрузки')}</b>
        {#if mobile.current}<span class="muted">{formatSize(bytes(draft.items))}</span>{/if}
        <MenuSelect
          label={t('Способ добавления')}
          value={source}
          disabled={draft.removal !== null}
          options={[
            { value: 'all', label: t('Все') + '  ·  ' + matches.length },
            { value: 'manual', label: t('Выбранные') + '  ·  ' + (matches.length - automatic) },
            { value: 'auto', label: t('Зависимости') + '  ·  ' + automatic },
          ]}
          onchange={(value) => filterSource(value as Source)}
        />
      </div>
      <label class="find">
        <Icon name="search" size={17} /><input
          type="search"
          placeholder={t('Найти в составе')}
          aria-label={t('Найти в составе')}
          bind:value={query}
        />
      </label>
      <div class="rows" bind:this={list}>
        {#each rows as item, index (item.id)}
          {@const dependencies = draft.dependencies.get(item.id)?.length ?? 0}
          {@const extra = dependencies
            ? dependencies +
              ' ' +
              plural(dependencies, t('зависимость'), t('зависимости'), t('зависимостей'))
            : mobile.current
              ? formatSize(item.sizeDirect)
              : ''}
          {@const info = active.id === item.id ? formatSize(item.sizeDirect) : extra}
          <div
            class="order"
            data-order
            data-id={item.id}
            class:selected={active.id === item.id}
            class:dragging={dragged === item.id}
            class:target={target === item.id}
          >
            <button
              class="grip"
              aria-label={t('Переместить «{0}»', item.name)}
              disabled={draft.pending || draft.removal !== null || !!search}
              onpointerdown={(e) => {
                if (e.button !== 0) return;
                dragged = item.id;
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onpointermove={drag}
              onpointerup={() => finish(true)}
              onpointercancel={() => finish()}
              onlostpointercapture={() => finish()}
              onkeydown={(e) => {
                if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  move(item.id, rows[index + (e.key === 'ArrowUp' ? -1 : 1)]?.id);
                }
              }}
            >
              <Icon name="grip" size={17} />
            </button>
            <button
              class="row"
              aria-pressed={active.id === item.id}
              disabled={draft.removal !== null}
              onclick={() => locate(item.id)}
            >
              <PackItem
                {item}
                build
                version={mobile.current || active.id !== item.id || !item.buildTags?.length}
                detail={source === 'all' && item.auto_added
                  ? [t('Добавлен автоматически'), info].filter(Boolean).join(' · ')
                  : info}
              />
            </button>
            <button
              class="remove"
              aria-label={t('Убрать «{0}»', item.name)}
              title={t('Убрать из сборки')}
              disabled={draft.pending || draft.failed || draft.removal !== null}
              onclick={() => draft.previewRemoval(item.id)}
            >
              <Icon name="minus" size={17} />
            </button>
          </div>
          {#if !mobile.current && active.id === item.id && draft.removal === null}
            {#key item.id}<VersionChoice {draft} {item} />{/key}
          {/if}
        {:else}<p class="muted">{t('Ничего не найдено')}</p>{/each}
      </div>
      {#if mobile.current}<button class="primary" onclick={pick}>
          <Icon name="plus" />{t('Добавить моды')}
        </button>{/if}
    </section>
    {#if !mobile.current && (rows.length || draft.removal !== null)}
      <DependencyGraph bind:this={graph} {active} {draft} {choose} />
    {/if}
  {/if}
</div>

<style>
  .composition {
    display: grid;
    height: var(--builder-height);
    grid-template-columns: minmax(360px, 31%) minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    padding: 20px var(--side);
    gap: 24px;
  }
  .empty {
    grid-column: 1/-1;
    align-self: center;
    text-align: center;
  }
  section {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .find {
    margin-block: 10px 12px;
    position: relative;
    display: flex;
    align-items: center;
    color: var(--muted);
  }
  .find :global(svg) {
    position: absolute;
    left: 11px;
  }
  .find input {
    width: 100%;
    padding-left: 36px;
    color: var(--text);
    height: 38px;
  }
  .split {
    flex-wrap: wrap;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    padding-bottom: 12px;
  }
  .split :global(.toggle) {
    border: 0;
    color: var(--link);
    min-width: 104px;
  }
  .rows {
    overflow: auto;
    scrollbar-width: thin;
    flex: 1;
  }
  .order {
    border-top: 1px solid var(--border);
    display: flex;
    align-items: center;
    --thumb: 32px;
    --name-size: 13px;
  }
  .order.selected {
    background: #243141;
    border-radius: 4px;
  }
  .order.dragging {
    opacity: 0.55;
  }
  .order.target {
    border-color: var(--link);
  }
  .order > button {
    padding: 7px 5px;
    background: none;
    border: 0;
    color: var(--muted);
  }
  .order > button:hover:enabled {
    background: #ffffff0b;
  }
  .order .grip {
    cursor: grab;
    touch-action: none;
  }
  .order .row {
    justify-content: flex-start;
    flex: 1;
    min-width: 0;
    color: var(--text);
    min-height: 60px;
  }
  .order .remove {
    padding-inline: 8px;
  }
  .order .remove:hover:enabled {
    color: var(--danger);
  }
  .details {
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .details .quiet {
    align-self: flex-start;
    color: var(--link);
  }
  .details .dep {
    justify-content: space-between;
    border: 0;
    border-bottom: 1px solid var(--border);
    border-radius: 0;
    background: none;
  }
  .dep:disabled {
    opacity: 1;
  }
  .details h2 {
    margin: 0;
  }
  .details p {
    display: flex;
    justify-content: space-between;
  }
  @media (max-width: 1300px) {
    .composition {
      grid-template-columns: 32% minmax(0, 1fr);
      gap: 14px;
      padding-block: 12px;
    }
    .split {
      font-size: 13px;
    }
  }
  @media (min-width: 913px) {
    section {
      border-right: 1px solid var(--border);
      padding-right: 20px;
    }
  }
  @media (max-width: 912px) {
    .composition {
      grid-template-columns: 100%;
      padding-top: 0;
    }
    .rows {
      margin-bottom: 8px;
    }
  }
</style>

<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import Icon from '#lib/ui/Icon.svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { bytes, reachable } from './graph.ts';
  import type { PackDraft } from './draft.svelte.ts';
  import PackItem from './PackItem.svelte';
  import DependencyGraph from './DependencyGraph.svelte';

  let { draft, pick }: { draft: PackDraft; pick: () => void } = $props();
  const { t, formatSize, plural } = useLanguage();
  const mobile = new MediaQuery('(max-width:912px)');
  let query = $state('');
  let mode = $state('manual');
  let expanded = $state(false);
  $effect(() => {
    if (!manual.length && auto.length && mode === 'manual') mode = 'auto';
    else if (!auto.length && manual.length && mode === 'auto') mode = 'manual';
  });
  let menu = $state<number | null>(null);
  let dragged = $state<number | null>(null);
  let target = $state<number | null>(null);
  let list = $state<HTMLElement>();
  let graph = $state<DependencyGraph>();
  let manual = $derived(draft.items.filter((m) => !m.auto_added));
  let auto = $derived(draft.items.filter((m) => m.auto_added));
  let rows = $derived(
    (query.trim() || mode === 'all' ? draft.items : mode === 'manual' ? manual : auto).filter((m) =>
      m.name.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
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
    menu = null;
    expanded = mobile.current;
    const item = draft.byId.get(id);
    if (item && !rows.includes(item)) {
      query = '';
      mode = item.auto_added ? 'auto' : 'manual';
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
    menu = null;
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
  onpointerdown={(e) => {
    if (!(e.target as HTMLElement)?.closest('[data-order]')) menu = null;
  }}
  onkeydown={(e) => {
    if (e.key === 'Escape') {
      menu = null;
      finish();
    }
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
        detail={(active.auto_added ? t('Добавлен автоматически') : t('Выбран вручную')) +
          ' · ' +
          formatSize(active.sizeDirect)}
      />
      <h2>
        {draft.removal !== null ? t('Что изменится при удалении') : t('Зависимости')} ({deps.length})
      </h2>
      {#each deps as dep (dep.id)}
        <button class="dep" disabled={draft.removal !== null} onclick={() => choose(dep.id)}>
          <PackItem
            item={dep}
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
          onclick={() => (draft.removal = active.id)}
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
      {#if mobile.current}<div class="split">
          <strong>{t('Моды')} {draft.items.length}</strong><span class="muted">
            {formatSize(bytes(draft.items))}
          </span>
        </div>{/if}
      <label class="find">
        <Icon name="search" size={17} /><input
          type="search"
          placeholder={t('Найти в составе')}
          aria-label={t('Найти в составе')}
          bind:value={query}
        />
      </label>
      <div class="split">
        <b>{t('Порядок загрузки')}</b>
        <select aria-label={t('Порядок загрузки')} bind:value={mode} disabled={!!query}>
          <option value="manual" disabled={!manual.length}>{t('Вручную')} · {manual.length}</option>
          <option value="auto" disabled={!auto.length}>{t('Автоматически')} · {auto.length}</option>
          <option value="all">{t('Все')} · {draft.items.length}</option>
        </select>
      </div>
      <div class="rows" bind:this={list}>
        {#each rows as item, index (item.id)}
          {@const dependencies = draft.dependencies.get(item.id)?.length ?? 0}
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
              disabled={draft.pending || draft.removal !== null || !!query}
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
              onclick={(e) => {
                if (!e.detail) menu = item.id;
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
              <span>{query ? draft.items.indexOf(item) + 1 : index + 1}</span>
              <PackItem
                {item}
                detail={dependencies
                  ? dependencies +
                    ' ' +
                    plural(dependencies, t('зависимость'), t('зависимости'), t('зависимостей'))
                  : mobile.current
                    ? formatSize(item.sizeDirect)
                    : undefined}
              />
            </button>
            <button
              class="more"
              aria-expanded={menu === item.id}
              aria-label={t('Действия с модом «{0}»', item.name)}
              disabled={draft.pending || draft.removal !== null}
              onclick={() => (menu = menu === item.id ? null : item.id)}
            >
              <Icon name="more" size={17} />
            </button>
            {#if menu === item.id}
              <div class="actions">
                <button
                  aria-label={t('Выше')}
                  title={t('Выше')}
                  disabled={index === 0 || !!query}
                  onclick={() => move(item.id, rows[index - 1]?.id)}
                >
                  <Icon name="arrow-up" />
                </button>
                <button
                  aria-label={t('Ниже')}
                  title={t('Ниже')}
                  disabled={index === rows.length - 1 || !!query}
                  onclick={() => move(item.id, rows[index + 1]?.id)}
                >
                  <Icon name="arrow-down" />
                </button>
                <button
                  class="danger"
                  aria-label={t('Убрать из сборки')}
                  title={t('Убрать из сборки')}
                  disabled={draft.failed}
                  onclick={() => {
                    menu = null;
                    draft.selected = draft.removal = item.id;
                  }}
                >
                  <Icon name="minus" />
                </button>
              </div>
            {/if}
          </div>
        {:else}<p class="muted">{t('Ничего не найдено')}</p>{/each}
      </div>
      {#if mobile.current}<button class="primary" onclick={pick}>
          <Icon name="plus" />{t('Добавить моды')}
        </button>{/if}
    </section>
    {#if !mobile.current}<DependencyGraph bind:this={graph} {active} {draft} {choose} />{/if}
  {/if}
</div>

<style>
  .composition {
    display: grid;
    height: var(--builder-height);
    grid-template-columns: 27% minmax(0, 1fr);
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
    border-right: 1px solid var(--border);
    padding-right: 20px;
  }
  .find {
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
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    padding-block: 12px;
  }
  .split select {
    min-width: 0;
    background: transparent;
    color: var(--link);
    font-size: 14px;
    border: 0;
    padding: 4px;
  }
  option {
    background: var(--surface);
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
    position: relative;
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
    gap: 9px;
    color: var(--text);
    min-height: 48px;
  }
  .row span {
    font-size: 12px;
    color: var(--muted);
    min-width: 14px;
    text-align: right;
  }
  .more {
    margin-left: auto;
  }
  .actions {
    position: absolute;
    right: 28px;
    display: flex;
    gap: 4px;
    background: var(--surface);
    padding: 3px;
    border-radius: 4px;
  }
  .actions button {
    padding: 6px;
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
    section {
      padding-right: 12px;
    }
    .split {
      font-size: 13px;
    }
    .split select {
      font-size: 12px;
    }
  }
  @media (max-width: 912px) {
    .composition {
      grid-template-columns: 100%;
      padding-top: 0;
    }
    section {
      border: 0;
      padding: 0;
    }
    .rows {
      margin-bottom: 8px;
    }
  }
</style>

<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import type { M } from '#lib/api/types.ts';
  import type { PublicConfig } from '#lib/config.ts';
  import Icon from './Icon.svelte';
  import { invalidateAll } from '$app/navigation';
  import { managerClient, checked } from '#lib/api/browser.ts';
  const { t, plural } = useLanguage();
  let {
    config,
    gameId,
    initialTags,
    initialGroups,
    busy = $bindable(false),
  }: {
    config: PublicConfig;
    gameId: number;
    initialTags: M['TagRead'][];
    initialGroups: M['TagGroupRead'][];
    busy?: boolean;
  } = $props();
  let tags = $state<M['TagRead'][]>([]);
  let groups = $state<M['TagGroupRead'][]>([]);
  let newTag = $state('');
  let newGroup = $state('');
  let groupId = $state<number | null>(null);
  let selected = $state<number[]>([]);
  let filter = $state('');
  let message = $state('');
  let createMode = $state<'tag' | 'group' | null>(null);
  let mergeOpen = $state(false);
  let mergeTitle = $state('');
  let mergeGroup = $state<number | null>(null);
  let selectedTags = $derived(tags.filter((tag) => selected.includes(tag.id)));
  function showMerge(node: HTMLDialogElement) {
    node.showModal();
    return { destroy: () => node.close() };
  }
  function openMerge() {
    mergeTitle = selectedTags[0]?.name ?? '';
    mergeGroup = selectedTags[0]?.group?.id ?? null;
    mergeOpen = true;
  }
  let client = $derived(managerClient(config));
  $effect(() => {
    tags = initialTags.map((tag) => ({ ...tag }));
    groups = initialGroups.map((group) => ({ ...group }));
  });
  async function reload() {
    const all: M['TagRead'][] = [];
    let page = 0,
      more = true;
    while (more) {
      const result = checked(
        await client.GET('/tags', {
          params: { query: { game_id: gameId, include: ['group', 'unused'], page_size: 50, page } },
        }),
      );
      if (!result) break;
      all.push(...result.items);
      more = result.pagination.has_next;
      page++;
    }
    const allGroups: M['TagGroupRead'][] = [];
    for (let page = 0; ; page++) {
      const result = checked(
        await client.GET('/tag-groups', {
          params: { query: { game_id: gameId, page_size: 50, page } },
        }),
      );
      if (!result) break;
      allGroups.push(...result.items);
      if (!result.pagination.has_next) break;
    }
    tags = all;
    groups = allGroups;
    selected = selected.filter((id) => tags.some((tag) => tag.id === id));
    if (groupId !== null && !groups.some((group) => group.id === groupId)) groupId = null;
  }
  async function run(action: () => Promise<unknown>) {
    if (busy) return;
    busy = true;
    message = '';
    try {
      await action();
      await invalidateAll();
      await reload();
    } catch (cause) {
      message = cause instanceof Error ? cause.message : t('Ошибка сохранения');
    } finally {
      busy = false;
    }
  }
  async function createTag() {
    if (!newTag.trim()) return;
    await run(async () => {
      checked(
        await client.POST('/tags', {
          body: { game_id: gameId, name: newTag.trim(), group_id: groupId },
        }),
      );
      newTag = '';
      createMode = null;
    });
  }
  async function createGroup() {
    if (!newGroup.trim()) return;
    await run(async () => {
      checked(
        await client.POST('/tag-groups', { body: { game_id: gameId, name: newGroup.trim() } }),
      );
      newGroup = '';
      createMode = null;
    });
  }
  function changeTag(tag: M['TagRead'], changes: M['TagPatch']) {
    return run(async () =>
      checked(
        await client.PATCH('/tags/{tag_id}', {
          params: { path: { tag_id: tag.id } },
          body: changes,
        }),
      ),
    );
  }
  function merge() {
    return run(async () => {
      checked(
        await client.POST('/tags/merge', {
          body: { tags: selected, title: mergeTitle.trim() || null, group_id: mergeGroup },
        }),
      );
      selected = [];
      mergeOpen = false;
    });
  }
  function removeTag(tag: M['TagRead']) {
    if (confirm(t('Удалить тег «{0}»?', tag.name)))
      void run(async () =>
        checked(await client.DELETE('/tags/{tag_id}', { params: { path: { tag_id: tag.id } } })),
      );
  }
</script>

<section class="panel stack">
  <h2>{t('Теги игры')}</h2>
  {#if message}<p class="notice error" role="alert">{message}</p>{/if}
  <fieldset class="tag-controls stack" disabled={busy}>
    <div class="tag-tools">
      <input
        type="search"
        placeholder={t('Поиск тегов')}
        aria-label={t('Поиск тегов')}
        bind:value={filter}
      />
      <button
        onclick={() => (createMode = createMode === 'tag' ? null : 'tag')}
        aria-expanded={createMode === 'tag'}
      >
        <Icon name="plus" size={16} />{t('Тег')}
      </button>
      <button
        onclick={() => (createMode = createMode === 'group' ? null : 'group')}
        aria-expanded={createMode === 'group'}
      >
        <Icon name="plus" size={16} />{t('Группа')}
      </button>
    </div>
    {#if createMode === 'tag'}<div class="form-row create-form">
        <label class="form-field">
          <span>{t('Название тега')}</span><input bind:value={newTag} maxlength="128" />
        </label>
        <label class="form-field">
          <span>{t('Группа')}</span><select bind:value={groupId}>
            <option value={null}>{t('Без группы')}</option>{#each groups as group}<option
                value={group.id}
              >
                {group.name}
              </option>{/each}
          </select>
        </label>
        <button class="primary" onclick={createTag} disabled={busy || !newTag.trim()}>
          {t('Создать')}
        </button>
      </div>{:else if createMode === 'group'}<div class="form-row create-form">
        <label class="form-field">
          <span>{t('Название группы')}</span><input bind:value={newGroup} maxlength="128" />
        </label><button class="primary" onclick={createGroup} disabled={busy || !newGroup.trim()}>
          {t('Создать группу')}
        </button>
      </div>{/if}
    {#if selected.length}<div class="selection-bar">
        <span>{t('Выбрано:')} {selected.length}</span><button onclick={() => (selected = [])}>
          {t('Снять выбор')}
        </button>{#if selected.length > 1}<button class="primary" onclick={openMerge}>
            {t('Объединить')}
          </button>{/if}
      </div>{/if}
    {#each [{ id: 0, name: t('Без группы') }, ...groups] as group (group.id)}
      <details open>
        <summary>
          {group.name}
          <span class="muted">{tags.filter((t) => (t.group?.id ?? 0) === group.id).length}</span>
        </summary>
        {#if group.id}<div class="group-controls">
            <input
              aria-label={t('Название группы')}
              value={group.name}
              onchange={(e) =>
                run(async () =>
                  checked(
                    await client.PATCH('/tag-groups/{group_id}', {
                      params: { path: { group_id: group.id } },
                      body: { name: e.currentTarget.value },
                    }),
                  ),
                )}
            /><button
              disabled={busy}
              onclick={() => {
                if (confirm(t('Удалить группу «{0}»?', group.name)))
                  void run(async () =>
                    checked(
                      await client.DELETE('/tag-groups/{group_id}', {
                        params: { path: { group_id: group.id } },
                      }),
                    ),
                  );
              }}
            >
              {t('Удалить группу')}
            </button>
          </div>{/if}
        {#each tags.filter((t) => (t.group?.id ?? 0) === group.id && t.name
              .toLowerCase()
              .includes(filter.toLowerCase())) as tag (tag.id)}
          <div class="tag-edit">
            <input
              type="checkbox"
              aria-label={t('Выбрать ') + tag.name}
              checked={selected.includes(tag.id)}
              onchange={() =>
                (selected = selected.includes(tag.id)
                  ? selected.filter((id) => id !== tag.id)
                  : [...selected, tag.id])}
            /><input
              aria-label={t('Название тега')}
              value={tag.name}
              onchange={(e) => changeTag(tag, { name: e.currentTarget.value })}
            /><select
              aria-label={t('Группа тега')}
              value={tag.group?.id ?? null}
              onchange={(e) =>
                changeTag(tag, {
                  group_id:
                    e.currentTarget.value === 'null' || !Number(e.currentTarget.value)
                      ? null
                      : Number(e.currentTarget.value),
                })}
            >
              <option value={null}>{t('Без группы')}</option>{#each groups as target}<option
                  value={target.id}
                >
                  {target.name}
                </option>{/each}
            </select><button
              disabled={busy}
              onclick={() => removeTag(tag)}
              aria-label={t('Удалить ') + tag.name}
            >
              ×
            </button>
          </div>
        {/each}
      </details>
    {/each}
    <button onclick={() => run(async () => {})} disabled={busy}>{t('Обновить список')}</button>
  </fieldset>
</section>
{#if mergeOpen}<dialog
    class="merge-dialog"
    use:showMerge
    aria-label={t('Объединение тегов')}
    oncancel={() => (mergeOpen = false)}
  >
    <div class="panel stack">
      <h2>
        {t('Объединить')}
        {selectedTags.length}
        {plural(selectedTags.length, t('тег'), t('тега'), t('тегов'))}?
      </h2>
      <p class="muted">{t('Выбранные теги будут заменены одним.')}</p>
      <div class="merge-tags">
        {#each selectedTags as tag}<span class="tag">{tag.name}</span>{/each}
      </div>
      <label class="form-field">
        <span>{t('Новое название')}</span><input bind:value={mergeTitle} maxlength="128" />
      </label>
      <label class="form-field">
        <span>{t('Группа результата')}</span><select bind:value={mergeGroup}>
          <option value={null}>{t('Без группы')}</option>{#each groups as group}<option
              value={group.id}
            >
              {group.name}
            </option>{/each}
        </select>
      </label>
      <div class="merge-actions">
        <button onclick={() => (mergeOpen = false)} disabled={busy}>{t('Отмена')}</button><button
          class="primary"
          onclick={merge}
          disabled={busy || !mergeTitle.trim()}
        >
          {t('Объединить теги')}
        </button>
      </div>
      {#if message}<p class="error-text" role="alert">{message}</p>{/if}
    </div>
  </dialog>{/if}

<style>
  .tag-tools {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .tag-tools input {
    flex: 1;
    min-width: 110px;
  }
  .tag-tools button {
    flex: none;
  }
  .create-form,
  .selection-bar {
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: 4px;
    background: var(--surface);
  }
  .selection-bar {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .selection-bar span {
    flex: 1 0 max-content;
    white-space: nowrap;
  }
  .merge-dialog {
    background: transparent;
    color: var(--text);
    border: 0;
    width: min(470px, 94%);
    padding: 0;
  }
  .merge-dialog::backdrop {
    background: #0009;
  }
  .merge-tags,
  .merge-actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .merge-actions {
    justify-content: flex-end;
  }

  .tag-controls {
    max-width: 650px;
    border: 0;
    padding: 0;
    min-width: 0;
    margin: 0;
  }
  .tag-edit,
  .group-controls {
    display: flex;
    align-items: center;
    gap: 7px;
    margin: 6px 0;
    padding: 4px;
    border-radius: 4px;
  }
  .tag-edit:hover,
  .tag-edit:focus-within {
    background: var(--card);
  }
  .tag-edit input:not([type='checkbox']) {
    flex: 1;
    min-width: 0;
  }
  .tag-edit select {
    max-width: 38%;
    min-width: 0;
  }
  .tag-edit button {
    padding: 5px 9px;
  }
  .group-controls input {
    min-width: 0;
    flex: 1;
  }
  .group-controls button {
    font-size: 12px;
  }
  @media (max-width: 420px) {
    .tag-edit {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
    }
    .tag-edit input[type='checkbox'] {
      grid-column: 1;
      grid-row: 1;
    }
    .tag-edit:hover,
    .tag-edit:focus-within {
      background: var(--card);
    }
    .tag-edit input:not([type='checkbox']) {
      grid-column: 2;
      grid-row: 1;
      min-width: 0;
      width: 100%;
    }
    .tag-edit select {
      grid-column: 2/-1;
      grid-row: 2;
      max-width: none;
      min-width: 0;
      width: 100%;
    }
    .tag-edit button {
      grid-column: 3;
      grid-row: 1;
    }
  }
  summary {
    cursor: pointer;
    font-weight: 700;
    padding: 5px 0;
  }
</style>

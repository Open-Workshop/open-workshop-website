<script lang="ts">
  import type { M } from '#lib/api/types.ts';
  import type { PublicConfig } from '#lib/config.ts';
  import { invalidateAll } from '$app/navigation';
  import { managerClient, checked } from '#lib/api/browser.ts';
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
      message = cause instanceof Error ? cause.message : 'Ошибка сохранения';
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
    });
  }
  async function createGroup() {
    if (!newGroup.trim()) return;
    await run(async () => {
      checked(
        await client.POST('/tag-groups', { body: { game_id: gameId, name: newGroup.trim() } }),
      );
      newGroup = '';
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
          body: { tags: selected, title: newTag.trim() || null, group_id: groupId },
        }),
      );
      selected = [];
      newTag = '';
    });
  }
  function removeTag(tag: M['TagRead']) {
    if (confirm('Удалить тег «' + tag.name + '»?'))
      void run(async () =>
        checked(await client.DELETE('/tags/{tag_id}', { params: { path: { tag_id: tag.id } } })),
      );
  }
</script>

<section class="panel stack">
  <h2>Теги игры</h2>
  {#if message}<p class="notice error" role="alert">{message}</p>{/if}
  <fieldset class="tag-controls stack" disabled={busy}>
    <div class="form-row">
      <label class="form-field">
        <span>Название тега</span><input bind:value={newTag} maxlength="128" />
      </label><label class="form-field">
        <span>Группа</span><select bind:value={groupId}>
          <option value={null}>Без группы</option>{#each groups as group}<option value={group.id}>
              {group.name}
            </option>{/each}
        </select>
      </label><button class="primary" onclick={createTag} disabled={busy || !newTag.trim()}>
        Создать
      </button>
    </div>
    <div class="form-row">
      <label class="form-field">
        <span>Название группы</span><input bind:value={newGroup} maxlength="128" />
      </label><button onclick={createGroup} disabled={busy || !newGroup.trim()}>
        Создать группу
      </button>
    </div>
    <input type="search" placeholder="Поиск тегов" aria-label="Поиск тегов" bind:value={filter} />
    {#if selected.length > 1}<button onclick={merge} disabled={busy}>
        Объединить выбранные ({selected.length})
      </button>{/if}
    {#each [{ id: 0, name: 'Без группы' }, ...groups] as group (group.id)}
      <details open>
        <summary>
          {group.name}
          <span class="muted">{tags.filter((t) => (t.group?.id ?? 0) === group.id).length}</span>
        </summary>
        {#if group.id}<div class="group-controls">
            <input
              aria-label="Название группы"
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
                if (confirm('Удалить группу «' + group.name + '»?'))
                  void run(async () =>
                    checked(
                      await client.DELETE('/tag-groups/{group_id}', {
                        params: { path: { group_id: group.id } },
                      }),
                    ),
                  );
              }}
            >
              Удалить группу
            </button>
          </div>{/if}
        {#each tags.filter((t) => (t.group?.id ?? 0) === group.id && t.name
              .toLowerCase()
              .includes(filter.toLowerCase())) as tag (tag.id)}
          <div class="tag-edit">
            <input
              type="checkbox"
              aria-label={'Выбрать ' + tag.name}
              checked={selected.includes(tag.id)}
              onchange={() =>
                (selected = selected.includes(tag.id)
                  ? selected.filter((id) => id !== tag.id)
                  : [...selected, tag.id])}
            /><input
              aria-label="Название тега"
              value={tag.name}
              onchange={(e) => changeTag(tag, { name: e.currentTarget.value })}
            /><select
              aria-label="Группа тега"
              value={tag.group?.id ?? null}
              onchange={(e) =>
                changeTag(tag, {
                  group_id:
                    e.currentTarget.value === 'null' || !Number(e.currentTarget.value)
                      ? null
                      : Number(e.currentTarget.value),
                })}
            >
              <option value={null}>Без группы</option>{#each groups as target}<option
                  value={target.id}
                >
                  {target.name}
                </option>{/each}
            </select><button
              disabled={busy}
              onclick={() => removeTag(tag)}
              aria-label={'Удалить ' + tag.name}
            >
              ×
            </button>
          </div>
        {/each}
      </details>
    {/each}
    <button onclick={() => run(async () => {})} disabled={busy}>Обновить список</button>
  </fieldset>
</section>

<style>
  .tag-controls {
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

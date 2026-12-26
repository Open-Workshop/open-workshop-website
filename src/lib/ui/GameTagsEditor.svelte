<script lang="ts">
  import LocalizedNameDialog from './LocalizedNameDialog.svelte';
  import {
    changeNameSource,
    localizedNameDraft,
    type LocalizedNameBody,
  } from './localized-name-draft.ts';
  import { invalidateAll } from '$app/navigation';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { languages, type Language } from '#lib/i18n/locale.ts';
  import { explicitName, originalName, localizedName } from '#lib/tag-groups.ts';
  import { managerClient, checked } from '#lib/api/browser.ts';
  import type { M } from '#lib/api/types.ts';
  import type { PublicConfig } from '#lib/config.ts';
  import Icon from './Icon.svelte';
  import LocalizedNamesTable from './LocalizedNamesTable.svelte';

  type Tag = M['TagRead'];
  type Group = M['TagGroupRead'];
  type Kind = 'tag' | 'group';
  const { t, current } = useLanguage();
  let {
    config,
    gameId,
    initialTags: tags,
    initialGroups: groups,
    busy = $bindable(false),
  }: {
    config: PublicConfig;
    gameId: number;
    initialTags: Tag[];
    initialGroups: Group[];
    busy?: boolean;
  } = $props();

  let client = $derived(managerClient(config));
  let selected = $state<number[]>([]);
  let filter = $state('');
  let missing = $state(false);
  let selectedTags = $derived(tags.filter((tag) => selected.includes(tag.id)));
  const normalize = (text: string) =>
    text.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
  const search = $derived(normalize(filter));
  function visible(item: Group) {
    if (missing && languages.every((code) => explicitName(item, code))) return false;
    return [originalName(item), ...Object.values(item.translations ?? {})].some((text) =>
      normalize(text).includes(search),
    );
  }
  let visibleGroups = $derived(groups.filter(visible));
  let sections = $derived.by(() => {
    const byId = new Map<number, Tag[]>();
    for (const tag of tags) {
      if (!visible(tag)) continue;
      const key = tag.group?.id ?? 0;
      if (!byId.has(key)) byId.set(key, []);
      byId.get(key)!.push(tag);
    }
    const names = new Map(groups.map((g) => [g.id, localizedName(g, current())]));
    return [...byId]
      .map(([id, items]) => ({
        id,
        items,
        title: names.get(id) ?? t('Без группы'),
      }))
      .sort((a, b) => (!a.id ? -1 : !b.id ? 1 : a.title.localeCompare(b.title)));
  });

  let dialogOpen = $state(false);
  let focusLanguage = $state<Language>();
  let editing = $state<Group>();
  let kind = $state<Kind>('tag');
  let merging = $state(false);
  let draft = $state(localizedNameDraft(undefined, 'all'));
  let groupId = $state<number | null>(null);
  let message = $state('');
  let conflict = $state<Tag>();
  let title = $derived(
    merging ? t('Объединение тегов') : kind === 'tag' ? t('Название тега') : t('Название группы'),
  );
  let alternatives = $derived.by(() => {
    const options = { ru: new Set<string>(), en: new Set<string>(), zh: new Set<string>() };
    if (merging)
      for (const item of selectedTags) {
        if (item.language === 'all') continue;
        for (const code of languages) {
          const value = explicitName(item, code);
          if (value) options[code].add(value);
        }
      }
    return { ru: [...options.ru], en: [...options.en], zh: [...options.zh] };
  });
  let hasTranslations = $derived(
    (merging ? selectedTags : [editing]).some(
      (item) => item && Object.keys(item.translations ?? {}).length > 0,
    ),
  );
  function open(type: Kind, item?: Tag, focus?: Language, merge = false) {
    kind = type;
    editing = item;
    merging = merge;
    message = '';
    conflict = undefined;
    groupId = item?.group?.id ?? null;
    let source = item?.language ?? current();
    if (merge && source === 'all')
      source = selectedTags.find((v) => v.language !== 'all')?.language ?? 'all';
    draft = localizedNameDraft(item, source, alternatives);
    focusLanguage = focus;
    dialogOpen = true;
  }
  function mergeConflict() {
    if (!editing || !conflict) return;
    selected = [editing.id, conflict.id];
    merging = true;
    message = '';
    conflict = undefined;
    if (draft.source === 'all') {
      const language = selectedTags.find((v) => v.language !== 'all')?.language;
      if (language && language !== 'all') changeNameSource(draft, language);
    }
    for (const code of languages)
      if (!draft.values[code]) draft.values[code] = alternatives[code][0] ?? '';
  }
  function showError(error: unknown) {
    const problem =
      error instanceof Error ? (error.cause as M['ProblemDetails'] | undefined) : undefined;
    const context = problem?.context;
    if (problem?.code === 'TAG_NAME_CONFLICT' && context) {
      const match = context.tag_id
        ? tags.find((v) => v.id === context.tag_id)
        : groups.find((v) => v.id === context.group_id);
      const label = match ? originalName(match) : String(context.text);
      message = context.tag_id
        ? t('Такое название уже есть у тега «{0}» (#{1}).', label, Number(context.tag_id))
        : t('Такое название уже есть у группы «{0}» (#{1}).', label, Number(context.group_id));
      if (kind === 'tag' && !merging && editing && context.tag_id) conflict = match;
    } else if (problem?.code === 'TAG_GROUP_NOT_EMPTY') {
      message = t('Сначала перенесите теги из этой группы.');
    } else message = error instanceof Error ? error.message : t('Ошибка сохранения');
  }
  async function run(action: () => Promise<unknown>) {
    if (busy) return;
    busy = true;
    message = '';
    conflict = undefined;
    try {
      await action();
      dialogOpen = false;
      await invalidateAll();
      selected = selected.filter((id) => tags.some((v) => v.id === id));
    } catch (error) {
      showError(error);
    } finally {
      busy = false;
    }
  }
  function save(body: LocalizedNameBody) {
    const { name, ...names } = body;
    const id = editing?.id;
    return run(async () => {
      if (merging) {
        checked(
          await client.POST('/tags/merge', {
            body: { tags: selected, title: name, group_id: groupId, ...names },
          }),
        );
        selected = [];
      } else if (kind === 'tag') {
        if (id)
          checked(
            await client.PATCH('/tags/{tag_id}', {
              params: { path: { tag_id: id } },
              body: { ...body, group_id: groupId },
            }),
          );
        else
          checked(
            await client.POST('/tags', { body: { ...body, game_id: gameId, group_id: groupId } }),
          );
      } else if (id)
        checked(
          await client.PATCH('/tag-groups/{group_id}', {
            params: { path: { group_id: id } },
            body,
          }),
        );
      else checked(await client.POST('/tag-groups', { body: { ...body, game_id: gameId } }));
    });
  }
  function remove() {
    if (!editing) return;
    const id = editing.id;
    if (
      !confirm(
        kind === 'tag'
          ? t('Удалить тег «{0}»?', originalName(editing))
          : t('Удалить группу «{0}»?', originalName(editing)),
      )
    )
      return;
    return run(async () =>
      kind === 'tag'
        ? checked(await client.DELETE('/tags/{tag_id}', { params: { path: { tag_id: id } } }))
        : checked(
            await client.DELETE('/tag-groups/{group_id}', { params: { path: { group_id: id } } }),
          ),
    );
  }
</script>

<section class="stack tag-editor">
  <h2>{t('Теги игры')}</h2>
  <fieldset disabled={busy} class="stack">
    <div class="tools">
      <input
        type="search"
        placeholder={t('Поиск тегов')}
        aria-label={t('Поиск тегов')}
        bind:value={filter}
      />
      <label><input type="checkbox" bind:checked={missing} />{t('Без перевода')}</label>
      <button type="button" onclick={() => open('tag')}>
        <Icon name="plus" size={16} />{t('Тег')}
      </button>
      <button type="button" onclick={() => open('group')}>
        <Icon name="plus" size={16} />{t('Группа')}
      </button>
    </div>
    {#if selected.length}
      <div class="selection">
        {t('Выбрано:')}
        {selected.length}
        <button type="button" onclick={() => (selected = [])}>{t('Снять выбор')}</button>
        {#if selected.length > 1}<button
            type="button"
            class="primary"
            onclick={() => open('tag', selectedTags[0], undefined, true)}
          >
            {t('Объединить')}
          </button>{/if}
      </div>
    {/if}
    {#if visibleGroups.length}
      <details open>
        <summary>{t('Группы тегов')} <small>{visibleGroups.length}</small></summary>
        <LocalizedNamesTable
          label={t('Группа')}
          items={visibleGroups}
          onEdit={(item, code) => open('group', item, code)}
        />
      </details>
    {/if}
    {#each sections as section (section.id)}
      <details open>
        <summary>{section.title} <small>{section.items.length}</small></summary>
        <LocalizedNamesTable
          label={t('Тег')}
          items={section.items}
          selectable
          bind:selected
          onEdit={(item, code) => open('tag', item, code)}
        />
      </details>
    {/each}
    {#if !sections.length && !visibleGroups.length}<p class="muted">
        {t('Ничего не найдено')}
      </p>{/if}
  </fieldset>
</section>

{#if dialogOpen}
  <LocalizedNameDialog
    bind:draft
    {title}
    item={editing}
    id={merging ? undefined : editing?.id}
    {focusLanguage}
    {busy}
    merge={merging}
    {hasTranslations}
    {alternatives}
    {message}
    submitLabel={merging ? t('Объединить теги') : editing ? t('Сохранить') : t('Создать')}
    sharedNameLabel={merging ? t('Новое название') : title}
    onSourceChange={() => {
      message = '';
      conflict = undefined;
    }}
    onClose={() => (dialogOpen = false)}
    onSave={save}
    onDelete={editing && !merging ? remove : undefined}
  >
    {#snippet introduction()}
      {#if merging}
        <div class="selection">
          {#each selectedTags as item}<span class="tag">{originalName(item)}</span>{/each}
        </div>
        <small>
          {t('Выбранные теги будут заменены одним.')}
          {t('Проверьте переводы перед объединением.')}
        </small>
      {/if}
    {/snippet}
    {#snippet fields()}
      {#if kind === 'tag'}
        <label class="form-field">
          {merging ? t('Группа результата') : t('Группа тега')}
          <select bind:value={groupId}>
            <option value={null}>{t('Без группы')}</option>
            {#each groups as group}<option value={group.id}>
                {localizedName(group, current())}
              </option>{/each}
          </select>
        </label>
      {/if}
    {/snippet}
    {#snippet errorAction()}
      {#if conflict && editing}<button type="button" onclick={mergeConflict}>
          {t('Объединить теги')}
        </button>{/if}
    {/snippet}
  </LocalizedNameDialog>
{/if}

<style>
  .tag-editor {
    container-type: inline-size;
    max-width: 990px;
  }
  h2 {
    margin: 0;
  }
  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
    min-width: 0;
  }
  .tools,
  .selection,
  .tools label {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .tools,
  .selection {
    flex-wrap: wrap;
  }
  .tools input[type='search'] {
    flex: 1;
    min-width: 165px;
  }
  .tools label {
    padding: 6px;
    cursor: pointer;
  }
  .tools button {
    color: var(--link);
  }
  summary {
    cursor: pointer;
    font-weight: 700;
    padding: 6px 0 12px;
  }
  small {
    color: var(--muted);
    font-weight: 400;
  }
  summary small {
    margin-inline-start: 5px;
  }
  @container (max-width:620px) {
    .tools input[type='search'] {
      flex-basis: 100%;
    }
    .tools label {
      padding-inline: 0;
      margin-right: auto;
    }
    .tools button {
      padding: 8px;
    }
  }
</style>

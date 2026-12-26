<script lang="ts">
  import { tick } from 'svelte';
  import { invalidateAll } from '$app/navigation';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { languageName, languages, type Language } from '#lib/i18n/locale.ts';
  import { explicitName, originalName, localizedName } from '#lib/tag-groups.ts';
  import { managerClient, checked } from '#lib/api/browser.ts';
  import type { M } from '#lib/api/types.ts';
  import type { PublicConfig } from '#lib/config.ts';
  import Icon from './Icon.svelte';
  import LanguageFlag from './LanguageFlag.svelte';

  type Tag = M['TagRead'];
  type Group = M['TagGroupRead'];
  type Kind = 'tag' | 'group';
  type Source = Language | 'all';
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

  let dialog: HTMLDialogElement;
  let editing = $state<Group>();
  let kind = $state<Kind>('tag');
  let merging = $state(false);
  let source = $state<Source>('all');
  let values = $state({ ru: '', en: '', zh: '', all: '' });
  let groupId = $state<number | null>(null);
  let message = $state('');
  let conflict = $state<Tag>();
  let title = $derived(
    merging ? t('Объединение тегов') : kind === 'tag' ? t('Название тега') : t('Название группы'),
  );
  let name = $derived(values[source].trim());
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
    return options;
  });
  let clears = $derived(
    source === 'all' &&
      (merging ? selectedTags : [editing]).some(
        (item) => item && Object.keys(item.translations ?? {}).length > 0,
      ),
  );
  async function open(type: Kind, item?: Tag, focus?: Language, merge = false) {
    kind = type;
    editing = item;
    merging = merge;
    message = '';
    conflict = undefined;
    groupId = item?.group?.id ?? null;
    source = item?.language ?? current();
    if (merge && source === 'all')
      source = selectedTags.find((v) => v.language !== 'all')?.language ?? 'all';
    values = { ru: '', en: '', zh: '', all: '' };
    if (item) {
      values.all = originalName(item);
      for (const code of languages) {
        values[code] =
          (item.language === 'all' ? undefined : explicitName(item, code)) ??
          [...alternatives[code]][0] ??
          '';
      }
      if (!values[source]) values[source] = originalName(item);
    }
    await tick();
    if (!dialog.open) dialog.showModal();
    dialog
      .querySelector<HTMLInputElement>(
        '[data-lang="' + (source === 'all' ? source : (focus ?? source)) + '"]',
      )
      ?.focus();
  }
  function mergeConflict() {
    if (!editing || !conflict) return;
    selected = [editing.id, conflict.id];
    merging = true;
    message = '';
    conflict = undefined;
    if (source === 'all') {
      const language = selectedTags.find((v) => v.language !== 'all')?.language;
      if (language && language !== 'all') changeSource(language);
    }
    for (const code of languages) {
      if (!values[code]) values[code] = [...alternatives[code]][0] ?? '';
    }
  }
  function changeSource(next: Source) {
    if (!values[next] && (next === 'all' || source === 'all')) values[next] = values[source];
    source = next;
    message = '';
    conflict = undefined;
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
      dialog.close();
      await invalidateAll();
      selected = selected.filter((id) => tags.some((v) => v.id === id));
    } catch (error) {
      showError(error);
    } finally {
      busy = false;
    }
  }
  function save() {
    if (!name || busy) return;
    const translations: Record<string, string | null> = {};
    if (source !== 'all')
      for (const code of languages) {
        if (code === source) continue;
        const value = values[code].trim() || null;
        const previous = editing && editing.language !== 'all' ? explicitName(editing, code) : null;
        if (merging || (editing && editing.language !== source) || value !== (previous || null))
          translations[code] = value;
      }
    const names = { language: source, translations };
    const body = { name, ...names };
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

{#snippet table(type: Kind, items: Group[])}
  <div class="matrix">
    <div class="line heading">
      <span>{type === 'tag' ? t('Тег') : t('Группа')}</span>
      {#each languages as code}<span><LanguageFlag {code} />{languageName[code]}</span>{/each}
    </div>
    {#each items as item (item.id)}
      <div class="line" class:chosen={type === 'tag' && selected.includes(item.id)}>
        <div class="identity">
          {#if type === 'tag'}
            <input
              type="checkbox"
              aria-label={t('Выбрать ') + originalName(item)}
              bind:group={selected}
              value={item.id}
            />
          {/if}
          <button
            type="button"
            class="ident"
            onclick={() => open(type, item)}
            aria-label={t('Изменить') + ' ' + originalName(item)}
          >
            <Icon name="edit" size={15} />#{item.id}
          </button>
        </div>
        {#if item.language === 'all'}
          <button type="button" class="common" onclick={() => open(type, item)}>
            <bdi>{originalName(item)}</bdi><small>
              <Icon name="globe" size={14} />{t('Общее для всех языков')}
            </small>
          </button>
        {:else}
          {#each languages as code}
            {@const value = explicitName(item, code)}
            <button
              type="button"
              class="cell"
              class:empty={!value}
              onclick={() => open(type, item, code)}
              aria-label={languageName[code] +
                ' · ' +
                (value || t('Добавить перевод')) +
                ' · #' +
                item.id}
            >
              <span class="compact"><LanguageFlag {code} width={18} /></span>
              {#if value}<bdi>{value}</bdi>{:else}<Icon name="plus" size={16} />{/if}
            </button>
          {/each}
        {/if}
      </div>
    {/each}
  </div>
{/snippet}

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
        {@render table('group', visibleGroups)}
      </details>
    {/if}
    {#each sections as section (section.id)}
      <details open>
        <summary>{section.title} <small>{section.items.length}</small></summary>
        {@render table('tag', section.items)}
      </details>
    {/each}
    {#if !sections.length && !visibleGroups.length}<p class="muted">
        {t('Ничего не найдено')}
      </p>{/if}
  </fieldset>
</section>

<dialog
  bind:this={dialog}
  aria-label={title}
  oncancel={(event) => {
    if (busy) event.preventDefault();
  }}
>
  <form
    class="stack"
    onsubmit={(e) => {
      e.preventDefault();
      void save();
    }}
  >
    <header>
      <h2>
        {title}{#if editing && !merging}
          <small>#{editing.id}</small>{/if}
      </h2>
      <button
        type="button"
        aria-label={t('Закрыть')}
        disabled={busy}
        onclick={() => dialog.close()}
      >
        <Icon name="close" />
      </button>
    </header>
    {#if merging}
      <div class="selection">
        {#each selectedTags as item}<span class="tag">{originalName(item)}</span>{/each}
      </div>
      <small>
        {t('Выбранные теги будут заменены одним.')}
        {t('Проверьте переводы перед объединением.')}
      </small>
    {/if}
    <fieldset class="stack" disabled={busy}>
      <div class="selectors">
        <label class="form-field">
          {t('Язык оригинала')}
          <select
            value={source}
            onchange={(event) => changeSource(event.currentTarget.value as Source)}
          >
            {#each languages as code}<option value={code}>{languageName[code]}</option>{/each}
            <option value="all">{t('Общее для всех языков')}</option>
          </select>
        </label>
        {#if kind === 'tag'}<label class="form-field">
            {merging ? t('Группа результата') : t('Группа тега')}
            <select bind:value={groupId}>
              <option value={null}>{t('Без группы')}</option>
              {#each groups as group}<option value={group.id}>
                  {localizedName(group, current())}
                </option>{/each}
            </select>
          </label>{/if}
      </div>
      {#if source === 'all'}
        <label class="form-field">
          {merging ? t('Новое название') : title}
          <input required data-lang="all" maxlength="128" bind:value={values.all} />
        </label>
        {#if clears}<p class="notice error">{t('При сохранении переводы будут удалены.')}</p>{/if}
      {:else}
        {#each languages as code}
          <label class="lang-field">
            <span><LanguageFlag {code} />{languageName[code]}{source === code ? ' *' : ''}</span>
            <input
              data-lang={code}
              required={code === source}
              aria-label={source === code
                ? merging
                  ? t('Новое название')
                  : title
                : languageName[code]}
              bind:value={values[code]}
              maxlength="128"
              placeholder={source === code ? '' : t('Добавить перевод')}
            />
          </label>
          {#if merging && alternatives[code].size > 1}
            <div class="selection">
              {#each [...alternatives[code]] as value}<button
                  type="button"
                  onclick={() => (values[code] = value)}
                >
                  {value}
                </button>{/each}
            </div>
          {/if}
        {/each}
      {/if}
      {#if message}
        <div class="notice error" role="alert">
          {message}
          {#if conflict && editing}<button type="button" onclick={mergeConflict}>
              {t('Объединить теги')}
            </button>{/if}
        </div>
      {/if}
      <footer>
        {#if editing && !merging}<button type="button" class="danger" onclick={remove}>
            <Icon name="trash" size={16} />{t('Удалить')}
          </button>{/if}
        <button type="button" onclick={() => dialog.close()}>{t('Отмена')}</button>
        <button class="primary" type="submit" disabled={!name || busy}>
          {merging ? t('Объединить теги') : editing ? t('Сохранить') : t('Создать')}
        </button>
      </footer>
    </fieldset>
  </form>
</dialog>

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
  header,
  footer,
  .identity,
  .heading span,
  .lang-field span,
  .tools label,
  .common small {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .tools,
  .selection,
  footer {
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
  .matrix {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 5px;
  }
  .line {
    display: grid;
    grid-template-columns: 125px repeat(3, minmax(0, 1fr));
    align-items: stretch;
    border-top: 1px solid var(--line);
    padding: 4px;
  }
  .line.heading {
    border: 0;
    background: var(--card);
    color: var(--muted);
    font-size: 14px;
  }
  .line.chosen {
    background: color-mix(in srgb, var(--link) 8%, var(--surface));
  }
  .heading span,
  .identity {
    padding: 6px 10px;
  }
  .identity {
    padding-block: 0;
    gap: 4px;
  }
  .matrix button {
    border: 0;
    text-align: left;
    justify-content: start;
    padding: 9px 10px;
    background: transparent;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .matrix button:hover {
    background: var(--control);
    color: var(--link-hover);
  }
  .matrix button.empty,
  .matrix .ident {
    color: var(--link);
  }
  .matrix .ident {
    font-size: 14px;
    padding-inline: 5px;
  }
  .common {
    grid-column: span 3;
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }
  .compact {
    display: none;
  }
  dialog {
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 8px;
    width: min(535px, 95vw);
    max-height: 92dvh;
    padding: 20px;
    overscroll-behavior: contain;
  }
  dialog::backdrop {
    background: #000a;
  }
  header {
    justify-content: space-between;
  }
  header small {
    margin-inline-start: 8px;
  }
  header button {
    padding: 7px;
  }
  .selectors {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(185px, 100%), 1fr));
    gap: 10px;
  }
  .form-field,
  select,
  input {
    min-width: 0;
  }
  .lang-field {
    display: grid;
    grid-template-columns: 120px minmax(0, 1fr);
    align-items: center;
    gap: 6px;
  }
  footer {
    justify-content: flex-end;
    padding-top: 6px;
  }
  footer .danger {
    margin-right: auto;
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
    .line {
      grid-template-columns: 1fr;
      padding: 6px;
    }
    .line.heading {
      display: none;
    }
    .line:nth-child(2) {
      border-top: 0;
    }
    .identity {
      padding-inline: 8px;
    }
    .compact {
      display: flex;
    }
    .matrix button.cell {
      gap: 12px;
    }
    .common {
      grid-column: auto;
    }
  }
  @media (max-width: 490px) {
    dialog {
      padding: 14px;
    }
    .lang-field {
      grid-template-columns: 1fr;
    }
    footer button {
      padding-inline: 7px;
    }
  }
</style>

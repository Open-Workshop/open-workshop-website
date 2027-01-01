<script lang="ts">
  import { archiveSuffix, validArchiveStem } from '#lib/archive.ts';
  import { uploadStage, workStage } from '#lib/api/upload-progress.ts';
  import RelatedIcon from './RelatedIcon.svelte';
  import UploadResume from './UploadResume.svelte';
  import type { M } from '#lib/api/types.ts';
  import type { Related } from './files.ts';

  import { onMount } from 'svelte';
  import type { PublicConfig } from '#lib/config.ts';
  import type { Mod } from '#lib/api/types.ts';
  import { managerClient } from '#lib/api/browser.ts';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { localizedName } from '#lib/tag-groups.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import FilePicker from '#lib/ui/FilePicker.svelte';
  import Dialog from './Dialog.svelte';
  import BuildSizes from './BuildSizes.svelte';
  import BuildActions from './BuildActions.svelte';
  import FileCard from './FileCard.svelte';
  import { localFile, labels, relatedMods, type Rule } from './files.ts';
  import { buildFilename, type BuildDraft, type Group, type Row } from './editor.svelte.ts';
  import Tags from './Tags.svelte';
  import RuleDialog from './RuleDialog.svelte';
  let {
    config,
    draft,
    mod,
    gameName,
    canLink,
    canTag,
    canDelete,
    canViewSizes,
    busy,
  }: {
    config: PublicConfig;
    draft: BuildDraft;
    mod: Mod;
    gameName?: string;
    canLink: boolean;
    canTag: boolean;
    canDelete: boolean;
    canViewSizes: boolean;
    busy: boolean;
  } = $props();
  const { t, current, plural, dateLabel, formatSize } = useLanguage();
  let error = $state('');
  let mode = $state<'new' | 'append' | 'replace'>();
  let destination = $state<Group>();
  let version = $state('');
  let position = $state(0);
  let file = $state<File | null>(null);

  let row = $derived(draft.file);
  let stem = $state<string>();
  const suffix = $derived(archiveSuffix(row?.original?.filename ?? ''));
  function selectStem(input: HTMLInputElement) {
    requestAnimationFrame(() => {
      if (input.isConnected) {
        input.focus();
        input.select();
      }
    });
  }
  let group = $derived(draft.group);
  let statusError = $state(false);
  const transfers = $derived(draft.uploads.filter((u) => u.build_id === row?.key));
  function publicationLabel(file: Row) {
    if (file.action === 'delete') return t('Будет удалён');
    if (file.action === 'withdraw') return t('Будет снят с публикации');
    if (file.original?.status === 'withdrawn')
      return file.action === 'publish' ? t('Будет опубликован') : t('Снят с публикации');
  }
  function statusLabel(upload?: M['BuildUploadRead']) {
    if (statusError) return uploadStage('unavailable', t);
    return upload?.work ? workStage(upload.work, t) : uploadStage(upload?.state, t);
  }
  $effect(() => {
    if (!draft.ready || busy) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        await draft.refreshUploads(config, mod.id, controller.signal);
        if (controller.signal.aborted) return;
        statusError = false;
        if (
          !draft.uploads.some((u) =>
            [
              'receiving',
              'recovering',
              'queued',
              'processing',
              'finalizing',
              'unavailable',
            ].includes(u.state),
          )
        ) {
          const deadlines = draft.uploads.flatMap((u) =>
            u.resume_seconds == null ? [] : [u.resume_seconds],
          );
          if (deadlines.length)
            timer = setTimeout(refresh, Math.max(1, Math.min(...deadlines)) * 1000);
          return;
        }
      } catch {
        if (controller.signal.aborted) return;
        statusError = true;
      }
      timer = setTimeout(refresh, 4000);
    }
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  });
  let editing = $state<number>();
  let hidden = $derived(row?.original?.relations.some((r) => !('target_mod_id' in r)));
  const locked = $derived(busy || row?.action === 'withdraw' || row?.action === 'delete');
  const replaceable = $derived(
    row?.original?.status === 'published' || row?.original?.status === 'withdrawn',
  );
  let related = $state.raw(new Map<number, Related>());

  let ruleLimit = $state(50);
  $effect(() => {
    void row?.key;
    ruleLimit = 50;
  });
  let shown = $derived(row?.rules.slice(0, ruleLimit) ?? []);
  let warnings = $derived(
    new Set(
      row?.original?.relations.flatMap((r) =>
        'target_mod_id' in r && r.warning ? [r.target_mod_id] : [],
      ),
    ),
  );
  let targetIds = $derived([...new Set(shown.map((r) => r.target_mod_id))]);
  let visible = $derived(
    draft.groups.filter(
      (g) => g.original?.version_order != null || g.files.some((f) => f.action === 'publish'),
    ),
  );
  let duplicate = $derived(
    draft.groups.some((g) => g.name.toLowerCase() === version.trim().toLowerCase()),
  );
  onMount(() => {
    const controller = new AbortController();
    draft.init(config, mod.id, mod.game_id!, controller.signal).catch((e) => (error = e.message));
    return () => controller.abort();
  });
  $effect(() => {
    const ids = targetIds,
      controller = new AbortController(),
      client = managerClient(config);
    void relatedMods(client, ids, controller.signal)
      .then((m) => {
        if (!controller.signal.aborted) related = m;
      })
      .catch(() => {});
    return () => controller.abort();
  });
  function open(action: typeof mode, selected?: Group) {
    mode = action;
    destination = selected;
    file = null;
    version = '';
    position = 0;
  }
  function apply() {
    if (!file) return;
    if (mode === 'replace' && row) row.local = localFile(file);
    else
      draft.append(
        file,
        [],
        position ? draft.groups.indexOf(visible[position - 1]) + 1 : 0,
        version.trim(),
        destination,
      );
    mode = undefined;
  }
  function kind(r: Rule) {
    switch (r.kind) {
      case 'required':
        return t('Обязательно');
      case 'optional':
        return t('По желанию');
      case 'unstable':
        return t('Нестабильно');
      case 'conflict':
        return t('Конфликт');
    }
  }
</script>

{#if error}<p class="notice error">{error}</p>{:else if !draft.ready}<p>{t('Загрузка…')}</p>{:else}
  <div class="versions">
    <section>
      <div class="line">
        <h2>{t('Версии и билды')}</h2>
        <button disabled={busy} onclick={() => open('new')}>
          <Icon name="plus" />{t('Новая версия')}
        </button>
      </div>
      {#if canViewSizes}
        <BuildSizes {config} modId={mod.id} revision={draft.uploads.map((u) => u.id).join(',')} />
      {/if}
      {#each draft.groups as g (g.key)}
        <details bind:open={g.expanded}>
          <summary>
            <Icon name="summary" size={17} />
            <b>{g.name}</b>
            <small>
              {g.files.length}
              {plural(g.files.length, t('файл'), t('файла'), t('файлов'))}
            </small>
            {#if g.original?.status !== 'withdrawn'}<button
                disabled={busy}
                onclick={(e) => {
                  e.preventDefault();
                  open('append', g);
                }}
              >
                <Icon name="upload" />{t('Билд')}
              </button>{/if}
          </summary>
          {#each g.files as f (f.key)}
            {@const status = publicationLabel(f)}
            {@const pending = draft.uploads.find((u) => u.build_id === f.key)}
            {@const size = f.local?.file.size ?? pending?.total ?? f.original?.size_direct}

            <button
              class="file"
              aria-pressed={row?.key === f.key}
              onclick={() => draft.select(f.key)}
            >
              <Icon name="archive" />
              <span>
                <b>{buildFilename(f)}</b><small>
                  {#if f.local?.accepted && !f.local.id}{t('Файл принят')} ·
                  {:else if f.local && !f.local.id && !busy}<span class="pending">
                      {f.local.resume?.bytes
                        ? t('Загрузка продолжится при сохранении')
                        : t('Загрузится при сохранении')}
                    </span> ·
                  {:else if busy && f.local}{f.local.id ? t('Завершено') : t('Сохранение…')} ·
                  {:else if f.original?.status === 'staging' || pending}{statusLabel(pending)}{size
                      ? ' · '
                      : ''}
                  {:else if status}<span class:warn={f.action === 'delete'}>{status}</span> ·
                  {:else if f.original?.status !== 'published'}{t('Черновик')} ·
                  {/if}
                  {[
                    ...draft.tags
                      .filter((x) => f.tags.includes(x.id))
                      .map((tag) => localizedName(tag, current())),
                    ...(size
                      ? [
                          pending?.bytes && !pending.work && !f.local
                            ? formatSize(pending.bytes) + ' / ' + formatSize(size)
                            : formatSize(size),
                        ]
                      : []),
                  ].join('  ·  ')}
                </small>
              </span>
            </button>
          {/each}
        </details>
      {:else}<p>{t('Пока нет версий')}</p>{/each}
    </section>
    {#if row && group}
      {@const status = publicationLabel(row)}
      <section class="detail">
        <div class="line">
          <div>
            <div class="filename">
              <h2>
                {row.local?.resume ? row.original?.filename : buildFilename(row)}
              </h2>
              {#if row.original && row.original.status !== 'staging' && suffix && !row.local && !transfers.length && row.action !== 'withdraw' && row.action !== 'delete'}
                <button
                  type="button"
                  class="pencil"
                  disabled={locked}
                  aria-label={t('Переименовать файл')}
                  title={t('Переименовать файл')}
                  onclick={() => {
                    if (row?.original)
                      stem = (row.rename ?? row.original.filename).slice(0, -suffix.length);
                  }}
                >
                  <Icon name="edit" size={17} />
                </button>
              {/if}
            </div>
            <small>
              {t('Версия')}
              {group.name}{#if !transfers.length || replaceable}
                {@const size = row.local?.resume
                  ? row.original?.size_direct
                  : (row.local?.file.size ?? row.original?.size_direct)}
                {#if size}{' · '}{formatSize(size)}{/if}
              {/if}
            </small>
          </div>
          {#if status}
            <span class="publication" class:warn={row.action === 'delete'}>
              <Icon
                name={row.action === 'delete'
                  ? 'trash'
                  : row.action === 'publish'
                    ? 'check'
                    : 'eye-off'}
                size={16}
              />{status}
            </span>
          {/if}
          {#if replaceable && !row.action && !row.local?.resume && !transfers.length}
            {#if row.local}<button
                disabled={busy || !!row.local.accepted || !!row.local.id}
                onclick={() => {
                  if (row) row.local = undefined;
                }}
              >
                {t('Отменить замену')}
              </button>
            {:else}<button disabled={locked} onclick={() => open('replace')}>
                <Icon name="retry" />{t('Заменить файл')}
              </button>{/if}
          {:else if !row.original}<button
              disabled={busy || !!row.local?.accepted || !!row.local?.id}
              onclick={() => row && draft.remove(row)}
            >
              <Icon name="trash" />{t('Убрать')}
            </button>{/if}
        </div>
        {#if !busy}
          {#each transfers as transfer (transfer.id)}
            <UploadResume
              {row}
              upload={transfer}
              progressAt={draft.progressAt}
              label={statusLabel(transfer)}
              {statusError}
              onCancel={() => draft.cancelUpload(config, transfer)}
            />
          {:else}
            {#if row.original?.status === 'staging'}<p>{statusLabel()}</p>{/if}
          {/each}
        {/if}
        {#if row.original?.published_at}<div class="dates">
            <div>
              <small>{t('Первая публикация')}</small>{dateLabel(row.original.published_at).split(
                ' · ',
              )[0]}
            </div>
            {#if row.original.file_replaced_at}<div>
                <small>{t('Файл заменён')}</small>{dateLabel(row.original.file_replaced_at).split(
                  ' · ',
                )[0]}
              </div>{/if}
          </div>
        {:else if !locked && row.original?.status !== 'staging'}<label class="inline">
            <input
              type="checkbox"
              disabled={busy}
              checked={row.action === 'publish'}
              onchange={(event) => {
                if (row) row.action = event.currentTarget.checked ? 'publish' : undefined;
              }}
            />{t('Опубликовать при сохранении')}
          </label>{/if}
        <div class="area">
          <h3>{t('Теги билда')}</h3>
          <Tags
            tags={draft.tags}
            bind:ids={row.tags}
            disabled={locked || !canTag}
            label={t('Добавить тег')}
          />
        </div>
        <div class="line">
          <h3>{t('Зависимости и конфликты')}</h3>
          {#if canLink && !locked}<button onclick={() => (editing = -1)}>
              <Icon name="plus" />{t('Добавить связь')}
            </button>{/if}
        </div>
        {#if hidden}<p>{t('Часть связей недоступна. Редактирование списка ограничено.')}</p>{/if}
        {#each shown as rule, i}
          <div class="rule">
            <RelatedIcon
              logo={related.get(rule.target_mod_id)?.logo}
              conflict={rule.kind === 'conflict'}
            />
            <div>
              <b>{related.get(rule.target_mod_id)?.name ?? t('Связанный мод')}</b>
              <small>{labels(rule, draft.tags, current(), t) || t('Все версии')}</small>
              {#if warnings.has(rule.target_mod_id)}<small class="warn">
                  {t('Ссылка на закрытый мод')}
                </small>{/if}
            </div>
            <span class={rule.kind}>{kind(rule)}</span>
            {#if canLink && !locked}<button
                aria-label={t('Редактировать')}
                onclick={() => (editing = i)}
              >
                <Icon name="edit" />
              </button>{/if}
          </div>
        {:else}<small>{t('Связей нет')}</small>{/each}
        {#if shown.length < row.rules.length}
          <button onclick={() => (ruleLimit += 50)}>
            {t('Загрузить ещё')} · {shown.length} / {row.rules.length}
          </button>
        {/if}
        {#if row.original && row.original.status !== 'staging' && !row.local && !transfers.length}
          {#key row.key}
            <BuildActions {row} {canDelete} last={draft.publishedCount <= 1} {busy} />
          {/key}
        {/if}
      </section>
    {/if}
  </div>
  {#if stem !== undefined && row && row.original}
    {@const close = () => (stem = undefined)}
    {@const invalid = !validArchiveStem(stem)}
    <Dialog title={t('Переименовать файл')} {close}>
      <form
        class="fields"
        id="rename-build-file"
        onsubmit={(e) => {
          e.preventDefault();
          if (invalid || locked || !row?.original || transfers.length || !suffix) return;
          const name = stem + suffix;
          row.rename = name === row.original.filename ? undefined : name;
          close();
        }}
      >
        <label>
          {t('Имя файла')}
          <span class="stem">
            <input
              use:selectStem
              required
              maxlength={255 - suffix.length}
              aria-label={t('Имя файла')}
              bind:value={stem}
              aria-invalid={invalid}
            />
            <span>{suffix}</span>
          </span>
        </label>
        {#if invalid && stem}<small class="invalid">
            {t('Укажите допустимое имя файла без пути.')}
          </small>{/if}
      </form>
      {#snippet actions()}
        <button type="button" onclick={close}>{t('Отмена')}</button>
        <button
          type="submit"
          class="primary"
          form="rename-build-file"
          disabled={invalid || locked || !!transfers.length}
        >
          {t('Применить к черновику')}
        </button>
      {/snippet}
    </Dialog>
  {/if}
  {#if mode}
    {@const replace = mode === 'replace'}
    {@const close = () => (mode = undefined)}
    {@const old = row?.original}
    {#snippet subtitle()}
      {mod.name}<span>/</span>{replace ? group?.name : destination?.name}
    {/snippet}
    <Dialog
      title={replace
        ? t('Заменить файл билда?')
        : mode === 'new'
          ? t('Новая версия')
          : t('Добавить билд')}
      {close}
      subtitle={mode === 'new' ? undefined : subtitle}
    >
      <div class="fields">
        {#if mode === 'new'}
          <label>
            {t('Название версии')}<input maxlength="128" bind:value={version} placeholder="1.0.0" />
          </label>
          {#if duplicate}<small class="warn">{t('Такая версия уже есть')}</small>{/if}
          {#if visible.length}
            <label>
              {t('Место в списке')}
              <select bind:value={position}>
                <option value={0}>{t('Самая новая')}</option>
                {#each visible as v, i}<option value={i + 1}>
                    {visible[i + 1]
                      ? t('Между {0} и {1}', v.name, visible[i + 1].name)
                      : t('Самая ранняя')}
                  </option>{/each}
              </select>
            </label>
            <div class="order">
              {#if visible[position - 1]}<span>{visible[position - 1].name}</span><Icon
                  name="arrow-left"
                />{/if}
              <b>{version || '…'}</b>
              {#if visible[position]}<Icon name="arrow-left" /><span>
                  {visible[position].name}
                </span>{/if}
            </div>
          {/if}
        {:else if replace && old}
          {@const date = old.file_replaced_at || old.published_at}
          <div class="field">
            <b>{t('Текущий файл')}</b>
            <FileCard
              name={old.filename}
              size={old.size_direct}
              date={date
                ? (old.file_replaced_at ? t('Заменён') : t('Первая публикация')) +
                  ' ' +
                  dateLabel(date).split(' · ')[0]
                : undefined}
            />
          </div>
        {/if}
        <div class="field">
          <b>
            {mode === 'new'
              ? t('Первый билд')
              : replace
                ? t('Новый файл')
                : t('Файл билда')}{#if replace}<Icon name="arrow-down" size={24} />{/if}
          </b>
          {#if file}<FileCard
              name={file.name}
              size={file.size}
              pending={t('Загрузится при сохранении')}
              remove={() => (file = null)}
            />
          {:else}<FilePicker archive compact bind:file label={t('Выбрать файл')} />{/if}
        </div>
        {#if replace}
          <div class="warning">
            <Icon name="conflict" size={21} />
            <div>
              {#if old?.status === 'withdrawn'}
                <b>{t('Билд останется снятым с публикации')}</b>
                <p>
                  {t(
                    'Новый архив заменит прежний. Скачать его можно будет только после повторной публикации.',
                  )}
                </p>
              {:else}
                <b>{t('Замена затронет все модпаки с этим билдом')}</b>
                <p>
                  {t(
                    'После сохранения прежний файл станет недоступен. При следующем скачивании пользователи получат новый архив.',
                  )}
                </p>
              {/if}
            </div>
          </div>
        {:else if mode === 'append'}<small>
            {t('Теги и зависимости можно настроить в черновике.')}
          </small>{/if}
      </div>
      {#snippet actions()}
        <button onclick={close}>{t('Отмена')}</button>
        <button
          class="primary"
          class:replace
          disabled={!file || busy || (mode === 'new' && !version.trim())}
          onclick={apply}
        >
          <Icon name={replace ? 'retry' : 'plus'} />{replace
            ? t('Заменить файл')
            : t('Создать черновик')}
        </button>
      {/snippet}
    </Dialog>
  {/if}
  {#if editing != null && row}<RuleDialog
      {gameName}
      {config}
      {mod}
      {related}
      tags={draft.tags}
      index={editing}
      {row}
      close={() => (editing = undefined)}
    />{/if}
{/if}

<style>
  .versions {
    display: grid;
    grid-template-columns: minmax(322px, 37.4%) minmax(0, 1fr);
    max-width: 1280px;
    gap: 22px;
  }
  section,
  .line > div,
  .file span,
  .rule div {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .filename,
  .stem {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .filename h2 {
    min-width: 0;
  }
  button.pencil {
    flex: none;
    padding: 0;
    width: 32px;
    min-height: 32px;
    color: var(--link);
    background: transparent;
    border-color: transparent;
  }
  button.pencil:hover {
    background: var(--border);
  }
  .stem {
    gap: 0;
    border-radius: 4px;
  }
  .stem:focus-within {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
  }
  .stem input:focus-visible {
    outline: none;
  }
  .stem input {
    flex: 1;
    border-radius: 4px 0 0 4px;
  }
  .stem > span {
    display: grid;
    place-items: center;
    align-self: stretch;
    padding: 0 14px;
    border: 1px solid var(--border);
    border-left: none;
    border-radius: 0 4px 4px 0;
    color: var(--muted);
    font-weight: 400;
    font-size: 15px;
  }
  .invalid {
    color: var(--danger);
  }
  .detail {
    border-left: 1px solid var(--border);
    padding-left: 22px;
  }
  .line,
  .rule,
  .file,
  .order,
  .dates,
  .inline {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .line,
  .dates,
  .area,
  .inline {
    padding: 16px 0;
    border-top: 1px solid var(--border);
  }
  .line {
    justify-content: space-between;
    flex-wrap: wrap;
  }
  .line > div {
    flex: 1 1 190px;
  }
  .line:first-child {
    border: 0;
    padding-top: 0;
  }
  .dates > div {
    flex: 1;
  }
  small {
    display: block;
    color: var(--muted);
    font-size: 14px;
  }
  h2,
  h3 {
    margin: 0;
  }
  h2 {
    font-size: 21px;
  }
  h3 {
    font-size: 17px;
  }
  .area h3 {
    margin-bottom: 10px;
  }
  button {
    min-height: 34px;
    padding: 6px 11px;
    font-size: 14px;
  }
  details {
    border-block-start: 1px solid var(--border);
    padding: 12px 0;
  }
  summary {
    display: flex;
    align-items: center;
    gap: 10px;
    cursor: pointer;
    min-height: 36px;
  }
  summary :global(svg[data-icon='summary']) {
    color: var(--muted);
  }
  details[open] summary :global(svg[data-icon='summary']) {
    transform: rotate(90deg);
  }
  summary b {
    min-width: 0;
  }
  summary small,
  summary button {
    white-space: nowrap;
  }
  summary button {
    margin-left: auto;
  }
  .file {
    width: 100%;
    margin-top: 5px;
    text-align: left;
    justify-content: flex-start;
    background: none;
    border-color: transparent;
    padding: 10px;
    font-size: 15px;
    min-height: 65px;
  }
  .pending {
    color: var(--link);
  }
  .file small {
    margin-top: 3px;
    white-space: pre-wrap;
    font-size: 13px;
  }
  .file :global(svg) {
    color: var(--muted);
  }
  .file[aria-pressed='true'] :global(svg) {
    color: #b9a2ff;
  }
  .file:hover {
    background: var(--card);
  }
  .file[aria-pressed='true'],
  .order b {
    background: #233243;
    border-color: #7096c6;
    color: var(--link);
  }
  .rule {
    border-top: 1px solid var(--border);
    padding: 10px 0;
  }
  .rule div {
    flex: 1;
  }
  .rule span,
  .order span,
  .order b {
    border-radius: 4px;
    padding: 3px 8px;
    font-size: 14px;
    background: var(--card);
  }
  .rule .required {
    color: var(--link);
    background: #253446;
  }
  .rule .conflict {
    color: #ffa097;
    background: #40272b;
  }
  .rule .unstable {
    color: #ffcb86;
    background: #3c3123;
  }
  .publication {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    color: var(--muted);
    font-size: 14px;
  }
  .warn {
    color: var(--danger);
  }
  .fields,
  .field,
  .fields label {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .fields {
    gap: 18px;
  }
  .fields label,
  .field > b {
    font-size: 14px;
    position: relative;
    font-weight: 700;
  }
  .fields input,
  .fields select {
    min-width: 0;
    font-size: 15px;
    font-weight: 400;
  }
  .field > b :global(svg) {
    color: var(--link);
    position: absolute;
    left: calc(50% - 12px);
    top: -5px;
  }
  .order {
    flex-wrap: wrap;
    overflow-wrap: anywhere;
    color: var(--muted);
  }
  .order b,
  .order span {
    min-width: 68px;
    padding: 5px 11px;
    text-align: center;
    border: 1px solid var(--line);
  }
  .order b {
    background: #233243;
    border-color: #7096c6;
  }
  .warning {
    display: flex;
    align-items: flex-start;
    gap: 11px;
    background: #2b1e21;
    color: #ff9999;
    border: 1px solid #714246;
    padding: 12px 14px;
    border-radius: 4px;
  }
  .warning :global(svg) {
    flex: none;
    margin-top: 1px;
  }
  .warning b {
    font-size: 16px;
  }
  .warning p {
    margin: 5px 0 0;
    color: #edd9d9;
    font-size: 14px;
  }
  button.primary.replace {
    background: #ff9292;
    border-color: #ff9292;
    color: #22171b;
    min-width: 168px;
  }
  button.primary.replace:hover:enabled {
    background: #ffadad;
  }
  .fields:has(.order) {
    gap: 24px;
    padding-bottom: 14px;
  }
  .fields:has(> small:last-child) {
    padding-bottom: 26px;
  }
  @media (max-width: 1100px) {
    .versions {
      grid-template-columns: 1fr;
    }
    .detail {
      border: 0;
      padding: 0;
    }
    .versions > section:first-child {
      max-height: 42vh;
      overflow: auto;
    }
  }
  @media (max-width: 560px) {
    .rule {
      flex-wrap: wrap;
    }
    .rule div {
      flex-basis: 65%;
    }
    .rule span {
      margin-left: 28px;
    }
    .rule button {
      margin-left: auto;
    }
  }
</style>

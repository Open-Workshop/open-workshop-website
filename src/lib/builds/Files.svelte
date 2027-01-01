<script lang="ts">
  import { relationCatalogLink, RELATION_PREVIEW } from '#lib/catalog/query.ts';
  import RelatedIcon from './RelatedIcon.svelte';
  import type { Related } from './files.ts';

  import Dialog from './Dialog.svelte';
  import BuildSizes from './BuildSizes.svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import Icon from '#lib/ui/Icon.svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { localizedName } from '#lib/tag-groups.ts';
  import type { PublicConfig } from '#lib/config.ts';
  import type { Mod, M } from '#lib/api/types.ts';
  import { managerClient } from '#lib/api/browser.ts';
  import {
    releases,
    tagsFor,
    labels,
    relationKind,
    rulesOf,
    relatedMods,
    type Choice,
    type Version,
  } from './files.ts';
  import { onMount } from 'svelte';
  import { track } from '#lib/analytics.ts';
  const { t, dateLabel, formatSize, current, plural } = useLanguage();
  let {
    mod,
    config,
    file,
    downloadAllowed,
    canViewSizes,
    onchange,
    close,
  }: {
    mod: Mod;
    config: PublicConfig;
    file?: Choice;
    downloadAllowed: boolean;
    canViewSizes: boolean;
    onchange: (file: Choice) => void;
    close: () => void;
  } = $props();
  const mobile = new MediaQuery('(max-width:912px)');
  let versions = $state.raw<Version[]>([]);
  let tags = $state.raw<M['TagRead'][]>([]);
  let filters = $state<number[]>([]);
  let pending = $state(true);
  let error = $state('');
  let related = $state.raw(new Map<number, Related>());
  let visible = $derived(
    versions
      .map((v) => ({
        ...v,
        builds: v.builds.filter((f) => filters.every((id) => f.tag_ids.includes(id))),
      }))
      .filter((v) => v.builds.length),
  );
  let selection = $derived(
    visible.some((v) => v.builds.some((b) => b.id === file?.id)) ? file : undefined,
  );
  let rules = $derived(rulesOf(selection));
  let available = $derived(
    tags.filter((tag) => versions.some((v) => v.builds.some((b) => b.tag_ids.includes(tag.id)))),
  );
  onMount(() => {
    const controller = new AbortController();
    const client = managerClient(config);
    Promise.all([
      releases(client, mod.id, false, controller.signal, RELATION_PREVIEW),
      tagsFor(client, mod.game_id!, controller.signal),
    ])
      .then(([v, ts]) => {
        versions = v;
        tags = ts;
      })
      .catch((e) => (error = e.message))
      .finally(() => (pending = false));
    return () => controller.abort();
  });
  $effect(() => {
    const controller = new AbortController();
    void relatedMods(
      managerClient(config),
      rules.map((r) => r.target_mod_id),
      controller.signal,
    )
      .then((m) => {
        if (!controller.signal.aborted) related = m;
      })
      .catch(() => {});
    return () => controller.abort();
  });
</script>

<Dialog kind="all" title={t('Все версии')} aside={mod.name} {close}>
  {#if pending}<p>{t('Загрузка…')}</p>{:else if error}<p class="notice error">{error}</p>{:else}
    <div class="layout">
      <section>
        {#if canViewSizes}<BuildSizes {config} modId={mod.id} />{/if}
        {#if available.length}
          <details class="filter">
            <summary>
              <Icon name="filter" />{t('Фильтр по тегам файла')}
              {filters.length || ''}<Icon name="expand" size={16} />
            </summary>
            <div>
              {#each available as tag (tag.id)}<label>
                  <input type="checkbox" value={tag.id} bind:group={filters} />{localizedName(
                    tag,
                    current(),
                  )}
                </label>{/each}
            </div>
          </details>
        {/if}
        {#each visible as v, i (v.id)}
          <details class="release" open={i < 2 || file?.version_id === v.id}>
            <summary>
              <Icon name="summary" size={17} /><strong>{v.name}</strong>
              <small>
                {v.builds.length}
                {plural(v.builds.length, t('файл'), t('файла'), t('файлов'))}
              </small>{#if versions[0]?.id === v.id}<em>{t('Последняя')}</em>{/if}
            </summary>
            {#each v.builds as b (b.id)}
              <button
                class="choice"
                aria-pressed={b.id === selection?.id}
                onclick={() => onchange({ ...b, version_name: v.name })}
              >
                <span class="radio"></span>
                <span>
                  <b>{b.filename}</b><span class="badges">
                    {#each tags.filter((x) => b.tag_ids.includes(x.id)) as tag}<small>
                        {localizedName(tag, current())}
                      </small>{/each}
                  </span>
                </span><small class="sizes">
                  {#if mobile.current}<span>
                      <Icon name="package" size={14} />{formatSize(b.size_unpacked)}
                    </span>{/if}
                  <span>
                    {#if mobile.current}<Icon name="archive" size={14} />{/if}{formatSize(
                      b.size_direct,
                    )}
                  </span>
                </small>
              </button>
            {/each}
          </details>
        {:else}<p>{t('Ничего не найдено')}</p>{/each}
      </section>
      {#if selection}
        <aside>
          <div class="chosen">
            <Icon name="archive" size={28} />
            <div>
              <b>{selection.filename}</b><small>
                {dateLabel(selection.published_at).split(' · ')[0]}
              </small>
            </div>
          </div>
          <div class="props">
            <div>{t('Версия')}<b>{selection.version_name}</b></div>
            {#if selection.file_replaced_at}<div>
                {t('Файл заменён')}<b>{dateLabel(selection.file_replaced_at).split(' · ')[0]}</b>
              </div>{/if}
            <div>{t('После распаковки')}<b>{formatSize(selection.size_unpacked)}</b></div>
            <div>{t('Через торрент')}<b>{formatSize(selection.size_torrent)}</b></div>
          </div>
          {#each ['required', 'optional', 'conflicts'] as kind}
            {@const category = kind === 'required' || kind === 'optional' ? kind : 'conflicts'}
            {@const group = rules.filter(
              (r) =>
                (kind === 'conflicts'
                  ? r.kind === 'conflict' || r.kind === 'unstable'
                  : r.kind === kind) && related.has(r.target_mod_id),
            )}
            {#if group.length}<h3>
                {kind === 'required' && group.length > 1
                  ? t('Обязательные зависимости')
                  : kind === 'optional'
                    ? t('Необязательно')
                    : kind === 'conflicts'
                      ? t('Конфликты')
                      : relationKind(group[0].kind, t)}
              </h3>{/if}
            {#each group as r}
              {#if related.has(r.target_mod_id)}<a
                  class="dep"
                  href={'/mod/' +
                    r.target_mod_id +
                    (r.target_build_id ? '?build=' + r.target_build_id : '')}
                >
                  <RelatedIcon
                    logo={related.get(r.target_mod_id)?.logo}
                    conflict={r.kind === 'conflict'}
                  />
                  <span>
                    {related.get(r.target_mod_id)?.name}<small>
                      {kind === 'conflicts' ? relationKind(r.kind, t) + ' · ' : ''}{labels(
                        r,
                        tags,
                        current(),
                        t,
                      ) || t('Все версии')}
                    </small>
                  </span><Icon name="chevron" size={14} />
                </a>{/if}
            {/each}
            {#if (selection.relation_counts?.[category] ?? 0) > RELATION_PREVIEW}
              <a class="dep" href={relationCatalogLink(mod.game_id, selection.id, category)}>
                {t('Все в каталоге')}<Icon name="chevron" size={14} />
              </a>
            {/if}
          {/each}
          <div class="bottom">{@render download()}</div>
        </aside>
      {:else if visible.length}
        <aside class="muted">{t('Выберите файл')}</aside>
      {/if}
    </div>
  {/if}
</Dialog>
{#snippet download()}
  {#if selection && downloadAllowed}
    <a
      class="action primary"
      data-sveltekit-reload
      href={'/mod/' + mod.id + '/download?build=' + selection.id}
      onclick={() => track('mod_download_click', { mod_id: String(mod.id) })}
    >
      <Icon name="download" />{t('Скачать файл')}<b>{formatSize(selection.size_direct)}</b>
    </a>
  {/if}
{/snippet}

<style>
  .dep > span {
    flex: 1;
    min-width: 0;
  }

  .dep,
  .chosen,
  .filter summary,
  .filter div,
  .filter label,
  .props div,
  .choice,
  .badges {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  small,
  .props {
    color: var(--muted);
  }
  .sizes {
    display: grid;
    gap: 4px;
    justify-items: end;
    font-size: 13px;
  }
  .sizes span {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .dep {
    font-weight: 700;
  }
  .dep small {
    font-weight: 400;
  }

  h3 {
    margin: 18px 0 6px;
    font-size: 16px;
  }
  p {
    padding: 10px 24px;
  }
  .layout {
    height: 100%;
    padding: 22px;
    grid-template-rows: minmax(0, 1fr);
  }
  .layout {
    display: grid;
    grid-template-columns: 1.55fr 1fr;
    gap: 20px;
  }
  section,
  aside {
    min-width: 0;
    min-height: 0;
    overflow: auto;
    scrollbar-width: thin;
  }
  section {
    padding-right: 4px;
  }
  .filter {
    border: 1px solid var(--border);
    border-radius: 4px;
    color: var(--secondary);
    padding: 10px 12px;
  }
  .filter div {
    flex-wrap: wrap;
    margin-top: 12px;
  }
  summary {
    display: flex;
    align-items: center;
    gap: 9px;
    list-style: none;
    cursor: pointer;
  }
  .release {
    padding: 10px 0;
    border-bottom: 1px solid var(--border);
  }
  summary::-webkit-details-marker {
    display: none;
  }
  .filter summary :global(svg:last-child) {
    margin-left: auto;
  }
  details[open].release summary :global(svg) {
    transform: rotate(90deg);
  }
  .release summary {
    padding: 9px 5px;
  }
  .release summary small {
    margin-left: 10px;
  }
  em {
    margin-left: auto;
    color: #86d3aa;
    background: #1a3329;
    border-radius: 3px;
    padding: 2px 8px;
    font: inherit;
    font-size: 12px;
  }
  .choice {
    width: 100%;
    background: transparent;
    text-align: left;
    justify-content: start;
    padding: 9px;
    border-color: transparent;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .choice > span:nth-child(2) {
    min-width: 0;
    flex: 1;
  }
  .choice > small {
    white-space: nowrap;
  }
  .choice:hover {
    background: var(--card);
  }
  .choice[aria-pressed='true'] {
    background: #243344;
    border-color: #789ac4;
    color: var(--link);
  }
  .radio {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    border: 1px solid var(--muted);
    border-radius: 50%;
  }
  [aria-pressed='true'] .radio {
    border: 4px solid var(--link);
  }
  .badges {
    flex-wrap: wrap;
    gap: 6px;
  }
  .badges small {
    background: var(--card);
    border-radius: 3px;
    padding: 2px 7px;
    margin-top: 4px;
  }
  aside {
    display: flex;
    flex-direction: column;
    border-left: 1px solid var(--line);
    padding-left: 20px;
    overflow-wrap: anywhere;
  }
  .chosen {
    color: #b4a5ff;
    padding: 6px 0 16px;
  }
  .chosen b,
  .props b {
    color: var(--text);
  }
  .chosen small,
  .dep small {
    display: block;
  }
  .props {
    padding: 11px 0;
    border-block: 1px solid var(--line);
  }
  .props div,
  .dep {
    justify-content: space-between;
    padding: 7px 0;
    gap: 12px;
  }
  .bottom {
    display: grid;
    gap: 8px;
    margin-top: auto;
    padding-top: 12px;
    position: sticky;
    bottom: 0;
    background: var(--surface);
  }
  .primary b {
    margin-left: auto;
  }
  .primary {
    width: 100%;
    min-height: 44px;
  }
  .choice {
    min-height: 66px;
  }
  .badges small {
    color: var(--secondary);
  }
  @media (max-width: 912px) {
    .layout {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 12px;
    }
    section,
    aside {
      border: 0;
      overflow: auto;
      padding: 0;
    }
    .layout section {
      flex: 1 1 50%;
    }
    .layout aside {
      flex: 1 1 45%;
      border-top: 1px solid var(--border);
    }
    .choice {
      margin-bottom: 7px;
      padding: 8px;
      gap: 8px;
      font-size: 14px;
      background: var(--background);
      border: 1px solid var(--border);
    }
    .choice .sizes {
      font-size: 12px;
    }
    .choice .badges {
      gap: 4px;
    }
  }
</style>

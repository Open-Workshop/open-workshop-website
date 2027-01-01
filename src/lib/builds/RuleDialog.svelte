<script lang="ts">
  import RelatedIcon from './RelatedIcon.svelte';
  import type { Related } from './files.ts';

  import { untrack } from 'svelte';
  import Dialog from './Dialog.svelte';
  import MenuSelect from '#lib/ui/MenuSelect.svelte';
  import EntityPicker from '#lib/ui/EntityPicker.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { managerClient } from '#lib/api/browser.ts';
  import type { Mod, M } from '#lib/api/types.ts';
  import type { PublicConfig } from '#lib/config.ts';
  import { releases, type Rule, type RuleInfo, type Version } from './files.ts';
  import { buildFilename, type Row } from './editor.svelte.ts';
  import Tags from './Tags.svelte';
  let {
    config,
    row,
    related,
    mod,
    gameName,
    tags,
    index,
    close,
  }: {
    config: PublicConfig;
    row: Row;
    related: Map<number, Related>;
    mod: Mod;
    gameName?: string;
    tags: M['TagRead'][];
    index: number;
    close: () => void;
  } = $props();
  const { t } = useLanguage();
  const initial = untrack(() => row.rules[index]);
  let target = $state(
    untrack(() =>
      initial
        ? {
            id: initial.target_mod_id,
            logo: related.get(initial.target_mod_id)?.logo as string | undefined,
            name: related.get(initial.target_mod_id)?.name ?? t('Связанный мод'),
          }
        : null,
    ),
  );
  let kind = $state<Rule['kind']>(initial?.kind ?? 'required');
  let dependency = $derived(kind === 'required' || kind === 'optional');
  let order = $state<'before' | 'after' | ''>(initial?.target_load_order ?? '');
  let strength = $state(initial?.order_strength ?? 'required');
  let exact = $state(!!initial?.target_build_id);
  let file = $state(initial?.target_build_id ?? 0);
  let from = $state(initial?.lower_version_id ?? 0);
  let to = $state(initial?.upper_version_id ?? 0);
  let lower = $state(initial?.lower_version_id ? initial.lower_inclusive : true),
    upper = $state(initial?.upper_version_id ? initial.upper_inclusive : true);
  let ids = $state([...(initial?.target_build_tag_ids ?? [])]);
  let alt = $state(
    untrack(() =>
      initial?.any_of_group_id
        ? row.rules.findIndex(
            (r, i) => i !== index && r.any_of_group_id === initial.any_of_group_id,
          )
        : -1,
    ),
  );
  let showAlt = $state(untrack(() => alt >= 0));
  let options = $state.raw<Version[]>([]);
  let error = $state(''),
    loading = $state(false);
  let invalid = $derived(
    !exact &&
      from &&
      to &&
      (options.findIndex((v) => v.id === from) < options.findIndex((v) => v.id === to) ||
        (from === to && (!lower || !upper))),
  );
  $effect(() => {
    const controller = new AbortController();
    options = [];
    error = '';
    loading = !!target;
    if (target)
      void releases(managerClient(config), target.id, false, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) options = result;
        })
        .catch((e) => {
          if (!controller.signal.aborted) error = e.message;
        })
        .finally(() => {
          if (!controller.signal.aborted) loading = false;
        });
    return () => controller.abort();
  });
  function save() {
    if (!target) return;
    const r: RuleInfo = {
      id: initial?.id,
      target_filename: exact
        ? options.flatMap((v) => v.builds).find((f) => f.id === file)?.filename
        : null,
      lower_version_name: !exact ? options.find((v) => v.id === from)?.name : null,
      upper_version_name: !exact ? options.find((v) => v.id === to)?.name : null,
      kind,
      target_mod_id: target.id,
      lower_inclusive: !exact && !!from && lower,
      upper_inclusive: !exact && !!to && upper,
      ...(exact
        ? { target_build_id: file }
        : {
            lower_version_id: from || null,
            upper_version_id: to || null,
            target_build_tag_ids: ids,
          }),
      ...(dependency && order ? { target_load_order: order, order_strength: strength } : {}),
    };
    if (kind === 'required' && alt >= 0) {
      const partner = row.rules[alt];
      partner.any_of_group_id ??= Math.max(0, ...row.rules.map((v) => v.any_of_group_id ?? 0)) + 1;
      r.any_of_group_id = partner.any_of_group_id;
    }
    if (index >= 0) row.rules[index] = r;
    else row.rules.push(r);
    finish();
  }
  function finish() {
    const counts = new Map<number, number>();
    for (const { any_of_group_id: group } of row.rules)
      if (group) counts.set(group, (counts.get(group) ?? 0) + 1);
    for (const r of row.rules)
      if (r.any_of_group_id && counts.get(r.any_of_group_id) === 1) r.any_of_group_id = null;
    close();
  }
</script>

{#snippet typeField()}
  <label>
    {t('Тип связи')}<select bind:value={kind}>
      <option value="required">{t('Обязательная зависимость')}</option><option value="optional">
        {t('Необязательная зависимость')}
      </option><option value="conflict">{t('Конфликт')}</option><option value="unstable">
        {t('Нестабильно')}
      </option>
    </select>
  </label>
{/snippet}
<Dialog
  title={target ? t('Настроить связь') : t('Добавить связь')}
  kind={target ? 'rule' : 'search'}
  {close}
>
  {#snippet subtitle()}<b>{mod.name}</b><Icon name="summary" size={14} />{buildFilename(
      row,
    )}{/snippet}
  {#if !target}
    <EntityPicker
      {config}
      kind="mod"
      gameId={mod.game_id}
      excludedIds={[mod.id]}
      onselect={(v) => (target = { ...v, logo: v.logo })}
      beside={typeField}
      placeholder={gameName ? t('Найти мод в {0}', gameName) : t('Найти мод')}
    />
  {:else}
    <div class="columns">
      <section>
        <div class="fields">
          <div>
            <h4>{t('Связанный мод')}</h4>
            <button
              class="target"
              onclick={() => {
                target = null;
                from = to = file = 0;
                ids = [];
              }}
            >
              <RelatedIcon logo={target.logo} /><span class="truncate">{target.name}</span><Icon
                name="expand"
                size={16}
              />
            </button>
          </div>
          {@render typeField()}
        </div>
        {#if kind === 'required' && row.rules.some((r, i) => i !== index && r.kind === 'required')}
          {#if !showAlt}<button class="alternative" onclick={() => (showAlt = true)}>
              <Icon name="plus" size={16} />{t('Добавить альтернативу')}
            </button>{:else}
            <label>
              {t('Альтернатива')}<select bind:value={alt}>
                <option value={-1}>
                  {t('Отдельное требование')}
                </option>{#each row.rules as rule, i}{#if i !== index && rule.kind === 'required'}<option
                      value={i}
                    >
                      {t('Вместо {0}', related.get(rule.target_mod_id)?.name ?? t('Связанный мод'))}
                    </option>{/if}{/each}
              </select>
            </label>
          {/if}
        {/if}
        {#if error}<p class="notice error">{error}</p>{/if}
        <div class="title">
          <h3>{t('Условия выбора файла')}</h3>
          <button class="quiet" onclick={() => (exact = !exact)}>
            {exact ? t('Диапазон версий') : t('Указать конкретный файл')}
          </button>
        </div>
        {#if exact}
          <label>
            {t('Файл')}<select bind:value={file} disabled={loading}>
              <option value={0}>{t('Выберите файл')}</option>
              {#each options as option}<optgroup label={option.name}>
                  {#each option.builds as b}<option value={b.id}>
                      {option.name} · {b.filename}
                    </option>{/each}
                </optgroup>{/each}
            </select>
          </label>
        {:else}
          <div class="fields">
            <div>
              <label>
                {t('Нижняя граница')}<select bind:value={from} disabled={loading}>
                  <option value={0}>{t('Без ограничения')}</option>{#each options as v}<option
                      value={v.id}
                    >
                      {v.name}
                    </option>{/each}
                </select>
              </label>
              <label class="inline">
                <input
                  type="checkbox"
                  disabled={!from}
                  checked={!!from && lower}
                  onchange={(e) => (lower = e.currentTarget.checked)}
                />{t('Включительно')}
              </label>
            </div>
            <div>
              <label>
                {t('Верхняя граница')}<select bind:value={to} disabled={loading}>
                  <option value={0}>{t('Без ограничения')}</option>{#each options as v}<option
                      value={v.id}
                    >
                      {v.name}
                    </option>{/each}
                </select>
              </label>
              <label class="inline">
                <input
                  type="checkbox"
                  disabled={!to}
                  checked={!!to && upper}
                  onchange={(e) => (upper = e.currentTarget.checked)}
                />{t('Включительно')}
              </label>
            </div>
          </div>
          {#if invalid}<small class="error">{t('Пустой диапазон версий')}</small>{/if}
          <div>
            <h4>{t('Теги файла')}</h4>
            <Tags {tags} bind:ids label={t('Добавить тег')} />
          </div>
        {/if}
      </section>
      {#if dependency}<section class="ordering">
          <h3>{t('Порядок загрузки')}</h3>
          {#each ['before', 'after', ''] as side}
            {#if side === 'after'}<small class="separator">
                <Icon name="arrow-up" size={14} />{t('Раньше')}
              </small>{/if}
            {#if side === 'after'}<div class="here">
                <RelatedIcon
                  logo={mod.resources?.find((r) => r.type === 'logo')?.url ?? undefined}
                />
                <div>
                  <b>{mod.name}</b><small>
                    {buildFilename(row)}
                  </small>
                </div>
                <small>{t('Текущий мод')}</small>
              </div>
              <small class="separator"><Icon name="arrow-down" size={14} />{t('Позже')}</small>
            {:else if !side && (!order || row.rules.some((r, i) => i !== index && !r.target_load_order && (r.kind === 'required' || r.kind === 'optional')))}
              <small class="separator unordered"></small>{/if}
            {#each row.rules as rule, i}{#if i !== index && (rule.target_load_order ?? '') === side && (rule.kind === 'required' || rule.kind === 'optional')}
                <div class="other">
                  <RelatedIcon logo={related.get(rule.target_mod_id)?.logo} /><b>
                    {related.get(rule.target_mod_id)?.name}
                  </b><small>
                    {rule.order_strength === 'required'
                      ? t('Обязательно')
                      : rule.order_strength
                        ? t('Рекомендуется')
                        : t('Любой порядок')}
                  </small>
                </div>
              {/if}{/each}
            {#if order === side}<div class="order">
                <RelatedIcon logo={target?.logo} /><b>{target?.name ?? t('Связанный мод')}</b>
                <MenuSelect
                  label={t('Порядок загрузки')}
                  value={order ? order + '-' + strength : ''}
                  options={[
                    { value: '', label: t('Любой порядок') },
                    { value: 'before-required', label: t('Раньше · обязательно'), divider: true },
                    { value: 'before-recommended', label: t('Раньше · рекомендуется') },
                    { value: 'after-required', label: t('Позже · обязательно'), divider: true },
                    { value: 'after-recommended', label: t('Позже · рекомендуется') },
                  ]}
                  onchange={(value) => {
                    const [side, level] = value.split('-');
                    order = side === 'before' || side === 'after' ? side : '';
                    strength = level === 'recommended' ? 'recommended' : 'required';
                  }}
                />
              </div>{/if}
          {/each}
        </section>{/if}
    </div>
  {/if}
  {#snippet actions()}
    {#if target}
      {#if index >= 0}<button
          class="danger"
          onclick={() => {
            row.rules.splice(index, 1);
            finish();
          }}
        >
          <Icon name="trash" />{t('Удалить связь')}
        </button>{/if}
      <button onclick={close}>{t('Отмена')}</button><button
        class="primary"
        disabled={!target || !!error || loading || !!invalid || (exact && !file)}
        onclick={save}
      >
        <Icon name="check" />{t('Применить')}
      </button>
    {/if}
  {/snippet}
</Dialog>

<style>
  .truncate {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex: 1;
    text-align: left;
  }
  button.target {
    padding: 5px 9px;
  }
  .separator {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .separator.unordered {
    margin-block: 5px;
  }
  .separator:after {
    content: '';
    flex: 1;
    border-top: 1px solid var(--border);
  }
  .here > div,
  .other b,
  .order b {
    flex: 1;
    min-width: 80px;
  }
  .here small {
    display: block;
  }

  .alternative,
  .title button {
    align-self: flex-start;
    border: 0;
    background: transparent;
    color: var(--link);
    padding: 0;
  }
  .alternative {
    margin-top: -6px;
  }
  .fields select {
    height: 44px;
  }
  .ordering h3 {
    margin-bottom: 3px;
  }
  .ordering h3 + * {
    margin-top: auto;
  }
  .order :global(.toggle) {
    background: var(--background);
    color: var(--text);
    border-color: var(--border);
  }
  .order :global(.menu-field) {
    flex: 0 1 211px;
    min-width: 0;
  }
  .title,
  .fields,
  .columns,
  .here,
  .other,
  .order {
    display: flex;
    align-items: center;
    gap: 12px;
    justify-content: space-between;
  }
  h3,
  h4 {
    margin: 0;
  }
  h3 {
    font-size: 17px;
  }
  h4 {
    margin-bottom: 7px;
  }
  .columns,
  .fields {
    align-items: stretch;
  }
  .columns {
    gap: 20px;
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 18px;
    flex: 1.2;
    min-width: 0;
  }
  section.ordering {
    flex: 1;
    border-left: 1px solid var(--border);
    padding-left: 20px;
    gap: 7px;
  }
  .fields > * {
    flex: 1;
    min-width: 0;
  }
  label {
    display: grid;
    gap: 7px;
    font-weight: bold;
  }
  select,
  button,
  .inline {
    font-weight: 400;
    font-size: 15px;
    min-width: 0;
  }
  .inline {
    display: flex;
    align-items: center;
    margin-top: 8px;
    font-size: 14px;
  }
  .target {
    width: 100%;
    justify-content: space-between;
  }
  .title {
    border-top: 1px solid var(--border);
    padding-top: 14px;
  }
  .title button {
    color: var(--link);
    padding: 4px;
    font-size: 14px;
  }
  .here,
  .order,
  .other {
    padding: 10px;
    font-size: 15px;
    border-radius: 4px;
    overflow-wrap: anywhere;
  }
  .here {
    background: var(--card);
    border: 1px solid var(--border);
  }
  .order {
    background: #243244;
    color: var(--link);
    flex-wrap: wrap;
    border: 1px solid #6e8cb1;
  }
  small {
    color: var(--muted);
  }
  .order,
  .other {
    padding: 6px;
    gap: 8px;
  }
  .other {
    min-height: 44px;
  }
  .order b {
    min-width: 86px;
  }
  .separator {
    font-size: 13px;
  }
  .columns {
    min-height: 372px;
  }
  @media (max-width: 850px) {
    .columns {
      display: grid;
      grid-template-columns: 1fr;
    }
    section.ordering {
      padding: 0;
      border: 0;
    }
  }
  @media (max-width: 550px) {
    .fields {
      display: grid;
      grid-template-columns: 1fr;
    }
    .title {
      flex-wrap: wrap;
    }
  }
</style>

<script lang="ts">
  import Icon from '#lib/ui/Icon.svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  const { t, dateLabel } = useLanguage();
  let { data } = $props();
  const voteLabel = (value: number) =>
    value > 0 ? t('Нравится') : value < 0 ? t('Не нравится') : t('Без оценки');
</script>

<svelte:head>
  <title>{t('История голосов ·')} {data.profile.general.username}</title><meta
    name="robots"
    content="noindex"
  />
</svelte:head>
<main class="content-width">
  <div class="breadcrumbs">
    <a href={'/user/' + data.profile.general.id}>{data.profile.general.username}</a><span>
      ›
    </span>{t('История голосов')}
  </div>
  <h1>{t('История голосов')}</h1>
  <section class="panel history">
    <table>
      <thead>
        <tr>
          <th>{t('Объект')}</th><th>{t('Было')}</th><th>{t('Стало')}</th><th>
            {t('Изменение репутации')}
          </th><th>{t('Дата')}</th>
        </tr>
      </thead><tbody>
        {#each data.history.items as row (row.id)}<tr>
            <td>
              <a
                href={'/' +
                  (row.target_type === 'profile' ? 'user' : row.target_type) +
                  '/' +
                  row.target_id}
              >
                {row.target_name}
              </a>
            </td><td data-label={t('Было')}>{voteLabel(row.previous_value)}</td><td
              data-label={t('Стало')}
            >
              {voteLabel(row.value)}
            </td><td
              data-label={t('Изменение репутации')}
              class:success-text={row.reputation_delta > 0}
              class:error-text={row.reputation_delta < 0}
            >
              {row.reputation_delta > 0 ? '+' : ''}{row.reputation_delta}
            </td><td class="vote-date" data-label={t('Дата')}>
              <span>{dateLabel(row.created_at)}</span>
            </td>
          </tr>{:else}<tr><td colspan="5" class="muted">{t('История пуста')}</td></tr>{/each}
      </tbody>
    </table>
  </section>
  {#if data.history.pagination.has_previous || data.history.pagination.has_next}<nav
      class="pagination"
    >
      {#if data.history.pagination.has_previous}<a
          class="action quiet"
          href={'?page=' + (data.history.pagination.page - 1)}
        >
          <Icon name="prev" size={16} />{t('Назад')}
        </a>{/if}<span>
        {t('Страница')}
        {data.history.pagination.page + 1}
      </span>{#if data.history.pagination.has_next}<a
          class="action quiet"
          href={'?page=' + (data.history.pagination.page + 1)}
        >
          {t('Далее')}<Icon name="next" size={16} />
        </a>{/if}
    </nav>{/if}
</main>

<style>
  .history {
    margin-top: 16px;
    overflow: auto;
    padding: 0;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    min-width: 650px;
    text-align: left;
  }
  th,
  td {
    padding: 11px 15px;
    border-bottom: 1px solid var(--border);
  }
  th {
    background: var(--card);
    color: var(--muted);
    font-weight: 400;
  }
  .pagination {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    margin-top: 16px;
  }
  @media (max-width: 912px) {
    table {
      min-width: 0;
    }
    thead {
      display: none;
    }
    tbody,
    tr,
    td {
      display: block;
    }
    tr {
      border-bottom: 1px solid var(--line);
      padding: 12px;
    }
    td {
      padding: 4px 0;
      border: 0;
      display: flex;
      justify-content: space-between;
      gap: 8px;
      overflow-wrap: anywhere;
    }
    td:first-child {
      font-weight: 700;
      margin-bottom: 5px;
    }
    td[data-label]::before {
      content: attr(data-label);
      color: var(--muted);
      flex-shrink: 0;
    }
    .vote-date span {
      min-width: 0;
      text-align: right;
    }
  }
</style>

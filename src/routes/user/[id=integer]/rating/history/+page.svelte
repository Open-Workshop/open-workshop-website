<script lang="ts">
  import { dateLabel } from '#lib/format.ts';
  let { data } = $props();
  const voteLabel = (value: number) =>
    value > 0 ? 'Нравится' : value < 0 ? 'Не нравится' : 'Без оценки';
</script>

<svelte:head>
  <title>История голосов · {data.profile.general.username}</title><meta
    name="robots"
    content="noindex"
  />
</svelte:head>
<main class="content-width">
  <div class="breadcrumbs">
    <a href={'/user/' + data.profile.general.id}>{data.profile.general.username}</a><span>
      ›
    </span>История голосов
  </div>
  <h1>История голосов</h1>
  <section class="panel history">
    <table>
      <thead>
        <tr><th>Объект</th><th>Было</th><th>Стало</th><th>Изменение репутации</th><th>Дата</th></tr>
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
            </td><td data-label="Было">{voteLabel(row.previous_value)}</td><td data-label="Стало">
              {voteLabel(row.value)}
            </td><td
              data-label="Изменение репутации"
              class:success-text={row.reputation_delta > 0}
              class:error-text={row.reputation_delta < 0}
            >
              {row.reputation_delta > 0 ? '+' : ''}{row.reputation_delta}
            </td><td data-label="Дата"><span>{dateLabel(row.created_at)}</span></td>
          </tr>{:else}<tr><td colspan="5" class="muted">История пуста</td></tr>{/each}
      </tbody>
    </table>
  </section>
  {#if data.history.pagination.has_previous || data.history.pagination.has_next}<nav
      class="pagination"
    >
      {#if data.history.pagination.has_previous}<a
          href={'?page=' + (data.history.pagination.page - 1)}
        >
          ← Назад
        </a>{/if}<span>
        Страница {data.history.pagination.page + 1}
      </span>{#if data.history.pagination.has_next}<a
          href={'?page=' + (data.history.pagination.page + 1)}
        >
          Далее →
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
    justify-content: center;
    gap: 15px;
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
    td[data-label='Дата'] span {
      min-width: 0;
      text-align: right;
    }
  }
</style>

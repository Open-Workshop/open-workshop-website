<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  const { t } = useLanguage();
  let { data } = $props();
  let endpoints = $derived([
    ['Manager API', data.config.manager + '/docs', data.config.manager + '/'],
    ['Access', data.config.access + '/', data.config.access + '/redoc'],
    ['Storage Distributor', data.config.storage + '/distributor/', null],
    ['Storage Loader', data.config.storage + '/loader/', null],
  ]);
</script>

<svelte:head>
  <title>API · Open Workshop</title><meta
    name="description"
    content={t('Публичные сервисы Open Workshop и их документация.')}
  />
</svelte:head>
<main class="content-width api-page">
  <div class="breadcrumbs"><a href="/">{t('Каталог')}</a><span>›</span>API</div>
  <h1>{t('API Open Workshop')}</h1>
  <section class="panel stack">
    <h2>{t('Документация сервисов')}</h2>
    <table>
      <thead><tr><th>{t('Сервис')}</th><th>Swagger</th><th>ReDoc</th></tr></thead><tbody>
        {#each endpoints as [name, swagger, redoc]}<tr>
            <td>{name}</td><td>
              <a class="action quiet" href={swagger} target="_blank" rel="noopener noreferrer">
                Swagger
              </a>
            </td><td>
              {#if redoc}<a
                  class="action quiet"
                  href={redoc}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  ReDoc
                </a>{:else}—{/if}
            </td>
          </tr>{/each}
      </tbody>
    </table>
  </section>
</main>

<style>
  .api-page {
    max-width: 1000px;
    display: grid;
    gap: 17px;
  }
  table {
    border-collapse: collapse;
    text-align: left;
    width: 100%;
  }
  th,
  td {
    padding: 10px;
    border-bottom: 1px solid var(--border);
  }
  th {
    color: var(--muted);
    font-weight: 400;
  }
  td a {
    white-space: nowrap;
  }
  td:not(:first-child) {
    padding-block: 4px;
    padding-inline: 0;
  }
  @media (max-width: 744px) {
    thead {
      display: none;
    }
    tbody,
    tr {
      display: block;
    }
    tr {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      padding: 10px 0;
      border-bottom: 1px solid var(--border);
    }
    td {
      padding: 3px;
      border: 0;
    }
    td:first-child {
      flex-basis: 100%;
      font-weight: 700;
    }
  }
</style>

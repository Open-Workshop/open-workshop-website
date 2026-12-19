<script lang="ts">
  import { page } from '$app/state';
</script>

<svelte:head>
  <title>{page.status} · Open Workshop</title><meta name="robots" content="noindex" />
</svelte:head>
<main class="content-width">
  <div class="error-page">
    <span class="code">{page.status}</span>
    <h1>
      {page.status === 404
        ? 'Страница не найдена'
        : page.status === 403
          ? 'Отказано в доступе'
          : 'Не удалось открыть страницу'}
    </h1>
    <p class="muted">{page.error?.message}</p>
    <a class="primary" href="/">Вернуться в каталог</a>
  </div>
</main>

<style>
  .error-page {
    min-height: 60vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 20px;
  }
  .code {
    font-size: 80px;
    color: var(--muted);
    line-height: 1;
  }
</style>

<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  const { t, current } = useLanguage();
  let { data } = $props();
</script>

<svelte:head><title>{data.title} · Open Workshop</title></svelte:head>
<main class="content-width legal">
  <div class="breadcrumbs">
    <a href="/about">{t('О проекте')}</a><span>›</span>{t('Юридическая информация')}
  </div>
  {#if current() !== 'ru'}<p class="muted">{t('Документ на русском языке')}</p>{/if}
  <div lang="ru" class="panel description" data-site-link>{@html data.content}</div>
</main>

<style>
  .legal {
    max-width: 1000px;
  }
  .legal :global(h1) {
    font-size: 26px;
    margin: 12px 0;
  }
  .legal :global(h2) {
    font-size: 20px;
  }
  .legal :global(hr) {
    margin: 12px 0;
  }
  .legal :global(main.about) {
    max-width: 100%;
  }
  .legal :global(a) {
    color: var(--focus);
  }
  .legal .panel {
    padding: 25px;
  }
  @media (max-width: 744px) {
    .legal .panel {
      padding: 12px;
    }
  }
</style>

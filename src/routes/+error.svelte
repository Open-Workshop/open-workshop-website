<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import type { Session } from '#lib/api/types.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import ErrorScene from '#lib/ui/status/ErrorScene.svelte';
  import StatusMessage from '#lib/ui/status/StatusMessage.svelte';
  import TraceId from '#lib/ui/status/TraceId.svelte';

  let status = $derived(page.status);
  const { t } = useLanguage();
  let denied = $derived(status === 403 || status === 401);
  let guest = $derived(denied && !(page.data.session as Session | undefined)?.authenticated);
  let title = $derived(
    status === 404
      ? t('Страница не найдена')
      : denied
        ? t('Доступ ограничен')
        : status >= 500
          ? t('Ошибка сервера')
          : t('Не удалось открыть страницу'),
  );
  let description = $derived(
    status === 404
      ? t('Возможно, ссылка устарела или страницу удалили.')
      : denied
        ? guest
          ? t('Войдите в аккаунт с доступом к этой странице.')
          : t('У вашего аккаунта нет прав на просмотр этой страницы.')
        : status >= 500
          ? t('Не удалось загрузить страницу. Попробуйте ещё раз.')
          : page.error?.message || t('Проверьте адрес страницы.'),
  );

  function goBack() {
    if (history.length > 1) history.back();
    else void goto('/');
  }
</script>

<svelte:head>
  <title>{status} · {title} · Open Workshop</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<main class="error-page">
  {#key status}<ErrorScene {status} />{/key}
  <StatusMessage {title} {description} {status}>
    {#snippet actions()}
      {#if guest}
        <a href="/login" class="primary"><Icon name="login" />{t('Войти')}</a>
      {:else if status >= 500}
        <a
          href={page.url.pathname + page.url.search + page.url.hash}
          data-sveltekit-reload
          class="primary"
        >
          <Icon name="retry" />{t('Повторить')}
        </a>
      {/if}
      {#if status < 500 || page.url.pathname !== '/' || page.url.search}
        <a href="/" class:primary={!guest && status < 500}>
          <Icon name="grid" size={16} />{t('В каталог')}
        </a>
      {/if}
      {#if !guest && status < 500}
        <button type="button" onclick={goBack}><Icon name="arrow-left" />{t('Назад')}</button>
      {/if}
    {/snippet}
  </StatusMessage>
  {#if status >= 500 && page.error?.trace_id}
    {#key page.error.trace_id}<TraceId id={page.error.trace_id} />{/key}
  {/if}
</main>

<style>
  .error-page {
    container-type: inline-size;
    isolation: isolate;
    overflow: clip;
    display: grid;
    align-content: center;
    grid-template-columns: minmax(0, 1fr);
    padding-block: clamp(24px, 6vh, 74px);
  }
</style>

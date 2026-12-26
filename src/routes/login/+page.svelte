<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import LoginForm from '#lib/ui/LoginForm.svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  const { t } = useLanguage();
  let { data } = $props();
  let popup = $derived(page.url.searchParams.get('popup') === '1');
  async function signedIn() {
    if (popup) {
      window.close();
      return;
    }
    await goto('/', { refreshAll: true });
  }
</script>

<svelte:head>
  <title>{t('Вход · Open Workshop')}</title><meta name="robots" content="noindex" />
</svelte:head>
<main class="content-width auth-page" class:popup>
  <section class="panel">
    <LoginForm config={data.config} onSuccess={signedIn} {popup} />
  </section>
</main>

<style>
  .auth-page {
    max-width: 480px;
    padding-top: 45px;
  }
  .auth-page .panel {
    padding: 24px;
  }
  .auth-page.popup {
    padding: 12px;
  }
  .auth-page.popup .panel {
    border: 0;
    padding: 12px;
    background: transparent;
  }
</style>

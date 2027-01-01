<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import AuthPage from '#lib/ui/AuthPage.svelte';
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
<AuthPage {popup}>
  <LoginForm config={data.config} onSuccess={signedIn} {popup} />
</AuthPage>

<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import { page } from '$app/state';
  import AuthPage from '#lib/ui/AuthPage.svelte';
  import LoginConsent from '#lib/ui/LoginConsent.svelte';
  const { t } = useLanguage();
  let { data } = $props();
  let popup = $derived(page.url.searchParams.get('popup') === '1');
  let provider = $derived(data.provider === 'google' ? 'Google' : t('Яндекс'));
  let agree = $state(false);
  let russia = $state(false);
  function proceed() {
    if (!agree) return;
    if (data.askRussia)
      document.cookie = 'fromRussia=' + russia + '; Max-Age=2592000; Path=/; SameSite=Lax';
    // The Manager owns the OAuth transaction and session cookies.
    location.href = data.authorizeUrl;
  }
</script>

<svelte:head>
  <title>{t('Согласие с правилами сервиса')}</title><meta name="robots" content="noindex" />
</svelte:head>
<AuthPage {popup}>
  <h1>{t('Вход через {0}', provider)}</h1>
  <LoginConsent bind:agree askRussia={data.askRussia} bind:russia />
  <button class="primary" disabled={!agree} onclick={proceed}>
    {t('Продолжить через {0}', provider)}
  </button>
  <a class="back-link" href={popup ? '/login?popup=1' : '/login'}>
    {t('← Другой способ входа')}
  </a>
</AuthPage>

<style>
  h1 {
    font-size: 23px;
  }
  .back-link {
    align-self: center;
    padding: 6px;
  }
</style>

<script lang="ts">
  import Icon from '#lib/ui/Icon.svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { page } from '$app/state';
  import AuthPage from '#lib/ui/AuthPage.svelte';
  import LoginConsent from '#lib/ui/LoginConsent.svelte';
  const { t, current } = useLanguage();
  let { data } = $props();
  let popup = $derived(page.url.searchParams.get('popup') === '1');
  let provider = $derived(data.provider === 'google' ? 'Google' : t('Яндекс'));
  const title = $derived(t('Вход через {0}').split('{0}'));
  const logo = $derived(
    data.provider === 'google' ? 'google' : current() === 'ru' ? 'yandex-ru' : 'yandex',
  );
  let agree = $state(false);
  function proceed() {
    if (!agree) return;
    // The Manager owns the OAuth transaction and session cookies.
    location.href = data.authorizeUrl;
  }
</script>

<svelte:head>
  <title>{t('Согласие с правилами сервиса')}</title><meta name="robots" content="noindex" />
</svelte:head>
<AuthPage {popup}>
  <h1 aria-label={t('Вход через {0}', provider)}>
    {title[0]}<img src={'/assets/images/' + logo + '.svg'} alt={provider} />{title[1]}
  </h1>
  <LoginConsent bind:agree />
  <button class="primary" disabled={!agree} onclick={proceed}>
    {t('Продолжить через {0}', provider)}
  </button>
  <a class="action quiet back-link" href={popup ? '/login?popup=1' : '/login'}>
    <Icon name="arrow-left" size={16} />{t('Другой способ входа')}
  </a>
</AuthPage>

<style>
  h1 {
    font-size: 23px;
    text-wrap: balance;
  }
  h1 img {
    display: inline-block;
    height: 1.05em;
    vertical-align: -0.24em;
  }
  .back-link {
    align-self: center;
  }
</style>

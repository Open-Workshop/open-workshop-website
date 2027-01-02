<script lang="ts">
  import { provideLanguage } from '#lib/i18n/context.ts';
  import { languageCookie, languageTag, type Language } from '#lib/i18n/locale.ts';
  import LanguageNotice from '#lib/ui/LanguageNotice.svelte';
  import '@fontsource/pt-sans/400.css';
  import '@fontsource/pt-sans/700.css';
  import '#lib/styles.css';
  import favicon from '#lib/ui/favicon.svg?no-inline';
  import Header from '#lib/ui/Header.svelte';
  import ExternalLinks from '#lib/ui/ExternalLinks.svelte';
  import Footer from '#lib/ui/Footer.svelte';
  import { openAuthWindow } from '#lib/api/oauth.ts';
  import { afterNavigate, invalidateAll } from '$app/navigation';
  import { page } from '$app/state';
  import { initAnalytics, trackInterfacePage, trackLanguageChoice } from '#lib/analytics.ts';
  import { onMount } from 'svelte';
  import { maintainSession } from '#lib/api/session-refresh.ts';
  let { data, children } = $props();
  let choice = $state<Language>();
  const { t } = provideLanguage(
    () => choice ?? data.language,
    (next, picker) => {
      const previous = choice ?? data.language;
      const confirmed = !!choice || data.languageConfirmed;
      document.cookie =
        languageCookie +
        '=' +
        next +
        '; Max-Age=31536000; Path=/; SameSite=Lax' +
        (location.protocol === 'https:' ? '; Secure' : '');
      document.documentElement.lang = languageTag[next];
      choice = next;
      if (data.config.analyticsSiteId !== 'disabled' && (next !== previous || !confirmed)) {
        trackLanguageChoice(previous, next, picker);
      }
    },
  );
  let cookies = $state(false);
  let loginMessage = $state('');
  let popupMode = $derived(
    (page.url.pathname === '/login' || page.url.pathname === '/api/login-popup') &&
      page.url.searchParams.get('popup') === '1',
  );
  function interceptLogin(event: MouseEvent) {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      !(event.target instanceof Element)
    )
      return;
    const link = event.target.closest('a[href="/login"]');
    if (!link || link.hasAttribute('data-sveltekit-reload') || page.url.pathname === '/login')
      return;
    event.preventDefault();
    loginMessage = '';
    openAuthWindow(
      '/login?popup=1',
      data.config,
      (text) => (loginMessage = text),
      () => invalidateAll(),
    );
  }
  $effect(() => {
    if (!popupMode) initAnalytics(data.config, data.session);
  });
  afterNavigate(() => {
    if (!popupMode && data.config.analyticsSiteId !== 'disabled') {
      trackInterfacePage(choice ?? data.language, !!choice || data.languageConfirmed);
    }
  });
  onMount(() => {
    cookies = !document.cookie.split('; ').some((part) => part.startsWith('cooks='));
    if (!data.readOnlyCrawler) return maintainSession(data.config, () => data.session);
  });
  function acceptCookies() {
    document.cookie = 'cooks=1; Path=/; Max-Age=31536000; SameSite=Lax';
    cookies = false;
  }
</script>

<svelte:head>
  <link rel="icon" type="image/png" sizes="180x180" href="/assets/images/favicon.png?v=c6" />
  <link rel="icon" type="image/svg+xml" sizes="any" href={favicon} />
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/images/favicon.png?v=c6" />
</svelte:head>

<svelte:window onclickcapture={interceptLogin} />
<ExternalLinks config={data.config} />
<div class="site-shell" data-sveltekit-reload={data.readOnlyCrawler || undefined}>
  {#if !popupMode}<Header config={data.config} session={data.session} />{/if}
  {#if loginMessage}<div class="notice login-message" role="alert">
      <span>{loginMessage}</span><a
        class="primary"
        href="/login"
        data-sveltekit-reload
        onclick={(event) => event.stopPropagation()}
      >
        {t('Войти в этой вкладке')}
      </a><button onclick={() => (loginMessage = '')}>{t('Закрыть')}</button>
    </div>{/if}
  <div class="page-content" class:popup={popupMode}>{@render children()}</div>
  {#if !popupMode}<Footer config={data.config} />{/if}
</div>
{#if !popupMode}
  <div class="notices">
    {#if !choice && !data.languageConfirmed && !loginMessage}<LanguageNotice />{/if}
    {#if cookies}<div class="cookie-notice" role="status">
        <span>{t('Сайт использует')} <a href="/legal/cookies">{t('файлы cookie')}</a>.</span><button
          onclick={acceptCookies}
        >
          OK
        </button>
      </div>{/if}
  </div>
{/if}

<style>
  .site-shell {
    display: flex;
    flex-direction: column;
    min-height: var(--ui-viewport-height);
  }
  .page-content {
    flex: 1 0 auto;
    min-width: 0;
  }
  .page-content.popup {
    display: flex;
    flex-direction: column;
  }
  .page-content:has(> :global(.error-page)) {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .login-message {
    position: fixed;
    z-index: 40;
    inset: auto 12px 12px auto;
    width: min(440px, calc(100% - 24px));
    display: flex;
    flex-wrap: wrap;
    gap: 9px;
    align-items: center;
    box-shadow: 0 6px 24px #0007;
  }
  .login-message span {
    flex-basis: 100%;
  }
  .notices {
    position: fixed;
    --notice-edge: 12px;
    bottom: calc(
      max(var(--notice-edge), env(safe-area-inset-bottom)) + var(--catalog-footer-space, 0px)
    );
    transition: bottom 160ms ease;
    right: 12px;
    z-index: 25;
    display: grid;
    justify-items: end;
    gap: 8px;
    max-width: calc(100% - 24px);
    pointer-events: none;
  }
  .notices > :global(*) {
    pointer-events: auto;
  }
  .cookie-notice {
    display: flex;
    align-items: center;
    gap: 13px;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 4px;
    padding: 8px 11px;
    font-size: 13px;
    box-shadow: 0 6px 15px #0005;
  }
  .cookie-notice a {
    color: var(--focus);
  }
  .cookie-notice button {
    padding: 4px 10px;
  }
  @media (max-width: 500px) {
    .notices {
      right: 8px;
      --notice-edge: 8px;
      max-width: calc(100% - 16px);
      gap: 5px;
    }
    .cookie-notice {
      padding-block: 4px;
    }
  }
</style>

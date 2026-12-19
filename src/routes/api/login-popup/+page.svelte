<script lang="ts">
  import { page } from '$app/state';
  let { data } = $props();
  let provider = $derived(data.provider === 'google' ? 'Google' : 'Яндекс');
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
  <title>Согласие с правилами сервиса</title><meta name="robots" content="noindex" />
</svelte:head>
<main class="content-width consent-page">
  <section class="panel stack">
    <h1>Вход через {provider}</h1>
    <label>
      <input type="checkbox" bind:checked={agree} /><span>
        Я согласен с <a href="/legal/site-rules" target="_blank" rel="noopener">правилами сайта</a>
        и на
        <a href="/legal/privacy-policy" target="_blank" rel="noopener">
          обработку персональных данных
        </a>.
      </span>
    </label>{#if data.askRussia}<label>
        <input type="checkbox" bind:checked={russia} />Я нахожусь на территории РФ
      </label>{/if}<button class="primary" disabled={!agree} onclick={proceed}>
      Продолжить через {provider}
    </button>
    <a
      class="back-link"
      href={'/login' + (page.url.searchParams.get('popup') === '1' ? '?popup=1' : '')}
    >
      ← Другой способ входа
    </a>
  </section>
</main>

<style>
  .consent-page {
    max-width: 480px;
    padding-top: 12px;
  }
  .consent-page label {
    display: flex;
    gap: 9px;
    align-items: flex-start;
    padding: 12px;
    border: 1px solid var(--border);
    border-radius: 4px;
  }
  .consent-page a {
    color: var(--focus);
  }
  .back-link {
    color: var(--secondary);
    padding: 6px;
    justify-self: start;
  }
  .consent-page h1 {
    font-size: 23px;
  }
</style>

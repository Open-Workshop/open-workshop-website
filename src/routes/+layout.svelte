<script lang="ts">
  import '@fontsource/pt-sans/400.css';
  import '@fontsource/pt-sans/700.css';
  import '#lib/styles.css';
  import Header from '#lib/ui/Header.svelte';
  import Footer from '#lib/ui/Footer.svelte';
  import { initAnalytics } from '#lib/analytics.ts';
  import { onMount } from 'svelte';
  import { maintainSession } from '#lib/api/session-refresh.ts';
  let { data, children } = $props();
  let cookies = $state(false);
  onMount(() => {
    initAnalytics(data.config, data.session);
    cookies = !document.cookie.split('; ').some((part) => part.startsWith('cooks='));
    return maintainSession(data.config, () => data.session);
  });
  function acceptCookies() {
    document.cookie = 'cooks=1; Path=/; Max-Age=31536000; SameSite=Lax';
    cookies = false;
  }
</script>

<Header config={data.config} session={data.session} />
{@render children()}
<Footer config={data.config} />
{#if cookies}<div class="cookie-notice" role="status">
    <span>Сайт использует <a href="/legal/cookies">файлы cookie</a>.</span><button
      onclick={acceptCookies}
    >
      OK
    </button>
  </div>{/if}

<style>
  .cookie-notice {
    display: flex;
    align-items: center;
    gap: 13px;
    position: fixed;
    bottom: 12px;
    right: 12px;
    z-index: 25;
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
</style>

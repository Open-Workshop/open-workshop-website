<script lang="ts">
  import Icon from './Icon.svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import type { PublicConfig } from '#lib/config.ts';
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import LanguageMenu from './LanguageMenu.svelte';
  const { t } = useLanguage();
  let { config }: { config: PublicConfig } = $props();
  let status = $state('unknown');
  let uptime = $state<number | null>(null);
  onMount(() => {
    if (page.data.readOnlyCrawler) return;
    void fetch('/api/status-badge/open-workshop')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        status = data.stale ? 'unknown' : data.status;
        uptime = !data.stale && Number.isFinite(data.uptime) ? data.uptime : null;
      })
      .catch(() => {});
  });
</script>

<footer class="site-footer">
  <div class="links">
    <a href="/about">{t('О проекте')}</a><a href="/legal/site-rules">{t('Правила')}</a><a
      href="/legal/privacy-policy"
    >
      {t('Конфиденциальность')}
    </a><a href="/legal/cookies">{t('Cookie')}</a><a
      data-site-link
      href="https://github.com/Open-Workshop"
    >
      GitHub
    </a>
    <LanguageMenu />
    <a class="status" data-site-link href={config.statusUrl}>
      <span
        class:up={status === 'up'}
        class:down={status === 'down'}
        class:degraded={status === 'degraded'}
      >
        <Icon name="status" size={24} />
      </span>{status === 'up'
        ? t('Работает')
        : status === 'down'
          ? t('Есть сбои')
          : status === 'degraded'
            ? t('Обслуживание')
            : t('Статус сервиса')}{#if uptime !== null}
        · {uptime.toFixed(2)}%{/if}
    </a>
  </div>
</footer>

<style>
  .links {
    display: flex;
    gap: 12px 32px;
    flex-wrap: wrap;
    align-items: center;
    margin: 32px 32px 0;
    padding: 24px 0;
    border-top: 1px solid var(--border);
    font-size: 13px;
    color: var(--muted);
  }
  /* Keep the same footer in the document flow, including at the end of the feed. */
  .site-footer:global([data-catalog]) {
    position: sticky;
    bottom: 0;
    z-index: 11;
    overflow: clip;
    pointer-events: none;
  }
  .site-footer:global([data-catalog]) .links {
    margin: 0;
    padding: 12px 24px max(12px, env(safe-area-inset-bottom));
    background: var(--surface);
    pointer-events: auto;
  }
  .site-footer:global([data-catalog-animated]) .links {
    transition: transform 160ms ease;
  }
  .site-footer:global([data-catalog='hidden']) .links {
    transform: translateY(100%);
    pointer-events: none;
  }
  footer a {
    padding: 6px 9px;
    margin: -6px -9px;
  }
  .status {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .status span {
    width: 8px;
    height: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--muted);
  }
  .status span.up {
    color: var(--success);
  }
  .status span.down {
    color: var(--danger);
  }
  .status span.degraded {
    color: #e2c47d;
  }
  @media (max-width: 912px) {
    .links {
      margin: 20px 12px 0;
      padding: 16px 0;
      gap: 12px 20px;
      flex-wrap: wrap;
    }
    .site-footer:global([data-catalog]) .links {
      padding: 10px 10px max(10px, env(safe-area-inset-bottom));
      font-size: 12px;
      gap: 12px 14px;
    }
    .site-footer:global([data-catalog]) a {
      padding-inline: 7px;
      margin-inline: -7px;
    }
    .status {
      margin-left: 0;
    }
  }
</style>

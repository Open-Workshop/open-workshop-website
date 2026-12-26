<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import type { PublicConfig } from '#lib/config.ts';
  import { onMount } from 'svelte';
  import LanguageMenu from './LanguageMenu.svelte';
  const { t } = useLanguage();
  let { config }: { config: PublicConfig } = $props();
  let status = $state('unknown');
  let uptime = $state<number | null>(null);
  onMount(() => {
    void fetch('/api/status-badge/open-workshop')
      .then((res) => res.json())
      .then((data) => {
        status = data.stale ? 'unknown' : data.status;
        uptime = data.stale ? null : data.uptime;
      })
      .catch(() => {});
  });
</script>

<footer>
  <a href="/about">{t('О проекте')}</a><a href="/legal/site-rules">{t('Правила')}</a><a
    href="/legal/privacy-policy"
  >
    {t('Конфиденциальность')}
  </a><a href="/legal/cookies">{t('Cookie')}</a><a href="https://github.com/Open-Workshop">
    GitHub
  </a>
  <LanguageMenu />
  <a class="status" href={config.statusUrl}>
    <span
      class:up={status === 'up'}
      class:down={status === 'down'}
      class:degraded={status === 'degraded'}
    ></span>{status === 'up'
      ? t('Работает')
      : status === 'down'
        ? t('Есть сбои')
        : status === 'degraded'
          ? t('Обслуживание')
          : t('Статус сервиса')}{#if uptime !== null}
      · {uptime.toFixed(2)}%{/if}
  </a>
</footer>

<style>
  footer {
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
    background: var(--muted);
    border-radius: 100%;
  }
  .status span.up {
    background: var(--success);
  }
  .status span.down {
    background: var(--danger);
  }
  .status span.degraded {
    background: #e2c47d;
  }
  @media (max-width: 912px) {
    footer {
      margin: 20px 12px 0;
      padding: 16px 0;
      gap: 12px 20px;
      flex-wrap: wrap;
    }
    .status {
      margin-left: 0;
    }
  }
</style>

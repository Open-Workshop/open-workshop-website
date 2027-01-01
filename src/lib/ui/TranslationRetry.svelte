<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import Icon from './Icon.svelte';
  const { t } = useLanguage();
  let { retry, compact = false }: { retry: () => void; compact?: boolean } = $props();
</script>

<div class="translation-error" class:compact role="status">
  {#if !compact}<span>{t('Не удалось перевести')}</span>{/if}
  <button
    type="button"
    aria-label={t('Повторить перевод')}
    title={compact ? t('Не удалось перевести') + '. ' + t('Повторить перевод') : undefined}
    onclick={retry}
  >
    <Icon name="retry" size={16} />
    {#if !compact}{t('Повторить')}{/if}
  </button>
</div>

<style>
  .translation-error,
  button {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .translation-error {
    flex-wrap: wrap;
    margin-bottom: 8px;
    color: var(--muted);
    font-size: 13px;
  }
  .compact {
    flex: none;
    margin: 0;
  }
  button {
    padding: 4px;
    background: transparent;
    color: var(--link);
    border: 0;
    line-height: 1.2;
  }
  .compact button {
    padding: 8px;
  }
  button:hover {
    background: var(--control);
    color: var(--link-hover);
  }
</style>

<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import Icon from '../Icon.svelte';

  let { id }: { id: string } = $props();
  const { t } = useLanguage();
  let code: HTMLElement;
  let copied = $state(0);
  let manual = $state(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(id);
      manual = false;
      copied++;
    } catch {
      if (!code?.isConnected) return;
      window.getSelection()?.selectAllChildren(code);
      manual = true;
    }
  }
</script>

<div class="trace">
  <span>{t('Код ошибки')}</span>
  <button
    type="button"
    onclick={copy}
    title={t('Скопировать код ошибки')}
    aria-label={t('Скопировать код ошибки') + ' ' + id}
  >
    <code dir="ltr" bind:this={code}>{id}</code>
    <Icon name="copy" size={16} pulse={copied} />
  </button>
  <small role="status">
    {manual ? t('Текст выделен. Скопируйте его вручную.') : copied ? t('Скопировано') : ''}
  </small>
</div>

<style>
  .trace {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    margin: 14px auto 0;
    padding-inline: 8px;
    gap: 0 6px;
    color: var(--muted);
    font-size: 14px;
  }
  button {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    padding: 6px 8px;
    min-height: 36px;
    color: var(--link);
    background: transparent;
    border: 0;
  }
  button:hover {
    background: var(--control);
  }
  code {
    user-select: all;
    font: 13px monospace;
    overflow-wrap: anywhere;
  }
  small {
    flex-basis: 100%;
    text-align: center;
    min-height: 1.4em;
    font-size: 14px;
  }
</style>

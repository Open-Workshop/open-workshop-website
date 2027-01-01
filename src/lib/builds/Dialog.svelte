<script lang="ts">
  import type { Snippet } from 'svelte';
  import ModalDialog from '#lib/ui/ModalDialog.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  const { t } = useLanguage();
  let {
    title,
    close,
    subtitle,
    children,
    actions,
    kind = 'file',
    aside = '',
  }: {
    title: string;
    close: () => void;
    subtitle?: Snippet;
    children: Snippet;
    actions?: Snippet;
    kind?: 'file' | 'search' | 'rule' | 'all';
    aside?: string;
  } = $props();
</script>

<ModalDialog class={'build-modal ' + kind} aria-label={title} onDismiss={close}>
  <header>
    <div>
      <div class="heading">
        <h2>{title}</h2>
        {#if aside}<span>{aside}</span>{/if}
      </div>
      {#if subtitle}<div class="subtitle">{@render subtitle()}</div>{/if}
    </div>
    <button type="button" aria-label={t('Закрыть')} onclick={close}><Icon name="close" /></button>
  </header>
  <div class="body">{@render children()}</div>
  {#if actions && kind !== 'search' && kind !== 'all'}<footer>{@render actions()}</footer>{/if}
</ModalDialog>

<style>
  :global(dialog.build-modal[open]) {
    width: 580px;
    padding: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    --pad: 22px;
    max-height: calc(var(--ui-viewport-height) - 30px);
  }
  :global(dialog.build-modal.search) {
    width: 626px;
  }
  :global(dialog.build-modal.rule) {
    width: 992px;
  }
  :global(dialog.build-modal.all) {
    width: 924px;
    height: 680px;
  }
  header,
  .heading,
  .subtitle,
  footer {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  header {
    align-items: flex-start;
    justify-content: space-between;
    padding: 15px var(--pad) 0;
  }
  header > div {
    min-width: 0;
  }
  header button {
    width: 36px;
    height: 36px;
    padding: 0;
    flex: none;
  }
  h2 {
    font-size: 23px;
    margin: 0;
    line-height: 36px;
  }
  .heading {
    flex-wrap: wrap;
    gap: 2px 14px;
  }
  .subtitle,
  .heading span {
    color: var(--muted);
    font-size: 15px;
    overflow-wrap: anywhere;
  }
  .subtitle {
    margin-top: 2px;
    flex-wrap: wrap;
    gap: 3px 12px;
  }
  .subtitle :global(b) {
    color: var(--text);
  }
  .body {
    padding: 20px var(--pad) 22px;
    overflow: auto;
    min-height: 0;
    overscroll-behavior: contain;
  }
  :global(dialog.build-modal:not(.file)) header {
    padding-bottom: 15px;
    border-bottom: 1px solid var(--border);
  }
  :global(dialog.build-modal.all) .body {
    flex: 1;
    padding: 0;
  }
  footer {
    padding: 18px var(--pad);
    border-top: 1px solid var(--border);
    justify-content: flex-end;
    flex-wrap: wrap;
  }
  footer :global(button) {
    min-height: 40px;
    padding-inline: 16px;
    min-width: 100px;
    font-size: 15px;
  }
  footer :global(button.danger) {
    color: var(--danger);
    margin-right: auto;
  }
  @media (max-width: 640px) {
    :global(dialog.build-modal[open]) {
      --pad: 14px;
    }
    h2 {
      font-size: 19px;
      line-height: 1.25;
    }
    .heading {
      min-height: 36px;
    }
    header {
      padding-top: 12px;
    }
    footer {
      padding-block: 12px;
      gap: 8px;
    }
    footer :global(button) {
      padding-inline: 10px;
      min-width: 0;
      font-size: 14px;
    }
  }
</style>

<script lang="ts">
  import { confirmAge } from '#lib/age.ts';
  import { useLanguage } from '#lib/i18n/context.ts';
  import ModalDialog from './ModalDialog.svelte';
  import Icon from './Icon.svelte';
  import AgeTicket from './AgeTicket.svelte';

  const { t } = useLanguage();
  let {
    onConfirm,
    onCancel,
    context,
    modpack,
  }: {
    onConfirm: () => void | Promise<void>;
    onCancel: () => void;
    context: 'filter' | 'page' | 'preview';
    modpack: boolean;
  } = $props();

  let ticket: ReturnType<typeof AgeTicket>;
  let busy = $state(false);
  let failed = $state(false);

  async function accept() {
    if (busy) return;
    if (!confirmAge()) {
      failed = true;
      return;
    }
    failed = false;
    busy = true;
    try {
      await ticket.tear();
      await onConfirm();
    } finally {
      busy = false;
    }
  }
</script>

<ModalDialog
  class="age-confirmation"
  aria-labelledby="age-title"
  aria-describedby="age-detail age-remember"
  {busy}
  onDismiss={onCancel}
>
  <button
    class="icon-button close"
    disabled={busy}
    type="button"
    aria-label={t('Закрыть')}
    onclick={onCancel}
  >
    <Icon name="close" size={18} />
  </button>
  <AgeTicket bind:this={ticket} />
  <h2 id="age-title">{t('Вам уже есть 18 лет?')}</h2>
  <p id="age-detail">
    {#if context === 'filter'}
      {modpack
        ? t('В каталоге появятся модпаки для взрослых.')
        : t('В каталоге появятся моды для взрослых.')}
    {:else}
      {modpack
        ? t('Этот модпак предназначен только для взрослых.')
        : t('Этот мод предназначен только для взрослых.')}
    {/if}
  </p>
  {#if failed}
    <p class="error-text" role="alert">
      {t('Чтобы запомнить подтверждение, разрешите файлы cookie для этого сайта.')}
    </p>
  {/if}
  <footer>
    <button type="button" disabled={busy} onclick={onCancel}>
      {context === 'page' ? t('В каталог') : t('Отмена')}
    </button>
    <button
      type="button"
      class="primary"
      disabled={busy}
      onpointerenter={(event) => {
        if (!busy && event.pointerType === 'mouse') ticket.scan();
      }}
      onfocus={(event) => {
        if (event.currentTarget.matches(':focus-visible')) ticket.scan();
      }}
      onclick={accept}
    >
      {t('Мне есть 18 лет')}
    </button>
  </footer>
  <small id="age-remember">{t('Запомним выбор в этом браузере на год.')}</small>
</ModalDialog>

<style>
  :global(dialog.age-confirmation) {
    background: radial-gradient(ellipse 43.48% 70px at 50% 60px, #3b2a22, var(--surface));
    color: var(--text);
    text-align: center;
    border: 1px solid var(--line);
    border-radius: 9px;
    box-shadow: 0 12px 28px #00000038;
    width: 424px;
    max-width: calc(100% - 24px);
    padding: 18px 21px 17px;
    overscroll-behavior: contain;
  }
  .close {
    position: absolute;
    top: 9px;
    right: 9px;
    width: 32px;
    height: 32px;
    border-color: transparent;
    background: transparent;
    color: var(--secondary);
  }
  h2 {
    font-size: 24px;
    line-height: 29px;
    text-wrap: balance;
  }
  p {
    margin-top: 6px;
    text-wrap: balance;
    line-height: 21px;
  }
  #age-detail {
    color: var(--secondary);
  }
  footer {
    display: grid;
    grid-template-columns: 37% 1fr;
    gap: 10px;
    margin-top: 22px;
  }
  footer button {
    min-height: 44px;
    padding: 5px 8px;
    line-height: 1.25;
    text-wrap: balance;
  }
  small {
    display: block;
    margin-top: 12px;
    color: var(--muted);
    font-size: 14px;
    line-height: 18px;
    text-wrap: balance;
  }
  @media (max-width: 540px) {
    :global(dialog.age-confirmation) {
      padding-inline: 14px;
    }
    h2 {
      font-size: 22px;
      line-height: 27px;
    }
    footer {
      grid-template-columns: minmax(35%, max-content) 1fr;
      gap: 8px;
    }
    footer button {
      padding-inline: 4px;
    }
    small {
      font-size: 13px;
    }
  }
  @media (max-width: 370px) {
    h2 {
      font-size: 20px;
    }
    footer,
    p {
      font-size: 14px;
    }
  }
</style>

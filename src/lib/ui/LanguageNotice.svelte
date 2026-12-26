<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import { languages, languageTag, languageName } from '#lib/i18n/locale.ts';
  import Icon from './Icon.svelte';
  const { current, choose, t } = useLanguage();
</script>

<aside aria-label={t('Язык интерфейса')} class="language-notice">
  <strong><Icon name="globe" size={18} />{t('Продолжить на русском?')}</strong>
  <div class="choices">
    <button class="primary" type="button" onclick={() => choose(current())}>
      <Icon name="check" size={15} />{t('Да')}
    </button>
    {#each languages as code}
      {#if code !== current()}
        <button type="button" lang={languageTag[code]} onclick={() => choose(code)}>
          {languageName[code]}
        </button>
      {/if}
    {/each}
  </div>
</aside>

<style>
  .language-notice {
    display: grid;
    gap: 10px;
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 7px;
    padding: 13px;
    box-shadow: 0 6px 24px #0006;
    font-size: 15px;
  }
  strong,
  .choices {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  strong :global(svg) {
    color: var(--link);
  }
  .choices {
    flex-wrap: wrap;
    gap: 5px;
  }
  button {
    flex: auto;
    padding: 6px 10px;
    font-size: 14px;
    gap: 5px;
    min-height: 34px;
  }
  button:not(.primary) {
    color: var(--link);
  }
  @media (max-width: 500px) {
    .language-notice {
      padding: 8px 10px;
      gap: 6px;
      font-size: 14px;
    }
    button {
      padding-inline: 7px;
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    .language-notice {
      animation: enter 200ms ease-out;
    }
  }
  @keyframes enter {
    from {
      opacity: 0;
      transform: translateY(6px);
    }
  }
</style>

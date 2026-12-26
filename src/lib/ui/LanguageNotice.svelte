<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import { languages, languageTag, languageName, type Language } from '#lib/i18n/locale.ts';
  import Icon from './Icon.svelte';
  import LanguageFlag from './LanguageFlag.svelte';
  const { current, choose, t } = useLanguage();
  let draft = $state<Language>();
</script>

<aside aria-label={t('Язык интерфейса')} class="language-notice">
  <strong><LanguageFlag code={current()} width={24} />{t('Продолжить на русском?')}</strong>
  <div class="choices">
    <button class="primary" type="button" onclick={() => choose(draft ?? current(), 'notice')}>
      <Icon name="check" size={15} />{draft ? t('Сохранить') : t('Да')}
    </button>
    {#each languages as code}
      {#if code !== current()}
        <button
          type="button"
          lang={languageTag[code]}
          aria-pressed={draft === code}
          onclick={() => (draft = draft === code ? undefined : code)}
        >
          <LanguageFlag {code} width={18} />{languageName[code]}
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
    color: var(--link-hover);
    border-color: #42454e;
    background: transparent;
  }
  button[aria-pressed='true'] {
    border-color: var(--link);
    background: var(--control);
  }
  button:not(.primary):hover {
    background: var(--control);
  }
  @media (max-width: 500px) {
    .language-notice {
      padding: 8px 10px;
      gap: 6px;
      font-size: 14px;
    }
    button {
      padding-inline: 5px;
      font-size: 13px;
    }
  }
  @media (max-width: 340px) {
    .choices {
      display: grid;
      grid-template-columns: 1fr 1fr;
    }
    .primary {
      grid-column: 1 / -1;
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

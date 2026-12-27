<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  const { t } = useLanguage();
  let {
    agree = $bindable(),
    askRussia = false,
    russia = $bindable(false),
  }: { agree: boolean; askRussia?: boolean; russia?: boolean } = $props();
</script>

<label class="check">
  <input type="checkbox" bind:checked={agree} />
  <span>
    {t('Я согласен с')}
    <a href="/legal/site-rules" target="_blank" rel="noopener">{t('правилами сайта')}</a>
    {t('и на')}
    <a href="/legal/privacy-policy" target="_blank" rel="noopener">
      {t('обработку персональных данных')}
    </a>.
  </span>
</label>
{#if askRussia}
  <label class="check">
    <input type="checkbox" bind:checked={russia} />
    {t('Я нахожусь на территории РФ')}
  </label>
{/if}

<style>
  .check {
    align-items: flex-start;
    font-size: 14px;
  }
  .check input {
    margin-top: calc((1lh - 17px) / 2);
  }
</style>

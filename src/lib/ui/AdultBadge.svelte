<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  const { t } = useLanguage();
  let { adult }: { adult?: boolean } = $props();
</script>

{#if adult}<span class="adult-badge" title={t('Контент 18+')}>18+</span>{/if}

<style>
  .adult-badge {
    display: inline-block;
    vertical-align: 0.08em;
    border-radius: 3px;
    color: #ffbaba;
    border: 1px solid #88494f;
    background: #42272c;
    padding: 1px 5px;
    margin-inline-end: 6px;
    font-size: 11px;
    font-weight: 700;
    line-height: 1.25;
    white-space: nowrap;
  }
</style>

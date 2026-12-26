<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import EntityEditor from '#lib/ui/EntityEditor.svelte';
  const { t } = useLanguage();
  let { data } = $props();
</script>

<svelte:head>
  <title>{data.entity.name} {t('· Редактирование · Open Workshop')}</title><meta
    name="robots"
    content="noindex"
  />
</svelte:head>
{#key data.kind + ':' + data.entity.id}<EntityEditor {data} />{/key}

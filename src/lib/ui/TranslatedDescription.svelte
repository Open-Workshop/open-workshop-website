<script lang="ts">
  import { page } from '$app/state';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { translateWhenVisible, type Description } from '#lib/description-translation.ts';
  import { createDescriptionPreview, splitHtml } from './description-sanitizer';
  import Icon from './Icon.svelte';
  const { current, t } = useLanguage();
  let {
    kind,
    id,
    source,
    html,
    field,
  }: {
    kind: Description['kind'];
    id: number;
    source: string;
    html: string;
    field: Description['field'];
  } = $props();
  let node: HTMLDivElement;
  let height = $state(0);
  let translated = $state.raw<string[]>([]),
    partial = $state(false),
    original = $state(false);
  $effect(() => {
    let started = false;
    translated = [];
    partial = false;
    original = false;
    if (page.data.indexPublic) return;
    const preview = createDescriptionPreview(html);
    return translateWhenVisible(node, { kind, id, source, field, target: current() }, (data) => {
      if (!data?.text || data.html !== undefined) {
        partial = false;
        translated =
          data?.html && data.text !== source ? (started ? splitHtml(data.html) : [data.html]) : [];
        return;
      }
      if (!started) {
        height = node.offsetHeight;
        started = true;
      }
      const blocks = preview(data.text);
      if (blocks.length) {
        partial = true;
        translated = blocks;
      }
    });
  });
</script>

<div
  class="translated-description"
  bind:this={node}
  style:min-height={partial ? height + 'px' : undefined}
>
  {#if translated.length || partial}
    <div class="translation-line">
      <Icon name="globe" size={15} />
      <span>{original ? t('Оригинал') : partial ? t('Переводим…') : t('Машинный перевод')}</span>
      <button type="button" onclick={() => (original = !original)}>
        {original ? t('Показать перевод') : t('Показать оригинал')}
      </button>
    </div>
  {/if}
  <div class="description" class:partial={partial && !original}>
    {#if !original && translated.length}
      {#each translated as block}{@html block}{/each}
    {:else}{@html html || t('<p>Описание отсутствует.</p>')}{/if}
  </div>
</div>

<style>
  .translation-line {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    margin-bottom: 8px;
    font-size: 13px;
    color: var(--muted);
  }
  .translation-line button {
    color: var(--link);
    background: none;
    border: 0;
    padding: 4px;
    line-height: 1.2;
  }
  .translation-line button:hover {
    background: var(--control);
    color: var(--link-hover);
  }
</style>

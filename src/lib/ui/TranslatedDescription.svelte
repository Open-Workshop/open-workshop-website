<script lang="ts">
  import { page } from '$app/state';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { translateWhenVisible, type Description } from '#lib/description-translation.ts';
  import { shortText } from '#lib/description-codec.js';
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
  let translated = $state(''),
    partial = $state(''),
    original = $state(false);
  $effect(() => {
    let started = false;
    translated = '';
    partial = '';
    original = false;
    if (page.data.indexPublic) return;
    return translateWhenVisible(node, { kind, id, source, field, target: current() }, (data) => {
      if (!started && data?.text) {
        height = node.offsetHeight;
        started = true;
      }
      partial = data?.html === undefined ? (data?.text ?? '') : '';
      translated = data?.text !== source ? (data?.html ?? '') : '';
    });
  });
</script>

<div
  class="translated-description"
  bind:this={node}
  style:min-height={partial ? height + 'px' : undefined}
>
  {#if translated || partial}
    <div class="translation-line">
      <Icon name="globe" size={15} />
      <span>{original ? t('Оригинал') : partial ? t('Переводим…') : t('Машинный перевод')}</span>
      <button type="button" onclick={() => (original = !original)}>
        {original ? t('Показать перевод') : t('Показать оригинал')}
      </button>
    </div>
  {/if}
  <div class="description">
    {#if !original && partial}<div class="partial">{shortText(partial)}</div>
    {:else}{@html (!original && translated) || html || t('<p>Описание отсутствует.</p>')}{/if}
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
  .partial {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>

<script lang="ts">
  import { page } from '$app/state';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { translateWhenVisible, type Description } from '#lib/description-translation.ts';
  import { tick } from 'svelte';
  import { createDescriptionPreview } from './description-sanitizer';
  import { updateDescription, keepScroll } from './description-view';
  import TranslationRetry from './TranslationRetry.svelte';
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
  let content: HTMLDivElement;
  let attempt = $state(0);
  let failed = $state(false);
  let translated = $state(''),
    partial = $state(false),
    original = $state(false);
  let fallback = $derived(html || t('<p>Описание отсутствует.</p>'));

  async function toggle() {
    const restore = keepScroll(content);
    original = !original;
    await tick();
    restore();
  }

  // Svelte renders the original on the server and on navigation. Leave it alone
  // until a translation is visible, including when the page is indexed.
  let showingTranslation = false;
  $effect(() => {
    const active = !original && !!translated;
    if (!active && !showingTranslation) return;
    updateDescription(content, active ? translated : fallback, active && partial);
    showingTranslation = active;
  });
  $effect(() => {
    void attempt;
    let started = false;
    failed = false;
    translated = '';
    partial = false;
    original = false;
    if (page.data.readOnlyCrawler) return;
    const preview = createDescriptionPreview(html);
    return translateWhenVisible(node, { kind, id, source, field, target: current() }, (data) => {
      failed = data === null;
      if (!data?.text || data.html !== undefined) {
        partial = false;
        translated = data?.html && data.text !== source ? data.html : '';
        return;
      }
      if (!started) {
        height = node.offsetHeight;
        started = true;
      }
      const blocks = preview(data.text);
      if (blocks.length) {
        partial = true;
        translated = blocks.join('');
      }
    });
  });
</script>

<div
  class="translated-description"
  bind:this={node}
  style:min-height={partial ? height + 'px' : undefined}
>
  {#if failed}
    <TranslationRetry retry={() => attempt++} />
  {:else if translated.length || partial}
    <div class="translation-line">
      <Icon name="globe" size={15} />
      <span>{original ? t('Оригинал') : partial ? t('Переводим…') : t('Машинный перевод')}</span>
      <button type="button" onclick={toggle}>
        {original ? t('Показать перевод') : t('Показать оригинал')}
      </button>
    </div>
  {/if}
  <div class="description" bind:this={content} class:partial={partial && !original}>
    {@html fallback}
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

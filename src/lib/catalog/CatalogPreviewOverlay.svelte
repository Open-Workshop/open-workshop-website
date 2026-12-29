<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import type { CatalogCard } from '#lib/api/types.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import BottomSheet from '#lib/ui/BottomSheet.svelte';
  import CatalogPreview from './CatalogPreview.svelte';
  const { t } = useLanguage();
  let {
    card,
    mobile = false,
    mode = 'grid',
    onClose,
    href,
    selecting = false,
  }: {
    card: CatalogCard;
    mobile?: boolean;
    mode?: 'grid' | 'table';
    onClose: () => void;
    href?: string;
    selecting?: boolean;
  } = $props();
  function placePreview(node: HTMLElement) {
    const parent = node.parentElement!;
    function measure() {
      const rect = parent.getBoundingClientRect();
      const top = Math.max(
        document.querySelector('.catalog-header')?.getBoundingClientRect().bottom ?? 0,
        document.querySelector('.editor-heading')?.getBoundingClientRect().bottom ?? 0,
        document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0,
      );
      const bottomSpace = window.innerHeight - rect.bottom;
      const topSpace = rect.top - Math.max(0, top);
      const zoom = Number(getComputedStyle(document.documentElement).zoom) || 1;
      const above = bottomSpace < 220 * zoom && topSpace > bottomSpace;
      node.classList.toggle('above', above);
      node.style.maxHeight = Math.max(100, (above ? topSpace : bottomSpace) / zoom - 6) + 'px';
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(parent);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, { passive: true, capture: true });
    return {
      destroy: () => {
        observer.disconnect();
        window.removeEventListener('resize', measure);
        window.removeEventListener('scroll', measure, true);
      },
    };
  }
</script>

{#snippet action(label: string, url: string | undefined, primary = false)}
  {#if url}
    <a class:primary class:action={!primary} href={url}>{label}<Icon name="chevron" /></a>
  {:else}
    <button type="button" class="action" class:primary disabled>
      {label}<Icon name="chevron" />
    </button>
  {/if}
{/snippet}

{#snippet actions()}
  <div class="preview-actions">
    {#if card.kind === 'game'}
      {@render action(selecting ? t('Выбрать игру') : t('К каталогу игры'), href, true)}
      {@render action(t('Об игре'), href ? '/game/' + card.id : undefined)}
    {:else}
      {@render action(t('Подробнее'), href, true)}
    {/if}
  </div>
{/snippet}

{#if mobile}<BottomSheet label={t('Просмотр карточки')} {onClose}>
    <img class="sheet-image" src={card.logo} alt="" /><CatalogPreview
      {card}
      mobile
      translate={!!href}
    />
    {#snippet footer()}{@render actions()}{/snippet}
  </BottomSheet>
{:else}<div
    class="inline-preview"
    class:table-preview={mode === 'table'}
    class:row-full={mode === 'table'}
    use:placePreview
  >
    <CatalogPreview {card} {actions} translate={!!href} />
  </div>{/if}

<style>
  .inline-preview {
    position: absolute;
    display: flex;
    flex-direction: column;
    overflow: auto;
    overscroll-behavior: contain;
    z-index: 13;
    top: 100%;
    left: -1px;
    right: -1px;
    padding: 12px;
    border: 1px solid var(--focus);
    border-radius: 0 0 5px 5px;
    background: var(--card);
    box-shadow: 0 12px 24px #0007;
  }
  .inline-preview:global(.above) {
    top: auto;
    bottom: 100%;
    border-radius: 5px 5px 0 0;
  }
  .table-preview {
    width: min(600px, 100%);
    left: 0;
    right: auto;
  }
  .preview-actions {
    display: flex;
    flex-shrink: 0;
    gap: 8px;
    flex-wrap: wrap;
  }
  .preview-actions > :not(:only-child) {
    flex: 1 0 auto;
    max-width: 100%;
  }
  .sheet-image {
    max-height: 210px;
    width: 100%;
    object-fit: contain;
    border-radius: 4px;
  }
</style>

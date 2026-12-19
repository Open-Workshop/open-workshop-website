<script lang="ts">
  import { onMount } from 'svelte';
  import type Quill from 'quill';
  import 'quill/dist/quill.bubble.css';
  import { toHtml, serializeRoot } from '#lib/description-codec.js';
  let {
    value = $bindable(''),
    html = '',
    label,
    limit,
    disabled = false,
  }: { value?: string; html?: string; label: string; limit: number; disabled?: boolean } = $props();
  let container: HTMLDivElement;
  let quill: Quill | undefined;
  let source = $state(false);
  let ready = $state(false);
  onMount(() => {
    let active = true;
    import('quill').then(({ default: Quill }) => {
      if (!active) return;
      quill = new Quill(container, {
        theme: 'bubble',
        placeholder: label,
        readOnly: disabled,
        modules: {
          toolbar: [
            ['bold', 'italic', 'underline', 'strike'],
            [{ header: [1, 2, 3, false] }],
            [{ list: 'ordered' }, { list: 'bullet' }],
            ['blockquote', 'code-block', 'link', 'image'],
            ['clean'],
          ],
        },
      });
      quill.setContents(
        quill.clipboard.convert({ html: value ? toHtml(value, false) : html }),
        'silent',
      );
      quill.on('text-change', () => {
        if (!source) value = serializeRoot(quill!.root);
      });
      quill.root.setAttribute('aria-label', label);
      ready = true;
    });
    return () => {
      active = false;
    };
  });
  $effect(() => {
    if (ready) quill?.enable(!disabled);
  });
  function toggle() {
    if (source && quill) {
      quill.setContents(quill.clipboard.convert({ html: toHtml(value, false) }), 'silent');
    }
    source = !source;
  }
</script>

<div class="rich">
  <div class="rich-head">
    <span class="field-label">{label}</span>
    <div>
      <button
        type="button"
        class:active={!source}
        onclick={() => {
          if (source) toggle();
        }}
      >
        Визуально
      </button><button
        type="button"
        class:active={source}
        onclick={() => {
          if (!source) toggle();
        }}
      >
        BBCode
      </button><small class:error-text={value.length > limit}>{value.length}/{limit}</small>
    </div>
  </div>
  {#if source}<textarea
      aria-label={label}
      bind:value
      {disabled}
      maxlength={limit}
      rows={limit > 256 ? 10 : 4}></textarea>{/if}
  <div class:hide={source} class="editor-box" class:short={limit <= 256} bind:this={container}>
    {#if !ready}<p class="muted">Загрузка редактора…</p>{/if}
  </div>
</div>

<style>
  .rich {
    min-width: 0;
    display: grid;
    gap: 6px;
  }
  .rich-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .rich-head div {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .rich-head button {
    padding: 3px 8px;
    font-size: 12px;
  }
  .rich-head button.active {
    background: var(--control);
    border-color: var(--muted);
  }
  small {
    font-size: 12px;
    color: var(--muted);
  }
  .editor-box {
    border: 1px solid var(--line);
    border-radius: 4px;
    background: var(--background);
    min-height: 240px;
  }
  .editor-box.short {
    min-height: 105px;
  }
  .editor-box.hide {
    display: none;
  }
  .editor-box :global(.ql-editor) {
    min-height: inherit;
    max-height: 420px;
    overflow-y: auto;
    font-family: 'PT Sans', sans-serif;
    font-size: 15px;
    line-height: 1.55;
  }
  .editor-box :global(.ql-editor.ql-blank::before) {
    color: var(--muted);
  }
  textarea {
    width: 100%;
    resize: vertical;
    min-height: 100px;
  }
</style>

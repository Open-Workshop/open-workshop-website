<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import type Quill from 'quill';
  import 'quill/dist/quill.snow.css';
  import { toHtml, serializeRoot } from '#lib/description-codec.js';
  let {
    value = $bindable(''),
    html = '',
    label,
    limit,
    disabled = false,
    required = false,
  }: {
    value?: string;
    html?: string;
    label: string;
    limit: number;
    disabled?: boolean;
    required?: boolean;
  } = $props();
  let container: HTMLDivElement;
  let toolbar: HTMLDivElement;
  let originalSelection: { index: number; length: number } | null = null;
  let insertion = $state<'link' | 'image' | null>(null);
  let insertionUrl = $state('');
  let insertionError = $state('');
  let unsupported = $derived(/\[(?:quote=|(?:table|spoiler|hr|h[4-6])(?:[=\]\s]|$))/i.test(value));
  function insertUrl(kind: 'link' | 'image') {
    if (!quill || disabled) return;
    originalSelection = quill.getSelection(true);
    insertion = kind;
    insertionUrl = '';
    insertionError = '';
  }
  function applyUrl() {
    if (!quill || !originalSelection || !insertion) return;
    const url = insertionUrl.trim();
    try {
      if (!['https:', 'http:'].includes(new URL(url).protocol)) throw new Error();
    } catch {
      insertionError = 'Введите полный адрес http:// или https://.';
      return;
    }
    const { index, length } = originalSelection;
    if (insertion === 'image') {
      quill.insertEmbed(index, 'image', url, 'user');
      quill.setSelection(index + 1, 0, 'silent');
    } else if (length) {
      quill.formatText(index, length, 'link', url, 'user');
    } else {
      quill.insertText(index, url, 'link', url, 'user');
    }
    insertion = null;
  }
  let quill: Quill | undefined;
  let source = $state(untrack(() => unsupported));
  let ready = $state(false);
  onMount(() => {
    let active = true;
    import('quill').then(({ default: Quill }) => {
      if (!active) return;
      if (unsupported) source = true;
      quill = new Quill(container, {
        theme: 'snow',
        placeholder: label,
        readOnly: disabled,
        modules: {
          toolbar: {
            container: toolbar,
            handlers: { link: () => insertUrl('link'), image: () => insertUrl('image') },
          },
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
      quill.root.setAttribute('role', 'textbox');
      quill.root.setAttribute('aria-multiline', 'true');
      ready = true;
    });
    return () => {
      active = false;
    };
  });
  $effect(() => {
    if (unsupported) source = true;
  });
  $effect(() => {
    if (ready) quill?.enable(!disabled);
  });
  function toggle() {
    if (source && unsupported) return;
    if (source && quill) {
      quill.setContents(quill.clipboard.convert({ html: toHtml(value, false) }), 'silent');
    }
    source = !source;
  }
</script>

<div class="rich">
  <div class="rich-head">
    <span class="field-label">{label}{required ? ' *' : ''}</span>
    <div>
      <button
        type="button"
        class:active={!source}
        disabled={unsupported}
        aria-pressed={!source}
        onclick={() => {
          if (source) toggle();
        }}
      >
        Визуально
      </button><button
        type="button"
        class:active={source}
        aria-pressed={source}
        onclick={() => {
          if (!source) toggle();
        }}
      >
        BBCode
      </button><small class:error-text={value.length > limit}>{value.length}/{limit}</small>
    </div>
  </div>
  {#if unsupported}<small>
      В описании есть форматирование, которое сохраняется в режиме BBCode.
    </small>{/if}
  {#if source}<textarea
      aria-label={label}
      bind:value
      {disabled}
      maxlength={limit}
      rows={limit > 256 ? 10 : 4}></textarea>{/if}
  <div
    class:hide={source || disabled || !ready}
    class="format-toolbar"
    bind:this={toolbar}
    aria-label="Форматирование"
  >
    <span class="ql-formats">
      <button type="button" class="ql-bold" title="Полужирный" aria-label="Полужирный"
      ></button><button type="button" class="ql-italic" title="Курсив" aria-label="Курсив"
      ></button><button
        type="button"
        class="ql-underline"
        title="Подчёркнутый"
        aria-label="Подчёркнутый"
      ></button><button type="button" class="ql-strike" title="Зачёркнутый" aria-label="Зачёркнутый"
      ></button>
    </span>
    <span class="ql-formats">
      <button type="button" class="ql-header" value="1" title="Заголовок" aria-label="Заголовок"
      ></button><button
        type="button"
        class="ql-list"
        value="bullet"
        title="Список"
        aria-label="Список"
      ></button><button type="button" class="ql-blockquote" title="Цитата" aria-label="Цитата"
      ></button><button type="button" class="ql-code-block" title="Код" aria-label="Код"></button>
    </span>
    <span class="ql-formats">
      <button type="button" class="ql-link" title="Добавить ссылку" aria-label="Добавить ссылку"
      ></button><button
        type="button"
        class="ql-image"
        title="Добавить изображение"
        aria-label="Добавить изображение"
      ></button><button
        type="button"
        class="ql-clean"
        title="Очистить форматирование"
        aria-label="Очистить форматирование"
      ></button>
    </span>
  </div>
  {#if insertion && !source}<div class="url-insert stack">
      <label class="form-field">
        <span>{insertion === 'link' ? 'Адрес ссылки' : 'Адрес изображения'}</span><input
          type="url"
          bind:value={insertionUrl}
          placeholder="https://"
        />
      </label>{#if insertionError}<small class="error-text" role="alert">
          {insertionError}
        </small>{/if}
      <div class="form-row">
        <button type="button" class="primary" onclick={applyUrl}>Вставить</button><button
          type="button"
          onclick={() => (insertion = null)}
        >
          Отмена
        </button>
      </div>
    </div>{/if}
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
  .format-toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 6px;
    border: 1px solid var(--line);
    border-radius: 4px;
    background: var(--surface);
  }
  .format-toolbar :global(.ql-formats) {
    display: flex;
    gap: 2px;
    margin: 0 6px 0 0 !important;
  }
  .format-toolbar :global(button) {
    width: 32px !important;
    height: 32px !important;
    border-radius: 4px;
  }
  .format-toolbar :global(.ql-stroke) {
    stroke: var(--secondary);
  }
  .format-toolbar :global(.ql-fill) {
    fill: var(--secondary);
  }
  .format-toolbar :global(button:hover),
  .format-toolbar :global(.ql-active) {
    background: var(--control) !important;
  }
  .format-toolbar :global(.ql-active .ql-stroke) {
    stroke: var(--link) !important;
  }
  .format-toolbar :global(.ql-active .ql-fill) {
    fill: var(--link) !important;
  }
  .editor-box :global(.ql-editor img) {
    max-width: 100%;
    height: auto;
  }
  .url-insert {
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: 4px;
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
  .format-toolbar.hide,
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

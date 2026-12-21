<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { Compartment, EditorState, Transaction } from '@codemirror/state';
  import { EditorView, keymap, placeholder } from '@codemirror/view';
  import {
    defaultKeymap,
    history,
    historyKeymap,
    undo,
    redo,
    undoDepth,
    redoDepth,
  } from '@codemirror/commands';
  import { liveDescription } from './live-description';
  import { normalizeText, toHtml } from '#lib/description-codec.js';
  import Icon from './Icon.svelte';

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
  let view: EditorView | undefined;
  let ready = $state(false);
  let canUndo = $state(false);
  let canRedo = $state(false);
  let guideOpen = $state(false);
  const editing = new Compartment();
  let insertion = $state<'link' | 'image' | 'quote' | 'table' | null>(null);
  let insertionUrl = $state('');
  let insertionError = $state('');
  let columns = $state(2);
  let rows = $state(2);
  let selection: { from: number; to: number } | undefined;

  function editingState(readOnly: boolean) {
    return [
      EditorState.readOnly.of(readOnly),
      EditorView.editable.of(!readOnly),
      EditorView.contentAttributes.of({
        'aria-disabled': String(readOnly),
        'aria-readonly': String(readOnly),
      }),
    ];
  }
  function replace(from: number, to: number, text: string, anchor: number, head = anchor) {
    if (!view || disabled) return;
    view.dispatch({
      changes: { from, to, insert: text },
      selection: { anchor, head },
      scrollIntoView: true,
      userEvent: 'input.format',
    });
    view.focus();
  }
  function format(open: string, close: string, block = false) {
    if (!view || disabled) return;
    const doc = view.state.doc;
    let { from, to } = view.state.selection.main;
    if (block) {
      from = doc.lineAt(from).from;
      to = doc.lineAt(to).to;
    }
    const selected = doc.sliceString(from, to);
    const wrapped = selected.startsWith(open) && selected.endsWith(close);
    if (wrapped) {
      const inner = selected.slice(open.length, selected.length - close.length);
      replace(from, to, inner, from, from + inner.length);
    } else if (
      from >= open.length &&
      doc.sliceString(from - open.length, from) === open &&
      doc.sliceString(to, to + close.length) === close
    ) {
      replace(
        from - open.length,
        to + close.length,
        selected,
        from - open.length,
        to - open.length,
      );
    } else {
      replace(from, to, open + selected + close, from + open.length, to + open.length);
    }
  }
  function insertBlock(text: string, offset = text.length) {
    if (!view || disabled) return;
    const { from, to } = view.state.selection.main;
    const doc = view.state.doc;
    const prefix = from > 0 && doc.sliceString(from - 1, from) !== '\n' ? '\n' : '';
    const suffix = to < doc.length && doc.sliceString(to, to + 1) !== '\n' ? '\n' : '';
    replace(from, to, prefix + text + suffix, from + prefix.length + offset);
  }
  function showInsertion(kind: NonNullable<typeof insertion>) {
    if (!view || disabled) return;
    selection = view.state.selection.main;
    insertion = kind;
    insertionUrl = '';
    insertionError = '';
    rows = columns = 2;
  }
  function showDialog(node: HTMLDialogElement) {
    node.showModal();
    return { destroy: () => node.close() };
  }
  async function closeInsertion() {
    insertion = null;
    await tick();
    view?.focus();
  }
  function applyInsertion() {
    if (!view || disabled || !selection || !insertion) return;
    const { from, to } = selection;
    const selected = view.state.sliceDoc(from, to);
    view.dispatch({ selection: { anchor: from, head: to } });
    if (insertion === 'table') {
      if (
        !Number.isInteger(columns) ||
        !Number.isInteger(rows) ||
        columns < 1 ||
        columns > 12 ||
        rows < 1 ||
        rows > 30
      )
        return;
      const row = '[tr]' + '[td] [/td]'.repeat(columns) + '[/tr]';
      insertBlock(
        '[table]\n' + Array.from({ length: rows }, () => row).join('\n') + '\n[/table]',
        '[table]\n[tr][td]'.length,
      );
    } else if (insertion === 'quote') {
      const author = insertionUrl.trim().replace(/[\[\]\r\n]/g, '');
      const opening = author ? '[quote=' + author + ']' : '[quote]';
      insertBlock(opening + selected + '[/quote]', opening.length);
    } else {
      const url = insertionUrl.trim();
      try {
        if (!['https:', 'http:'].includes(new URL(url).protocol) || /[\s\[\]]/.test(url))
          throw new Error();
      } catch {
        insertionError = 'Введите полный адрес http:// или https://.';
        return;
      }
      const text =
        insertion === 'image'
          ? '[img]' + url + '[/img]'
          : '[url=' + url + ']' + (selected || url) + '[/url]';
      replace(from, to, text, from + text.length);
    }
    closeInsertion();
  }
  function list() {
    if (!view || disabled) return;
    const { from, to } = view.state.selection.main;
    const start = view.state.doc.lineAt(from).from;
    const end = view.state.doc.lineAt(to).to;
    const text =
      '[list]\n' +
      view.state
        .sliceDoc(start, end)
        .split('\n')
        .map((line) => '[*] ' + line)
        .join('\n') +
      '\n[/list]';
    replace(start, end, text, start + '[list]\n[*] '.length);
  }
  function runHistory(action: typeof undo) {
    if (view && !disabled) {
      action(view);
      view.focus();
    }
  }

  onMount(() => {
    view = new EditorView({
      parent: container,
      state: EditorState.create({
        doc: normalizeText(value),
        extensions: [
          history(),
          EditorView.lineWrapping,
          editing.of(editingState(disabled)),
          EditorView.contentAttributes.of({
            'aria-label': label,
            'aria-multiline': 'true',
            'aria-required': String(required),
            spellcheck: 'true',
          }),
          placeholder(label),
          liveDescription(),
          keymap.of([
            {
              key: 'Mod-b',
              run: () => {
                format('[b]', '[/b]');
                return true;
              },
            },
            {
              key: 'Mod-i',
              run: () => {
                format('[i]', '[/i]');
                return true;
              },
            },
            {
              key: 'Mod-u',
              run: () => {
                format('[u]', '[/u]');
                return true;
              },
            },
            {
              key: 'Mod-k',
              run: () => {
                showInsertion('link');
                return true;
              },
            },
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) value = update.state.doc.toString();
            canUndo = undoDepth(update.state) > 0;
            canRedo = redoDepth(update.state) > 0;
          }),
          EditorView.theme(
            {
              '&': { backgroundColor: 'transparent', color: 'var(--text)' },
              '&.cm-focused': { outline: 'none' },
              '.cm-scroller': { fontFamily: 'inherit', fontSize: '15px', lineHeight: '1.55' },
              '.cm-content': {
                caretColor: 'var(--text)',
                padding: '12px 10px',
                minHeight: 'inherit',
              },
              '.cm-line': { padding: '0', overflowWrap: 'anywhere' },
              '.cm-cursor': { borderLeftColor: 'var(--text)' },
              '.cm-placeholder': { color: 'var(--muted)' },
            },
            { dark: true },
          ),
        ],
      }),
    });
    ready = true;
    return () => {
      view?.destroy();
      view = undefined;
    };
  });

  $effect(() => {
    if (ready && view) view.dispatch({ effects: editing.reconfigure(editingState(disabled)) });
  });
  $effect(() => {
    const next = normalizeText(value);
    if (ready && view && untrack(() => view!.state.doc.toString()) !== next) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: next },
        annotations: Transaction.addToHistory.of(false),
      });
    }
  });
  const tools: {
    label: string;
    text?: string;
    icon?: string;
    style?: string;
    action: () => void;
  }[][] = [
    [
      { label: 'Полужирный', text: 'B', style: 'bold', action: () => format('[b]', '[/b]') },
      { label: 'Курсив', text: 'I', style: 'italic', action: () => format('[i]', '[/i]') },
      { label: 'Подчёркнутый', text: 'U', style: 'underline', action: () => format('[u]', '[/u]') },
      {
        label: 'Зачёркнутый',
        text: 'S',
        style: 'strike',
        action: () => format('[strike]', '[/strike]'),
      },
    ],
    [
      { label: 'Заголовок', text: 'H₂', action: () => format('[h2]', '[/h2]', true) },
      { label: 'Список', icon: 'table', action: list },
      { label: 'Цитата', text: '❝', action: () => showInsertion('quote') },
      { label: 'Блок кода', text: '</>', action: () => format('[code]\n', '\n[/code]', true) },
      { label: 'Таблица', icon: 'table-grid', action: () => showInsertion('table') },
    ],
    [
      { label: 'Добавить ссылку', icon: 'link', action: () => showInsertion('link') },
      { label: 'Добавить изображение', icon: 'image', action: () => showInsertion('image') },
      { label: 'Спойлер', icon: 'eye-off', action: () => format('[spoiler]', '[/spoiler]') },
      { label: 'Разделитель', icon: 'minus', action: () => insertBlock('[hr]') },
    ],
  ];
  const guideSections: {
    title: string;
    examples: { source: string; shortcut?: string; image?: boolean }[];
  }[] = [
    {
      title: 'Текст',
      examples: [
        { source: '[b]Жирный[/b]', shortcut: 'Ctrl+B' },
        { source: '[i]Курсив[/i]', shortcut: 'Ctrl+I' },
        { source: '[u]Подчёркнутый[/u]', shortcut: 'Ctrl+U' },
        { source: '[strike]Зачёркнутый[/strike]' },
        { source: '[spoiler]Спойлер[/spoiler]' },
      ],
    },
    {
      title: 'Структура',
      examples: [
        { source: '[h2]Заголовок[/h2]' },
        { source: '[list]\n[*] Первый пункт\n[*] Второй пункт\n[/list]' },
        { source: '[quote=Автор]Цитата[/quote]' },
        { source: '[code]\nprint("Hello")\n[/code]' },
        { source: '[table]\n[tr][td]A[/td][td]B[/td][/tr]\n[/table]' },
        { source: '[hr]' },
      ],
    },
    {
      title: 'Ссылки и изображения',
      examples: [
        { source: '[url=https://openworkshop.miskler.ru]Open Workshop[/url]', shortcut: 'Ctrl+K' },
        {
          source: '[img]https://openworkshop.miskler.ru/assets/images/favicon.png[/img]',
          image: true,
        },
      ],
    },
  ];

  let dialogTitle = $derived(
    insertion === 'table'
      ? 'Вставить таблицу'
      : insertion === 'quote'
        ? 'Вставить цитату'
        : insertion === 'image'
          ? 'Вставить изображение'
          : 'Вставить ссылку',
  );
</script>

<div class="rich">
  <div class="rich-head">
    <span class="field-label">{label}{required ? ' *' : ''}</span>
  </div>
  <div class="editor-surface">
    <div
      class="format-toolbar"
      role="toolbar"
      tabindex="-1"
      aria-label="Форматирование"
      onpointerdown={(event) => {
        if (
          event.pointerType === 'mouse' &&
          event.target instanceof Element &&
          event.target.closest('button')
        )
          event.preventDefault();
      }}
    >
      {#each tools as group}
        <div class="format-group">
          {#each group as tool (tool.label)}
            <button
              type="button"
              title={tool.label}
              aria-label={tool.label}
              disabled={disabled || !ready}
              onclick={tool.action}
            >
              {#if tool.icon}<Icon name={tool.icon} />
              {:else}<span class={tool.style || 'symbol'}>{tool.text}</span>{/if}
            </button>
          {/each}
        </div>
      {/each}
      <div class="format-group history-controls">
        <button
          type="button"
          title="Отменить (Ctrl+Z)"
          aria-label="Отменить форматирование"
          disabled={disabled || !canUndo}
          onclick={() => runHistory(undo)}
        >
          <Icon name="undo" />
        </button>
        <button
          type="button"
          title="Повторить (Ctrl+Shift+Z)"
          aria-label="Повторить форматирование"
          disabled={disabled || !canRedo}
          onclick={() => runHistory(redo)}
        >
          <Icon name="redo" />
        </button>
      </div>
    </div>
    <div class="editor-box" class:short={limit <= 256} bind:this={container}></div>
    {#if !ready}<div class="initial-text description" class:short={limit <= 256}>
        {#if html}{@html html}{:else}{label}{/if}
      </div>{/if}
    <div class="editor-status">
      <div class="status-bubble">
        <button
          type="button"
          class="guide-toggle"
          title="Гайд по форматированию"
          aria-label="Гайд по форматированию"
          onclick={() => (guideOpen = true)}
        >
          <Icon name="help" size={19} />
        </button>
        <small
          class:error-text={value.length > limit}
          class:over-limit={value.length > limit}
          title="Символов с учётом разметки"
        >
          {value.length}/{limit}
        </small>
      </div>
    </div>
  </div>
</div>

{#if insertion}<dialog
    class="format-dialog"
    use:showDialog
    aria-label={dialogTitle}
    oncancel={(event) => {
      event.preventDefault();
      closeInsertion();
    }}
    onkeydown={(event) => {
      if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
        event.preventDefault();
        applyInsertion();
      }
    }}
  >
    <section class="panel stack">
      <h2>{dialogTitle}</h2>
      {#if insertion === 'table'}
        <div class="table-size">
          <label class="form-field">
            <span>Столбцы</span><input
              type="number"
              min="1"
              max="12"
              required
              bind:value={columns}
            />
          </label>
          <label class="form-field">
            <span>Строки</span><input type="number" min="1" max="30" required bind:value={rows} />
          </label>
        </div>
      {:else}
        <label class="form-field">
          <span>{insertion === 'quote' ? 'Автор (необязательно)' : 'Адрес'}</span>
          <input
            type={insertion === 'quote' ? 'text' : 'url'}
            bind:value={insertionUrl}
            placeholder={insertion === 'quote' ? '' : 'https://…'}
            required={insertion !== 'quote'}
          />
        </label>
      {/if}
      {#if insertionError}<small class="error-text" role="alert">{insertionError}</small>{/if}
      <div class="format-actions">
        <button type="button" onclick={closeInsertion}>Отмена</button>
        <button type="button" class="primary" onclick={applyInsertion}>Вставить</button>
      </div>
    </section>
  </dialog>{/if}

{#if guideOpen}<dialog
    class="format-dialog guide-dialog"
    use:showDialog
    aria-label="Гайд по форматированию"
    oncancel={(event) => {
      event.preventDefault();
      guideOpen = false;
    }}
  >
    <section class="panel guide-panel">
      <header class="guide-heading">
        <h2>Форматирование</h2>
        <button type="button" aria-label="Закрыть гайд" onclick={() => (guideOpen = false)}>
          <Icon name="close" />
        </button>
      </header>
      <div class="guide-scroll">
        <p class="guide-intro">
          Выделите текст и выберите инструмент на панели. Нажмите на оформленный фрагмент, чтобы
          изменить его BBCode.
        </p>
        <div class="guide-columns" aria-hidden="true">
          <span>Результат</span><span>BBCode</span>
        </div>
        {#each guideSections as section}
          <section class="guide-section">
            <h3>{section.title}</h3>
            {#each section.examples as example}
              <div class="guide-example">
                <div class="guide-result description">
                  {#if example.image}
                    <img src="/assets/images/favicon.png" alt="Open Workshop" />
                  {:else if example.shortcut === 'Ctrl+K'}
                    <span class="guide-link">Open Workshop</span>
                  {:else}
                    <div>{@html toHtml(example.source, false)}</div>
                  {/if}
                </div>
                <div class="guide-source">
                  <code>{example.source}</code>
                  {#if example.shortcut}<kbd>{example.shortcut}</kbd>{/if}
                </div>
              </div>
            {/each}
          </section>
        {/each}
      </div>
      <footer class="guide-footer">
        <span>Отменить <kbd>Ctrl+Z</kbd></span><span>Повторить <kbd>Ctrl+Shift+Z</kbd></span>
      </footer>
    </section>
  </dialog>{/if}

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
    gap: 8px;
  }
  small {
    font-size: 12px;
    color: var(--muted);
  }
  .editor-surface {
    position: relative;
    border: 1px solid var(--line);
    border-radius: 5px;
    min-width: 0;
    background: var(--background);
  }
  .editor-status {
    display: flex;
    justify-content: flex-end;
    padding: 0 8px 7px;
    position: sticky;
    bottom: var(--editor-status-bottom, 7px);
    z-index: 2;
    pointer-events: none;
  }
  .status-bubble {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 999px;
    padding: 3px 7px 3px 3px;
    pointer-events: auto;
    box-shadow: 0 5px 12px #0004;
  }
  .guide-toggle {
    display: grid;
    place-items: center;
    width: 27px;
    height: 27px;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: 50%;
    color: var(--secondary);
    background: transparent;
  }
  .guide-toggle:hover {
    background: var(--control);
    color: var(--text);
  }
  .status-bubble small {
    font-variant-numeric: tabular-nums;
    padding: 2px 6px;
  }
  .status-bubble .over-limit {
    background: #6e303a;
    color: #ffb7b7;
    border-radius: 999px;
  }
  .editor-surface:focus-within {
    border-color: #7c91aa;
  }
  .format-toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 7px;
    padding: 6px;
    background: var(--surface);
    border-bottom: 1px solid var(--line);
    border-radius: 5px 5px 0 0;
  }
  .format-group {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .format-group + .format-group {
    border-left: 1px solid var(--line);
    padding-left: 6px;
  }
  .format-toolbar button {
    display: grid;
    place-items: center;
    flex: none;
    width: 31px;
    height: 32px;
    min-height: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--secondary);
    font:
      700 18px 'PT Sans',
      sans-serif;
  }
  .format-toolbar button:hover:enabled {
    color: var(--text);
    background: var(--control);
  }
  .italic {
    font-family: Georgia, serif;
    font-style: italic;
  }
  .underline {
    text-decoration: underline;
  }
  .strike {
    text-decoration: line-through;
  }
  .bold {
    font-weight: 700;
  }
  .symbol {
    font-weight: 700;
    font-size: 16px;
  }
  .history-controls {
    margin-left: auto;
  }
  .editor-box:empty {
    display: none;
  }
  .editor-box,
  .initial-text {
    min-height: 240px;
    min-width: 0;
  }
  .editor-box.short,
  .initial-text.short {
    min-height: 105px;
  }
  .editor-box :global(.cm-editor) {
    min-height: inherit;
  }
  .editor-box :global(.cm-scroller) {
    max-height: 540px;
    min-height: inherit;
    overflow: auto;
  }
  .editor-box.short :global(.cm-scroller) {
    max-height: 320px;
  }
  .editor-box :global(.live-bbcode-preview) {
    cursor: text;
    color: inherit;
  }
  .editor-box :global(.live-bbcode-preview.inline) {
    display: inline;
  }
  .editor-box :global(.live-bbcode-preview.block) {
    display: block;
    padding: 0;
  }
  .editor-box :global(.live-bbcode-preview.block-editing) {
    overflow: hidden;
    cursor: default;
    opacity: 0.8;
  }
  .editor-box :global(.live-bbcode-preview.block-editing > p:has(> img:only-child)) {
    height: 100%;
    display: flex;
    align-items: flex-start;
  }
  .editor-box :global(.live-bbcode-preview.block-editing img) {
    max-height: 100%;
  }
  .editor-box :global(.live-bbcode-preview.block > :first-child) {
    margin-top: 0;
  }
  .editor-box :global(.live-bbcode-preview.block:has(> hr)) {
    padding-block: 8px;
  }
  .editor-box :global(.live-bbcode-preview.block > :last-child) {
    margin-bottom: 0;
  }
  .editor-box :global(.live-bbcode-preview img) {
    max-width: 100%;
    max-height: 420px;
    object-fit: contain;
    vertical-align: middle;
  }
  .editor-box :global(.live-bbcode-preview table) {
    white-space: normal;
  }
  .editor-box :global(.live-bbcode-preview a) {
    cursor: text;
  }
  .editor-box :global(.live-bbcode-source) {
    color: #b2c6e4;
  }
  .initial-text {
    white-space: pre-wrap;
    color: var(--muted);
    padding: 12px;
    max-height: 540px;
    overflow: auto;
  }
  .format-dialog {
    width: min(440px, calc(100% - 24px));
    padding: 0;
    color: var(--text);
    background: transparent;
    border: 0;
  }
  .format-dialog::backdrop {
    background: #000a;
  }
  .guide-dialog {
    width: min(720px, calc(100% - 24px));
    max-height: calc(100dvh / 1.2 - 24px);
    overflow: hidden;
  }
  .guide-panel {
    display: flex;
    flex-direction: column;
    max-height: calc(100dvh / 1.2 - 24px);
    padding: 0;
    overflow: hidden;
  }
  .guide-heading {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 14px 18px;
    border-bottom: 1px solid var(--line);
  }
  .guide-heading button {
    padding: 7px;
  }
  .guide-scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 14px 18px 18px;
  }
  .guide-intro {
    margin: 0 0 16px;
    color: var(--secondary);
  }
  .guide-columns,
  .guide-example {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    gap: 16px;
    align-items: center;
  }
  .guide-columns {
    color: var(--muted);
    font-size: 12px;
    padding: 0 0 5px;
  }
  .guide-section h3 {
    font-size: 13px;
    color: var(--secondary);
    margin: 0;
    padding: 8px 0;
    border-bottom: 1px solid var(--line);
  }
  .guide-section + .guide-section {
    margin-top: 12px;
  }
  .guide-example {
    padding: 9px 0;
    border-bottom: 1px solid var(--border);
  }
  .guide-result {
    min-width: 0;
    color: var(--text);
  }
  .guide-result :global(p),
  .guide-result :global(h2),
  .guide-result :global(ul),
  .guide-result :global(blockquote),
  .guide-result :global(pre) {
    margin: 0;
  }
  .guide-link {
    color: var(--link);
  }
  .guide-result :global(h2) {
    font-size: 19px;
  }
  .guide-result :global(ul) {
    padding-left: 18px;
  }
  .guide-result img {
    width: 46px;
    height: 46px;
    object-fit: contain;
  }
  .guide-source {
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .guide-source code {
    color: var(--secondary);
    background: var(--background);
    border-radius: 4px;
    padding: 6px 8px;
    font-size: 12px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    max-width: 100%;
  }
  kbd {
    padding: 2px 5px;
    border: 1px solid var(--line);
    border-radius: 4px;
    font-size: 11px;
    color: var(--muted);
    white-space: nowrap;
  }
  .guide-footer {
    display: flex;
    gap: 14px;
    flex-wrap: wrap;
    padding: 10px 18px;
    border-top: 1px solid var(--line);
    color: var(--secondary);
    font-size: 12px;
  }
  .format-dialog .panel h2 {
    margin: 0;
  }
  .table-size {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .format-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
  @media (max-width: 430px) {
    .guide-columns {
      display: none;
    }
    .guide-example {
      grid-template-columns: 1fr;
      gap: 7px;
    }
    .guide-heading,
    .guide-scroll,
    .guide-footer {
      padding-inline: 12px;
    }
    .format-toolbar {
      gap: 3px;
    }
    .format-toolbar button {
      width: 27px;
      height: 30px;
    }
    .format-group + .format-group {
      padding-left: 4px;
    }
    .history-controls {
      margin-left: 0;
    }
  }
</style>

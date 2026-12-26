<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import { toHtml } from '#lib/description-codec.js';
  import Icon from './Icon.svelte';

  let { onClose }: { onClose: () => void } = $props();
  const { t } = useLanguage();
  type Example = {
    name: string;
    icon: string;
    source: string;
    help: string;
    note?: string;
    shortcut?: string;
    image?: boolean;
  };
  const sections: { title: string; examples: Example[] }[] = [
    {
      title: t('Текст'),
      examples: [
        {
          name: t('Жирный'),
          icon: 'bold',
          source: t('[b]Жирный[/b]'),
          help: t('Выделите текст и нажмите B на панели форматирования.'),
          shortcut: 'Ctrl+B',
        },
        {
          name: t('Курсив'),
          icon: 'italic',
          source: t('[i]Курсив[/i]'),
          help: t('Выделите текст и нажмите I на панели форматирования.'),
          shortcut: 'Ctrl+I',
        },
        {
          name: t('Подчёркнутый'),
          icon: 'underline',
          source: t('[u]Подчёркнутый[/u]'),
          help: t('Подчеркните выделенный текст кнопкой U.'),
          shortcut: 'Ctrl+U',
        },
        {
          name: t('Зачёркнутый'),
          icon: 'strike',
          source: t('[strike]Зачёркнутый[/strike]'),
          help: t('Зачеркните выделенный текст кнопкой S.'),
        },
        {
          name: t('Спойлер'),
          icon: 'eye-off',
          source: t('[spoiler]Скрытый текст[/spoiler]'),
          help: t('Выделите часть текста и выберите спойлер.'),
          note: t('Наведите курсор на спойлер, чтобы прочитать текст.'),
        },
      ],
    },
    {
      title: t('Структура'),
      examples: [
        {
          name: t('Заголовок'),
          icon: 'heading',
          source: t('[h2]Заголовок[/h2]'),
          help: t(
            'Поместите курсор на строку и нажмите H₂. Заголовки помогают разделить описание.',
          ),
          note: t('Доступны уровни от [h1] до [h6].'),
        },
        {
          name: t('Список'),
          icon: 'table',
          source: t('[list]\n[*] Первый пункт\n[*] Второй пункт\n[/list]'),
          help: t('Выделите строки и нажмите кнопку списка на панели форматирования.'),
          note: t('Каждый пункт начинается с [*].'),
        },
        {
          name: t('Цитата'),
          icon: 'quote',
          source: t('[quote=Автор]Цитата[/quote]'),
          help: t('Выделите текст и нажмите кнопку цитаты. При необходимости укажите автора.'),
        },
        {
          name: t('Код'),
          icon: 'code',
          source: '[code]\nprint("Hello")\n[/code]',
          help: t('Выделите фрагмент и нажмите кнопку кода. Пробелы и переносы строк сохраняются.'),
        },
        {
          name: t('Таблица'),
          icon: 'table-grid',
          source: '[table]\n[tr][td]A[/td][td]B[/td][/tr]\n[/table]',
          help: t('Нажмите кнопку таблицы и выберите число строк и столбцов.'),
          note: t('[tr] обозначает строку, [td] — ячейку.'),
        },
        {
          name: t('Разделитель'),
          icon: 'minus',
          source: '[hr]',
          help: t('Нажмите кнопку разделителя или вставьте [hr] на отдельной строке.'),
        },
      ],
    },
    {
      title: t('Ссылки и изображения'),
      examples: [
        {
          name: t('Ссылка'),
          icon: 'link',
          source: '[url=https://openworkshop.miskler.ru]Open Workshop[/url]',
          help: t('Выделите текст ссылки, нажмите значок цепочки и введите адрес.'),
          shortcut: 'Ctrl+K',
        },
        {
          name: t('Изображение'),
          icon: 'image',
          source: '[img]https://openworkshop.miskler.ru/assets/images/favicon.png[/img]',
          help: t('Нажмите значок изображения и вставьте прямой URL картинки.'),
          image: true,
        },
      ],
    },
  ];
  const all = sections.flatMap((section) => section.examples);
  let query = $state('');
  let name = $state(t('Жирный'));
  let copied = $state<'idle' | 'done' | 'failed'>('idle');
  let filtered = $derived(
    sections
      .map((section) => ({
        ...section,
        examples: section.examples.filter((example) =>
          `${example.name} ${example.source} ${example.help} ${section.title}`
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
        ),
      }))
      .filter((section) => section.examples.length),
  );
  let visible = $derived(filtered.flatMap((section) => section.examples));
  let active = $derived(visible.find((example) => example.name === name) ?? visible[0]);
  let index = $derived(active ? all.indexOf(active) : -1);
  let content: HTMLDivElement;
  let source = $state<HTMLElement>();
  let dialog: HTMLDialogElement;
  let closeButton: HTMLButtonElement;
  let copyRequest = 0;
  function choose(next: string) {
    copyRequest++;
    copied = 'idle';
    name = next;
    content?.scrollTo({ top: 0 });
  }
  function clearSearch() {
    query = '';
    choose(name);
  }
  function navigate(next: Example) {
    query = '';
    choose(next.name);
  }
  function show(node: HTMLDialogElement) {
    node.showModal();
    closeButton?.focus({ preventScroll: true });
    return { destroy: () => node.close() };
  }
  async function copyExample() {
    if (!active) return;
    const request = ++copyRequest;
    const text = active.source;
    try {
      await navigator.clipboard.writeText(text);
      if (request === copyRequest) copied = 'done';
    } catch {
      if (request !== copyRequest) return;
      const selection = window.getSelection();
      const range = document.createRange();
      if (!source) return;
      range.selectNodeContents(source);
      selection?.removeAllRanges();
      selection?.addRange(range);
      copied = 'failed';
    }
  }
</script>

{#snippet toolIcon(icon: string)}
  {#if ['bold', 'italic', 'underline', 'strike', 'heading', 'quote', 'code'].includes(icon)}
    <span
      class="tool-glyph"
      class:italic={icon === 'italic'}
      class:underline={icon === 'underline'}
      class:strike={icon === 'strike'}
    >
      {(
        {
          bold: 'B',
          italic: 'I',
          underline: 'U',
          strike: 'S',
          heading: 'H₂',
          quote: '❝',
          code: '‹/›',
        } as Record<string, string>
      )[icon]}
    </span>
  {:else}<Icon name={icon} size={17} />{/if}
{/snippet}

<dialog
  bind:this={dialog}
  use:show
  class="guide-dialog"
  aria-label={t('Гайд по форматированию')}
  oncancel={(event) => {
    event.preventDefault();
    onClose();
  }}
  onclick={(event) => {
    if (event.target === dialog) onClose();
  }}
>
  <section class="guide-panel">
    <header>
      <h2>{t('Форматирование')}</h2>
      <button
        type="button"
        bind:this={closeButton}
        aria-label={t('Закрыть гайд')}
        onclick={onClose}
      >
        <Icon name="close" />
      </button>
    </header>
    <div class="guide-layout">
      <aside class="guide-sidebar">
        <div class="guide-search">
          <Icon name="search" size={16} /><input
            type="search"
            aria-label={t('Найти форматирование')}
            placeholder={t('Найти форматирование')}
            bind:value={query}
            oninput={() => {
              copyRequest++;
              copied = 'idle';
              content?.scrollTo({ top: 0 });
            }}
          />{#if query}<button type="button" aria-label={t('Очистить поиск')} onclick={clearSearch}>
              <Icon name="close" size={15} />
            </button>{/if}
        </div>
        <nav aria-label={t('Инструменты форматирования')}>
          {#each filtered as section}
            <div class="guide-group">
              <span>{section.title}</span>{#each section.examples as example}
                <button
                  type="button"
                  class:active={active?.name === example.name}
                  aria-current={active?.name === example.name ? 'true' : undefined}
                  onclick={() => choose(example.name)}
                >
                  {@render toolIcon(example.icon)}{example.name}
                </button>
              {/each}
            </div>
          {/each}
        </nav>
        <label class="mobile-choice">
          <span>{t('Раздел')}</span><select
            aria-label={t('Раздел форматирования')}
            value={active?.name ?? ''}
            onchange={(event) => choose(event.currentTarget.value)}
            disabled={!visible.length}
          >
            {#each filtered as section}<optgroup label={section.title}>
                {#each section.examples as example}<option value={example.name}>
                    {example.name}
                  </option>{/each}
              </optgroup>{/each}
            {#if !visible.length}<option value="">{t('Нет результатов')}</option>{/if}
          </select>
        </label>
      </aside>
      <div class="guide-content" bind:this={content}>
        {#if active}
          <h3>{active.name}</h3>
          <p class="guide-help">{active.help}</p>
          <div class="guide-example">
            <span>{t('Результат')}</span>
            <div class="guide-result description">
              {#if active.image}<img
                  src="/assets/images/favicon.png"
                  alt="Open Workshop"
                />{:else if active.icon === 'link'}<span class="guide-link">
                  Open Workshop
                </span>{:else}<div>{@html toHtml(active.source, false)}</div>{/if}
            </div>
          </div>
          <div class="guide-example">
            <span>BBCode</span>
            <div class="guide-source">
              <pre bind:this={source}><code>{active.source}</code></pre>
              <div class="copy-row">
                <button type="button" onclick={copyExample}>
                  <Icon name={copied === 'done' ? 'check' : 'copy'} size={16} />{copied === 'done'
                    ? t('Скопировано')
                    : t('Копировать')}
                </button>{#if active.shortcut}<kbd>{active.shortcut}</kbd>{/if}
              </div>
              {#if copied === 'failed'}<small role="status">
                  {t('Текст выделен. Скопируйте его вручную.')}
                </small>{/if}
            </div>
          </div>
          {#if active.note}<p class="guide-note">{active.note}</p>{/if}
          <div class="guide-navigation">
            {#if index > 0}<button
                class="previous"
                type="button"
                onclick={() => navigate(all[index - 1])}
              >
                <Icon name="chevron" size={16} />{all[index - 1].name}
              </button>{/if}
            {#if index < all.length - 1}<button
                class="next"
                type="button"
                onclick={() => navigate(all[index + 1])}
              >
                {all[index + 1].name}<Icon name="chevron" size={16} />
              </button>{/if}
          </div>
        {:else}<div class="guide-empty">
            <Icon name="search" size={32} /><strong>{t('Ничего не найдено')}</strong><button
              type="button"
              onclick={clearSearch}
            >
              {t('Очистить поиск')}
            </button>
          </div>{/if}
      </div>
    </div>
    <footer>
      <span>{t('Отмена')} <kbd>Ctrl+Z</kbd></span><span>{t('Повтор')} <kbd>Ctrl+Shift+Z</kbd></span>
    </footer>
  </section>
</dialog>

<style>
  .guide-dialog {
    width: min(810px, calc(100% - 24px));
    max-height: calc(100dvh / 1.2 - 24px);
    border: 0;
    padding: 0;
    background: transparent;
    color: var(--text);
    overflow: hidden;
  }
  .guide-dialog::backdrop {
    background: #000a;
  }
  .guide-panel {
    display: flex;
    flex-direction: column;
    height: min(690px, calc(100dvh / 1.2 - 24px));
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 6px;
    overflow: hidden;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 14px 18px;
    border-bottom: 1px solid var(--line);
    gap: 12px;
  }
  header h2 {
    margin: 0;
    font-size: 22px;
  }
  header button {
    padding: 7px;
  }
  .guide-layout {
    min-height: 0;
    flex: 1;
    display: grid;
    grid-template-columns: 220px minmax(0, 1fr);
  }
  .guide-sidebar {
    padding: 12px;
    border-right: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
  }
  .guide-search {
    display: flex;
    align-items: center;
    gap: 7px;
    border: 1px solid var(--border);
    background: var(--background);
    border-radius: 4px;
    padding: 0 8px;
    color: var(--muted);
  }
  .guide-search:focus-within {
    border-color: var(--focus);
  }
  .guide-search input {
    background: none;
    border: 0;
    width: 100%;
    min-width: 0;
    padding: 8px 0;
    outline: 0;
    font-size: 13px;
  }
  .guide-search input::-webkit-search-cancel-button {
    display: none;
  }
  .guide-search button {
    padding: 3px;
    border: 0;
    background: transparent;
  }
  nav {
    overflow-y: auto;
    display: grid;
    gap: 8px;
    align-content: start;
  }
  .guide-group {
    display: grid;
    gap: 2px;
  }
  .guide-group > span {
    padding: 3px 8px;
    font-size: 12px;
    color: var(--muted);
    font-weight: bold;
  }
  .guide-group button {
    border: 0;
    padding: 7px 9px;
    background: transparent;
    justify-content: flex-start;
    text-align: left;
    min-height: 34px;
  }
  .guide-group button:hover,
  .guide-group button.active {
    background: var(--control);
  }
  .guide-group button.active {
    font-weight: bold;
    box-shadow: inset 2px 0 var(--link);
  }
  .tool-glyph {
    display: inline-grid;
    place-items: center;
    width: 17px;
    color: var(--secondary);
    font-weight: bold;
    flex: none;
  }
  .tool-glyph.italic {
    font-family: Georgia, serif;
    font-style: italic;
  }
  .tool-glyph.underline {
    text-decoration: underline;
  }
  .tool-glyph.strike {
    text-decoration: line-through;
  }
  .mobile-choice {
    display: none;
  }
  .guide-content {
    padding: 20px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }
  .guide-content h3 {
    margin: 0;
    font-size: 24px;
  }
  .guide-help,
  .guide-note {
    margin: 0;
    color: var(--secondary);
  }
  .guide-note {
    font-size: 13px;
    color: var(--muted);
  }
  .guide-example {
    display: grid;
    gap: 7px;
    min-width: 0;
  }
  .guide-example > span {
    color: var(--muted);
    font-size: 13px;
  }
  .guide-result,
  .guide-source {
    background: var(--background);
    border: 1px solid var(--line);
    border-radius: 5px;
    padding: 14px;
    min-width: 0;
  }
  .guide-result {
    min-height: 100px;
    display: flex;
    align-items: center;
    color: var(--text);
  }
  .guide-result > div {
    width: 100%;
  }
  .guide-result img {
    width: 64px;
    height: 64px;
    object-fit: contain;
  }
  .guide-result :global(p),
  .guide-result :global(h2),
  .guide-result :global(ul),
  .guide-result :global(blockquote),
  .guide-result :global(pre) {
    margin: 0;
  }
  .guide-result :global(ul) {
    padding-left: 18px;
  }
  .guide-link {
    color: var(--link);
  }
  .guide-source {
    display: grid;
    gap: 10px;
  }
  .guide-source pre {
    margin: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    color: var(--secondary);
    font-size: 13px;
  }
  .copy-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  .copy-row button {
    padding: 6px 10px;
    background: var(--card);
  }
  .copy-row button:hover {
    background: var(--control);
  }
  kbd {
    white-space: nowrap;
    color: var(--muted);
    border: 1px solid var(--line);
    border-radius: 4px;
    padding: 2px 5px;
    font-size: 11px;
  }
  .guide-source small {
    color: var(--muted);
  }
  .guide-navigation {
    display: flex;
    justify-content: space-between;
    gap: 6px;
    border-top: 1px solid var(--line);
    padding-top: 9px;
  }
  .guide-navigation button {
    border: 0;
    background: transparent;
    color: var(--link);
    padding: 6px;
  }
  .guide-navigation button:hover {
    background: var(--control);
  }
  .guide-navigation .previous :global(svg) {
    transform: rotate(180deg);
  }
  .guide-navigation .next {
    margin-left: auto;
  }
  .guide-empty {
    flex: 1;
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 15px;
    color: var(--muted);
  }
  footer {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    padding: 10px 18px;
    border-top: 1px solid var(--line);
    color: var(--secondary);
    font-size: 12px;
  }
  @media (max-width: 760px) {
    .guide-layout {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr);
    }
    .guide-sidebar {
      border-right: 0;
      border-bottom: 1px solid var(--line);
    }
    nav {
      display: none;
    }
    .mobile-choice {
      display: grid;
      gap: 5px;
      font-size: 13px;
      color: var(--muted);
    }
    .mobile-choice select {
      width: 100%;
      color: var(--text);
    }
    .guide-content {
      padding: 14px;
      gap: 14px;
    }
    header,
    footer {
      padding-inline: 12px;
    }
  }
</style>

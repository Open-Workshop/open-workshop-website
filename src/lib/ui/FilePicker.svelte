<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import { archiveAccept, archiveFormats, archiveSuffix, validArchiveStem } from '#lib/archive.ts';
  import Icon from './Icon.svelte';
  const { t, formatSize } = useLanguage();
  let {
    file = $bindable<File | null>(null),
    label,
    accept: allowedTypes,
    archive = false,
    compact = false,
    action = false,
    disabled = false,
    required = false,
  }: {
    file?: File | null;
    label: string;
    accept?: string;
    archive?: boolean;
    compact?: boolean;
    action?: boolean;
    disabled?: boolean;
    required?: boolean;
  } = $props();
  const accept = $derived(archive ? archiveAccept : allowedTypes);
  let input: HTMLInputElement;
  let dragging = $state(false);
  let error = $state('');
  function matches(candidate: File) {
    return (
      !accept ||
      accept.split(',').some((raw) => {
        const spec = raw.trim().toLowerCase();
        return spec.startsWith('.')
          ? candidate.name.toLowerCase().endsWith(spec)
          : spec.endsWith('/*')
            ? candidate.type.startsWith(spec.slice(0, -1))
            : candidate.type === spec;
      })
    );
  }
  function choose(candidate: File | null) {
    if (!candidate) return;
    if (!matches(candidate)) {
      error = t('Формат файла не поддерживается.');
      return;
    }
    if (archive) {
      const suffix = archiveSuffix(candidate.name);
      if (
        Array.from(candidate.name).length > 255 ||
        !validArchiveStem(candidate.name.slice(0, -suffix.length))
      ) {
        error = t('Укажите допустимое имя файла без пути.');
        return;
      }
    }
    error = '';
    file = candidate;
  }
</script>

<div
  class="file-field"
  data-icon-trigger
  aria-disabled={disabled}
  class:archive
  class:standalone={action}
  class:dragging
  class:disabled
  ondragover={(e) => {
    e.preventDefault();
    if (!disabled) dragging = true;
  }}
  ondragleave={() => (dragging = false)}
  ondrop={(e) => {
    e.preventDefault();
    dragging = false;
    if (!disabled) choose(e.dataTransfer?.files[0] ?? null);
  }}
  role="group"
  aria-label={label}
>
  {#if !compact && !action}<span class="field-label">{label}{required ? ' *' : ''}</span>{/if}
  <input
    class="file-native"
    type="file"
    bind:this={input}
    {accept}
    {disabled}
    aria-label={label}
    tabindex="-1"
    onchange={(e) => {
      choose(e.currentTarget.files?.[0] ?? null);
      e.currentTarget.value = '';
    }}
  />
  {#if (action || compact) && !file}
    <button
      type="button"
      class={action ? 'choose' : 'file-content compact'}
      onclick={() => input.click()}
      {disabled}
      title={archiveFormats}
    >
      <Icon name="zip-stack" size={action ? 23 : 35} />{label}
    </button>
  {:else}
    <div class="file-content">
      {#if archive}
        <Icon name="zip-stack" size={50} />
        {#if !file}<span class="prompt">
            <span>{t('Перетащите сюда архив')}</span><span>{t('Архив мода')}</span>
          </span>{/if}
      {/if}
      <button type="button" class="secondary" onclick={() => input.click()} {disabled}>
        {#if !archive}<Icon name="plus" />{/if}{file ? t('Заменить файл') : t('Выбрать файл')}
      </button>
      {#if file}<span class="file-name" title={file.name}>
          {file.name} <small>{formatSize(file.size)}</small>
        </span><button
          type="button"
          class="icon-button"
          aria-label={t('Убрать выбранный файл')}
          {disabled}
          onclick={() => {
            file = null;
            error = '';
          }}
        >
          <Icon name="close" />
        </button>
      {:else if !archive}<span class="muted">
          {t('Файл не выбран')}{#if !disabled}<small class="drop-hint">
              {t('Можно перетащить сюда')}
            </small>{/if}
        </span>{/if}
    </div>
    {#if archive && !file}<small class="muted">{archiveFormats}</small>{/if}
  {/if}
  {#if error}<small class="error-text" role="alert">{error}</small>{/if}
</div>

<style>
  .file-field {
    display: grid;
    gap: 8px;
    padding: 12px;
    border: 1px dashed var(--line);
    border-radius: 5px;
    min-width: 0;
    background: var(--surface);
  }
  .file-field.dragging {
    border-color: var(--link);
    background: var(--control);
  }
  .file-field.archive {
    padding: 0;
    border: 0;
    background: transparent;
  }
  .choose {
    min-height: 36px;
    padding: 6px 12px;
    gap: 9px;
    font-weight: 700;
    font-size: 14px;
    color: var(--link);
    border-color: var(--line);
    background: var(--card);
  }
  .archive.dragging .choose,
  .choose:hover:enabled {
    background: #233243;
    border-color: #7096c6;
  }
  .standalone .error-text {
    color: var(--danger);
  }
  .archive .file-content {
    padding: 10px 16px;
    min-height: 73px;
    flex-wrap: nowrap;
    background: #161b21;
    border: 1px dashed #506883;
    border-radius: 5px;
  }
  .archive.dragging .file-content {
    border-color: var(--link);
    background: #253040;
  }
  .archive .secondary {
    order: 1;
    background: var(--card);
    color: var(--link);
    border-color: var(--line);
    font-size: 14px;
    font-weight: 700;
  }
  .archive .secondary:hover:enabled {
    background: var(--control);
  }
  .archive .icon-button {
    order: 2;
  }
  .archive .file-name {
    min-width: 0;
  }
  .prompt {
    flex: 1;
    color: var(--secondary);
  }
  .prompt span:last-child {
    display: none;
  }
  @media (max-width: 635px), (pointer: coarse) {
    .prompt span:first-child {
      display: none;
    }
    .prompt span:last-child {
      display: inline;
    }
    .archive .file-content {
      padding: 7px 9px;
      gap: 7px;
      min-height: 60px;
      flex-wrap: wrap;
    }
    .archive .file-content :global(svg[data-icon='zip-stack']) {
      width: 40px;
      height: 40px;
    }
    .archive .secondary {
      padding-inline: 7px;
      font-size: 13px;
      margin-left: auto;
    }
    .archive .file-name {
      flex-basis: calc(100% - 55px);
    }
  }
  .archive button.file-content.compact {
    width: 100%;
    margin: 0;
    min-height: 69px;
    color: var(--link);
    font-weight: bold;
    gap: 12px;
    justify-content: center;
    background: var(--background);
    border-color: #4b617b;
  }
  .archive.dragging button.compact,
  .archive button.compact:hover:enabled {
    background: #1b2634;
    border-color: var(--link);
  }
  .file-field.disabled {
    opacity: 0.65;
  }
  .file-native {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
    overflow: hidden;
    padding: 0;
    border: 0;
  }
  .file-content {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .file-content button {
    flex: none;
  }
  .file-name {
    overflow-wrap: anywhere;
    flex: 1;
    min-width: 70px;
  }
  small {
    display: block;
    color: var(--muted);
    font-size: 12px;
  }
  @media (pointer: coarse) {
    .drop-hint {
      display: none;
    }
  }
</style>

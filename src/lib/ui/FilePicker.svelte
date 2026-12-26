<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import Icon from './Icon.svelte';
  const { t, formatSize } = useLanguage();
  let {
    file = $bindable<File | null>(null),
    label,
    accept,
    disabled = false,
    required = false,
  }: {
    file?: File | null;
    label: string;
    accept?: string;
    disabled?: boolean;
    required?: boolean;
  } = $props();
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
    error = '';
    file = candidate;
  }
</script>

<div
  class="file-field"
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
  <span class="field-label">{label}{required ? ' *' : ''}</span>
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
  <div class="file-content">
    <button type="button" class="secondary" onclick={() => input.click()} {disabled}>
      <Icon name="plus" />{file ? t('Заменить файл') : t('Выбрать файл')}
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
    {:else}<span class="muted">
        {t('Файл не выбран')}{#if !disabled}<small class="drop-hint">
            {t('Можно перетащить сюда')}
          </small>{/if}
      </span>{/if}
  </div>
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

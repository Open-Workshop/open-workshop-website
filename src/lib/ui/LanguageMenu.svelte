<script lang="ts">
  import { tick } from 'svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { languages, languageTag, languageName, type Language } from '#lib/i18n/locale.ts';
  import { placePopup } from './anchored-popup';
  import Icon from './Icon.svelte';
  import LanguageFlag from './LanguageFlag.svelte';

  const { t, current, choose } = useLanguage();
  const id = $props.id();
  let open = $state(false);
  let draft = $state<Language>();
  let root: HTMLDivElement;
  let trigger = $state<HTMLButtonElement>();
  let menu = $state<HTMLDivElement>();

  function close() {
    open = false;
    draft = undefined;
  }
  function outside(event: Event) {
    if (open && !root.contains(event.target as Node)) close();
  }
  function save() {
    if (!draft) return;
    choose(draft, 'footer');
    close();
    trigger?.focus({ preventScroll: true });
  }
  async function focusChoice(index: number) {
    if (!open) draft = current();
    open = true;
    await tick();
    if (!open || !menu) return;
    const items = menu.querySelectorAll<HTMLButtonElement>('[role=menuitemradio]');
    items[(index + items.length) % items.length]?.focus({ preventScroll: true });
  }
  function keyboard(event: KeyboardEvent) {
    if (!open && event.target !== trigger) return;
    const index =
      open && menu
        ? Array.from(menu.querySelectorAll('[role=menuitemradio]')).indexOf(
            event.target as HTMLButtonElement,
          )
        : -1;
    const active = languages.indexOf(draft ?? current());
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        void focusChoice(index < 0 ? active : index + (event.key === 'ArrowDown' ? 1 : -1));
        break;
      case 'Home':
        void focusChoice(0);
        break;
      case 'End':
        void focusChoice(languages.length - 1);
        break;
      case 'Escape':
        if (!open) return;
        close();
        trigger?.focus({ preventScroll: true });
        break;
      case 'Tab':
        if (open && !event.shiftKey && index >= 0 && draft !== current()) {
          menu?.querySelector<HTMLButtonElement>('.language-save')?.focus({ preventScroll: true });
          break;
        }
        if (open) {
          close();
          trigger?.focus({ preventScroll: true });
        }
        return;
      default:
        return;
    }
    event.preventDefault();
  }
</script>

<svelte:window onpointerdown={outside} onfocusin={outside} />
<div class="language" bind:this={root}>
  <button
    class="toggle"
    type="button"
    bind:this={trigger}
    aria-label={t('Язык интерфейса') + ' · ' + languageName[current()]}
    aria-haspopup="menu"
    aria-expanded={open}
    aria-controls={open ? id : undefined}
    onclick={() => (open ? close() : focusChoice(languages.indexOf(current())))}
    onkeydown={keyboard}
  >
    <LanguageFlag code={current()} />
    <span lang={languageTag[current()]}>{languageName[current()]}</span>
    <span class="arrow"><Icon name="expand" size={15} /></span>
  </button>
  {#if open && trigger}
    <div
      {id}
      class="choices"
      role="menu"
      tabindex="-1"
      aria-label={t('Язык интерфейса')}
      bind:this={menu}
      popover="manual"
      use:placePopup={{ input: trigger, close, minWidth: 156 }}
      onkeydown={keyboard}
    >
      {#each languages as code}
        <button
          type="button"
          role="menuitemradio"
          aria-checked={code === draft}
          lang={languageTag[code]}
          tabindex="-1"
          onclick={() => (draft = code)}
        >
          <LanguageFlag {code} />
          <span>{languageName[code]}</span>
          {#if code === draft}<Icon name="check" size={16} />{/if}
        </button>
      {/each}
      <button
        type="button"
        class="language-save"
        role="menuitem"
        disabled={!draft || draft === current()}
        onclick={save}
      >
        {t('Сохранить')}
      </button>
    </div>
  {/if}
</div>

<style>
  .language {
    margin: -6px -9px;
  }
  button {
    background: transparent;
    color: var(--link);
    padding: 6px 9px;
    border-color: transparent;
    gap: 8px;
  }
  .toggle[aria-expanded='true'] {
    background: #282b30;
    border-color: var(--link);
    color: var(--link-hover);
  }
  .arrow {
    display: flex;
    color: var(--muted);
  }
  .toggle[aria-expanded='true'] .arrow {
    transform: rotate(180deg);
  }
  .choices {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 4px;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 7px;
    box-shadow: 0 8px 20px #0005;
    overflow: auto;
    overscroll-behavior: contain;
  }
  .choices button {
    width: 100%;
    justify-content: flex-start;
    min-height: 36px;
    color: var(--text);
    font-size: 14px;
    outline-offset: -2px;
  }
  .choices button.language-save {
    justify-content: center;
    border-top: 1px solid var(--border);
    border-radius: 0;
    color: var(--link);
    margin-top: 4px;
  }
  .choices button.language-save:disabled {
    color: var(--muted);
  }
  .choices span {
    flex: 1;
    text-align: left;
  }
  .choices [aria-checked='true'] {
    background: #2b3544;
    color: var(--link-hover);
  }
</style>

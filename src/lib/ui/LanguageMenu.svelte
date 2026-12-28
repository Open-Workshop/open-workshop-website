<script lang="ts">
  import { tick } from 'svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { languages, languageTag, languageName, type Language } from '#lib/i18n/locale.ts';
  import { placePopup } from './anchored-popup';
  import Icon from './Icon.svelte';
  import LanguageFlag from './LanguageFlag.svelte';

  const { t, current, choose } = useLanguage();
  const id = $props.id();
  let selection = $state(0);
  let open = $state(false);
  let root: HTMLDivElement;
  let trigger = $state<HTMLButtonElement>();
  let menu = $state<HTMLDivElement>();

  function close() {
    open = false;
  }
  function outside(event: Event) {
    if (open && !root.contains(event.target as Node)) close();
  }
  function select(code: Language) {
    if (code !== current()) selection++;
    choose(code, 'footer');
    close();
    trigger?.focus({ preventScroll: true });
  }
  async function focusChoice(index: number) {
    open = true;
    await tick();
    if (!open || !menu) return;
    const items = menu.querySelectorAll('button');
    items[(index + items.length) % items.length]?.focus({ preventScroll: true });
  }
  function keyboard(event: KeyboardEvent) {
    if (!open && event.target !== trigger) return;
    const index =
      open && menu
        ? Array.from(menu.querySelectorAll('button')).indexOf(event.target as HTMLButtonElement)
        : -1;
    const active = languages.indexOf(current());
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
    {#key selection}<span class="flag" class:chosen={selection > 0}>
        <LanguageFlag code={current()} />
      </span>{/key}
    <span lang={languageTag[current()]}>{languageName[current()]}</span>
    <span class="arrow"><Icon name="expand" active={open} size={15} /></span>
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
          aria-checked={code === current()}
          lang={languageTag[code]}
          tabindex="-1"
          onclick={() => select(code)}
        >
          <LanguageFlag {code} />
          <span>{languageName[code]}</span>
          {#if code === current()}<Icon name="check" size={16} />{/if}
        </button>
      {/each}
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
  .flag {
    position: relative;
    display: flex;
  }
  .chosen::after {
    content: '';
    position: absolute;
    inset: auto 0 -4px;
    height: 2px;
    background: currentColor;
    border-radius: 2px;
    opacity: 0;
    animation: choose 420ms linear;
  }
  @keyframes choose {
    0% {
      transform: scaleX(0);
      opacity: 0;
    }
    12% {
      transform: scaleX(0);
      opacity: 0.65;
    }
    49%,
    80% {
      transform: scaleX(1);
      opacity: 1;
    }
    100% {
      transform: scaleX(1);
      opacity: 0;
    }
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
  .choices span {
    flex: 1;
    text-align: left;
  }
  .choices [aria-checked='true'] {
    background: #2b3544;
    color: var(--link-hover);
  }
</style>

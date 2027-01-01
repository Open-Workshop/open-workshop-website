<script lang="ts">
  import AdultBadge from '#lib/ui/AdultBadge.svelte';
  import ModalDialog from './ModalDialog.svelte';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { tick } from 'svelte';
  import { externalDestination, mirrorKey, type MirrorKey } from '#lib/external-links.ts';
  import { useLanguage } from '#lib/i18n/context.ts';
  import type { PublicConfig } from '#lib/config.ts';
  import Icon from './Icon.svelte';
  import steam from './steam.svg?no-inline';

  let { config }: { config: PublicConfig } = $props();
  const { t } = useLanguage();
  type Mod = { id: number; adult: boolean; name: string; logo: string | null };
  const local = $derived(
    [page.url.origin, config.origin, config.manager, config.access, config.storage].map(
      (value) => new URL(value).origin,
    ),
  );
  let dialog = $state<HTMLDialogElement>(null!);
  let destination = $state<URL>();
  let newTab = $state(false);
  let match = $state<Mod | null>(null);
  let status = $state<'idle' | 'pending' | 'missing' | 'error'>('idle');
  let source = $state<MirrorKey['source']>();
  let copies = $state(0);
  let copied = $state<'idle' | 'done' | 'manual'>('idle');
  function selectAddress(node: HTMLInputElement) {
    node.focus();
    node.select();
  }
  async function copyAddress() {
    const target = destination;
    if (!target) return;
    try {
      await navigator.clipboard.writeText(target.href);
      if (target === destination) {
        copied = 'done';
        copies++;
      }
    } catch {
      if (target === destination) copied = 'manual';
    }
  }
  let request: AbortController | undefined;
  let current = $derived(match && page.url.pathname === '/mod/' + match.id);

  function close() {
    request?.abort();
    if (dialog.open) dialog.close();
  }
  afterNavigate(close);

  async function check(key: MirrorKey, signal: AbortSignal) {
    try {
      const result = await fetch('/api/catalog/mirror?' + new URLSearchParams(key), {
        signal: AbortSignal.any([signal, AbortSignal.timeout(3500)]),
      });
      if (!result.ok) throw new Error();
      const data = await result.json();
      if (signal.aborted) return;
      match = data.mod;
      status = match ? 'idle' : 'missing';
    } catch {
      if (!signal.aborted) status = 'error';
    }
  }

  async function intercept(event: MouseEvent) {
    if (
      event.defaultPrevented ||
      (event.button !== 0 && event.button !== 1) ||
      !(event.target instanceof Element) ||
      dialog.contains(event.target)
    )
      return;
    const link = event.target.closest('a[href]');
    // Only the site templates can opt out. The description renderer strips data attributes.
    if (!(link instanceof HTMLAnchorElement) || link.closest('[data-site-link]')) return;
    const url = externalDestination(link.href, local);
    if (!url) return;
    event.preventDefault();
    event.stopPropagation();
    request?.abort();
    destination = url;
    newTab = event.ctrlKey || event.metaKey || event.shiftKey || event.button === 1;
    match = null;
    const key = mirrorKey(url);
    source = key?.source;
    copied = 'idle';
    status = key ? 'pending' : 'idle';
    if (key) {
      request = new AbortController();
      void check(key, request.signal);
    }
    await tick();
    dialog.showModal();
  }
</script>

<svelte:window onclickcapture={intercept} onauxclickcapture={intercept} />

<ModalDialog
  class="external-dialog"
  bind:element={dialog}
  autoOpen={false}
  onDismiss={close}
  aria-labelledby="external-title"
  aria-describedby="external-notice"
  onclose={() => {
    if (!dialog.open) {
      request?.abort();
      destination = undefined;
    }
  }}
>
  {#if destination}
    <section>
      <header>
        <h2 id="external-title">{match ? t('Где открыть мод?') : t('Перейти на другой сайт?')}</h2>
        <button type="button" class="icon-button" aria-label={t('Закрыть')} onclick={close}>
          <Icon name="close" size={20} />
        </button>
      </header>
      {#if match}
        <div class="summary">
          {#if match.logo}<img
              src={match.logo}
              alt=""
              onerror={(e) => e.currentTarget.setAttribute('hidden', '')}
            />{/if}
          <strong><AdultBadge adult={match.adult} />{match.name}</strong>
        </div>
        {#snippet here()}
          <Icon name="workshop" size={24} />
          <span>
            <strong>Open Workshop</strong><small>
              {current ? t('Остаться на странице') : t('Открыть здесь')}
            </small>
          </span>
          {#if !current}<Icon name="chevron" />{/if}
        {/snippet}
        <div class="choices">
          {#if current}
            <button type="button" class="choice local" onclick={close}>{@render here()}</button>
          {:else}
            <a
              class="choice local"
              href={'/mod/' + match.id}
              target={newTab ? '_blank' : '_self'}
              rel="noopener"
              onclick={close}
            >
              {@render here()}
            </a>
          {/if}
          <a
            class="choice out"
            href={destination.href}
            target="_blank"
            rel="noopener noreferrer"
            onclick={close}
          >
            {#if source === 'steam'}<img src={steam} alt="" width="24" height="24" />
            {:else}<Icon name="globe" size={24} />{/if}
            <span>
              <strong>{source === 'steam' ? 'Steam Workshop' : 'Factorio Mod Portal'}</strong><small
                dir="ltr"
              >
                {destination.host}
              </small>
            </span>
            <Icon name="external" />
          </a>
        </div>
        <p id="external-notice" class="notice-line">
          <Icon name="info" size={15} />{t('Мы не проверяли внешнюю страницу.')}
        </p>
      {:else}
        {#if status !== 'idle'}
          <p role="status">
            {status === 'pending'
              ? t('Ищем мод в Open Workshop…')
              : status === 'error'
                ? t('Не удалось проверить наличие мода.')
                : t('Этого мода пока нет в Open Workshop.')}
          </p>
        {/if}
        <div class="address" dir="ltr">
          <div class="domain" data-icon-trigger>
            <Icon name="globe" size={20} />
            <strong><bdi>{destination.host}</bdi></strong>
            <button
              type="button"
              class="icon-button"
              aria-label={copied === 'done' ? t('Скопировано') : t('Скопировать ссылку')}
              title={copied === 'done' ? t('Скопировано') : t('Скопировать ссылку')}
              onclick={copyAddress}
            >
              <Icon name="copy" pulse={copies} />
            </button>
          </div>
          {#if copied === 'manual'}
            <input
              aria-label={t('Ссылка')}
              readonly
              value={destination.href}
              onfocus={(e) => e.currentTarget.select()}
              use:selectAddress
            />
            <small role="status">{t('Текст выделен. Скопируйте его вручную.')}</small>
          {:else}
            <bdi>{destination.pathname + destination.search + destination.hash}</bdi>
          {/if}
        </div>
        <p id="external-notice">{t('Мы не проверяли содержимое этого сайта.')}</p>
        <footer>
          <button type="button" class="secondary" onclick={close}>{t('Остаться')}</button>
          <a
            class="out"
            href={destination.href}
            target="_blank"
            rel="noopener noreferrer"
            onclick={close}
          >
            {t('Перейти на сайт')}<Icon name="external" size={16} />
          </a>
        </footer>
      {/if}
    </section>
  {/if}
</ModalDialog>

<style>
  :global(.external-dialog) {
    width: min(424px, calc(100% - 24px));
    max-width: calc(100% - 24px);
    max-height: calc(var(--ui-viewport-height) - 24px);
    padding: 0;
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--line);
    border-radius: 8px;
    box-shadow: 0 16px 48px #0006;
  }
  section,
  .choices {
    display: grid;
    gap: 16px;
    grid-template-columns: minmax(0, 1fr);
  }
  section {
    padding: 20px;
  }
  header,
  .summary,
  .choice,
  .domain,
  .notice-line,
  footer a {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .icon-button {
    margin-left: auto;
    flex: none;
    width: 30px;
    height: 30px;
    color: var(--secondary);
    background: transparent;
    border: 0;
  }
  .icon-button:hover {
    background: var(--control);
  }
  h2 {
    font-size: 20px;
    line-height: 1.2;
  }
  .summary {
    gap: 16px;
  }
  .summary img {
    width: 80px;
    height: 80px;
    object-fit: contain;
    border-radius: 4px;
    flex: none;
  }
  .summary strong {
    font-size: 16px;
    line-height: 1.3;
  }
  .choices {
    gap: 8px;
  }
  .choice {
    background: var(--card);
    color: var(--secondary);
    border: 1px solid var(--line);
    padding: 9px 13px;
    border-radius: 5px;
    min-height: 66px;
    text-align: left;
  }
  .choice span {
    flex: 1;
    min-width: 0;
  }
  .choice strong,
  .domain strong {
    display: block;
    color: var(--text);
    font-size: 17px;
  }
  small {
    display: block;
    font-size: 14px;
    color: var(--muted);
  }
  .choice.local {
    background: #252f3e;
    border-color: #445775;
    color: var(--link);
  }
  .local strong {
    color: var(--link-hover);
  }
  .local small {
    color: inherit;
  }
  a.choice:hover,
  button.choice:hover:enabled {
    border-color: var(--link);
    background: var(--control);
  }
  .choice.local:hover {
    background: #2b3a51;
  }
  .address {
    background: var(--background);
    padding: 10px 14px;
    border-radius: 5px;
  }
  .domain {
    color: var(--link);
  }
  .domain button {
    color: var(--link);
  }
  .address > bdi {
    display: block;
    margin-top: 3px;
    max-height: 6em;
    overflow: auto;
    font-size: 14px;
    color: var(--muted);
  }
  .address input {
    width: 100%;
  }
  p {
    color: var(--muted);
  }
  .notice-line {
    font-size: 14px;
    gap: 7px;
  }
  section :global(svg) {
    flex-shrink: 0;
  }
  footer {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  footer a,
  footer button {
    min-height: 42px;
    padding: 7px;
    text-align: center;
    justify-content: center;
  }
  footer button {
    font-weight: bold;
  }
  footer a {
    border: 1px solid var(--line);
    gap: 7px;
  }
  footer button:hover:enabled {
    background: var(--line);
  }
  @media (max-width: 540px) {
    section {
      padding: 14px;
      gap: 13px;
    }
    footer {
      grid-template-columns: 1fr;
      gap: 7px;
    }
    .summary {
      gap: 10px;
    }
    .summary img {
      width: 58px;
      height: 58px;
    }
    .choice {
      padding-inline: 9px;
      gap: 7px;
    }
    .choice strong,
    .domain strong {
      font-size: 16px;
    }
    .address {
      padding: 8px;
    }
  }
</style>

<script lang="ts">
  import ModalDialog from './ModalDialog.svelte';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { tick } from 'svelte';
  import { externalDestination, mirrorKey, type MirrorKey } from '#lib/external-links.ts';
  import { useLanguage } from '#lib/i18n/context.ts';
  import type { PublicConfig } from '#lib/config.ts';
  import Icon from './Icon.svelte';

  let { config }: { config: PublicConfig } = $props();
  const { t } = useLanguage();
  type Mod = { id: number; name: string; logo: string | null };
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
    if (!(link instanceof HTMLAnchorElement)) return;
    const url = externalDestination(link.href, local);
    if (!url) return;
    event.preventDefault();
    event.stopPropagation();
    request?.abort();
    destination = url;
    newTab = event.ctrlKey || event.metaKey || event.shiftKey || event.button === 1;
    match = null;
    const key = mirrorKey(url);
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
        <Icon name="external" size={20} />
        <h2 id="external-title">{t('Внешняя ссылка')}</h2>
        <button type="button" class="icon-button" aria-label={t('Закрыть')} onclick={close}>
          <Icon name="close" />
        </button>
      </header>
      <div class="address" dir="ltr">
        <strong>{destination.host}</strong>
        <bdi>{destination.href}</bdi>
      </div>
      <p id="external-notice">{t('Мы не проверяли содержимое этого сайта.')}</p>
      <div aria-live="polite">
        {#if match}
          <div class="available">
            <Icon name="check" size={16} />
            {current ? t('Вы уже на странице этого мода.') : t('Этот мод есть в Open Workshop')}
          </div>
          {#if !current}
            <a
              class="local"
              href={'/mod/' + match.id}
              target={newTab ? '_blank' : '_self'}
              rel="noopener"
              onclick={close}
            >
              {#if match.logo}<img
                  src={match.logo}
                  alt=""
                  onerror={(e) => e.currentTarget.setAttribute('hidden', '')}
                />{/if}
              <span><strong>{match.name}</strong>{t('Открыть здесь')}</span>
              <Icon name="chevron" />
            </a>
          {/if}
        {:else if status !== 'idle'}
          <p class="muted">
            {status === 'pending'
              ? t('Ищем мод в Open Workshop…')
              : status === 'error'
                ? t('Не удалось проверить наличие мода.')
                : t('Этого мода пока нет в Open Workshop.')}
          </p>
        {/if}
      </div>
      <footer>
        <a
          class="out"
          href={destination.href}
          target="_blank"
          rel="noopener noreferrer"
          onclick={close}
        >
          {t('Перейти на сайт')}<Icon name="external" size={15} />
        </a>
        {#if current}
          <button type="button" class="primary" onclick={close}>{t('Остаться на странице')}</button>
        {:else if !match}
          <button type="button" class="secondary" onclick={close}>{t('Отмена')}</button>
        {/if}
      </footer>
    </section>
  {/if}
</ModalDialog>

<style>
  :global(.external-dialog) {
    width: min(410px, calc(100% - 24px));
    max-height: calc(100dvh / 1.2 - 24px);
    padding: 0;
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--line);
    border-radius: 7px;
    box-shadow: 0 16px 48px #0006;
  }
  section {
    padding: 16px;
  }
  header,
  .available,
  .out,
  footer,
  .local {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  header {
    color: var(--link);
    margin-bottom: 12px;
  }
  h2 {
    margin: 0 auto 0 0;
    color: var(--text);
    font-size: 19px;
  }
  .address {
    background: var(--background);
    border: 1px solid var(--border);
    border-radius: 4px;
    padding: 9px 12px;
    overflow-wrap: anywhere;
  }
  bdi {
    display: block;
    font-size: 13px;
    color: var(--muted);
    max-height: 5.8em;
    overflow: auto;
  }
  p {
    color: var(--secondary);
    margin: 8px 0 0;
    font-size: 14px;
  }
  .available {
    color: var(--success);
    margin: 16px 0 8px;
  }
  .local {
    background: var(--card);
    border: 1px solid var(--line);
    padding: 9px;
    gap: 12px;
  }
  .local:hover {
    background: var(--control);
    border-color: var(--link);
  }
  .local img {
    width: 76px;
    aspect-ratio: 16/9;
    object-fit: contain;
    border-radius: 3px;
  }
  .local span {
    flex: 1;
    min-width: 0;
    font-size: 14px;
  }
  .local strong {
    display: block;
    color: var(--text);
    font-size: 16px;
  }
  footer {
    margin-top: 16px;
    padding-top: 12px;
    border-top: 1px solid var(--border);
    justify-content: space-between;
    flex-wrap: wrap;
  }
  .out {
    padding: 8px 4px;
    gap: 6px;
  }
</style>

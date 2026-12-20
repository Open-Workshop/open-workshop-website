<script lang="ts">
  import type { PublicConfig } from '#lib/config.ts';
  import type { Session } from '#lib/api/types.ts';
  import Icon from './Icon.svelte';
  import { slidingIndicator } from './tabs';
  import { catalogKind } from '#lib/catalog/query.ts';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { fallbackAvatar } from '#lib/config.ts';
  import { logoutAnalytics } from '#lib/analytics.ts';
  let { session, config }: { session: Session; config: PublicConfig } = $props();
  let menu = $state(false);
  let account: HTMLDivElement;
  let accountToggle: HTMLButtonElement;
  let logoutPending = $state(false);
  let logoutError = $state('');
  function closeMenu(event: KeyboardEvent) {
    if (event.key === 'Escape' && menu) {
      menu = false;
      accountToggle?.focus();
    }
  }
  function outside(event: PointerEvent) {
    if (menu && !account?.contains(event.target as Node)) menu = false;
  }
  let search = $state('');
  let searchHint = $derived(
    page.url.searchParams.get('select_game') === '1' ? 'Найти игру' : page.url.pathname === '/'
      ? { game: 'Найти игру', mod: 'Найти мод', modpack: 'Найти модпак' }[
          catalogKind(new URLSearchParams(page.url.search))
        ]
      : page.url.pathname.endsWith('/modpacks')
        ? 'Найти модпак'
        : 'Найти мод',
  );
  $effect(() => {
    search = page.url.searchParams.get('name') ?? '';
    menu = false;
  });
  function submit(e: SubmitEvent) {
    e.preventDefault();
    const collection = /^\/user\/\d+\/(mods|modpacks)$/.exec(page.url.pathname);
    const inCatalog = page.url.pathname === '/' || Boolean(collection);
    const query = new URLSearchParams(inCatalog ? page.url.search : 'kind=mod');
    if (search.trim()) query.set('name', search.trim());
    else query.delete('name');
    query.delete('page');
    void goto((collection ? page.url.pathname : '/') + '?' + query);
  }
  async function logout() {
    if (logoutPending) return;
    logoutPending = true;
    logoutError = '';
    try {
      const response = await fetch(config.manager + '/sessions/current', {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!response.ok) throw new Error('Не удалось выйти из аккаунта');
      logoutAnalytics(session);
      location.reload();
    } catch {
      logoutError = 'Не удалось выйти. Попробуйте ещё раз.';
    } finally {
      logoutPending = false;
    }
  }
</script>

<svelte:window onkeydown={closeMenu} onpointerdown={outside} />
<header class="site-header">
  <a class="brand" href="/"><img src="/assets/images/favicon.png" alt="" />Open Workshop</a>
  <nav
    class="sliding-tabs"
    aria-label="Основная навигация"
    use:slidingIndicator={page.url.pathname}
  >
    <a
      class:active={page.url.pathname === '/' ||
        page.url.pathname.startsWith('/mod') ||
        page.url.pathname.startsWith('/game')}
      href="/"
    >
      Каталог
    </a>
    <a class:active={page.url.pathname === '/about'} href="/about">О проекте</a>
    <a class:active={page.url.pathname === '/apis'} href="/apis">API</a>
  </nav>
  <form class="global-search" onsubmit={submit}>
    <Icon name="search" size={21} /><input
      aria-label="Найти игру, мод или модпак"
      type="search"
      placeholder={searchHint}
      bind:value={search}
    />
  </form>
  <div class="account" bind:this={account}>
    {#if !session.authenticated}<a class="guest-login" href="/login">
        <Icon name="user" />Войти
      </a>{/if}
    <button
      bind:this={accountToggle}
      class:guest={!session.authenticated}
      class="account-toggle"
      aria-label="Меню аккаунта"
      aria-expanded={menu}
      onclick={() => (menu = !menu)}
    >
      {#if session.authenticated}<img
          src={session.profile?.avatar_url || fallbackAvatar}
          alt=""
        /><span class="desktop-label account-arrow" class:expanded={menu}><Icon name="chevron" size={14} /></span>
      {:else}<span class="desktop-label"><Icon name="user" />Войти</span>{/if}
      <span class="mobile-label"><Icon name="menu" size={23} /></span>
    </button>
    {#if menu}
      <div class="account-menu" role="navigation" aria-label="Аккаунт">
        {#if session.authenticated && session.id}
          <a href={'/user/' + session.id}>
            <img src={session.profile?.avatar_url || fallbackAvatar} alt="" /><strong>
              {session.profile?.username ?? 'Профиль'}
            </strong>
          </a>
          {#if session.canAddMod}<a href="/mod/add"><Icon name="plus" />Загрузить мод</a>{/if}
          {#if session.canAddModpack}<a href="/modpack/add">Создать модпак</a>{/if}
          {#if session.canAddGame}<a href="/game/add">Создать игру</a>{/if}
          <a href={'/user/' + session.id + '/mods'}>Мои моды</a><a
            href={'/user/' + session.id + '/modpacks'}
          >
            Мои модпаки
          </a>
          <a href={'/user/' + session.id + '/rating/history'}>История голосов</a><a
            href={'/user/' + session.id + '/settings'}
          >
            Настройки
          </a>
          <button onclick={logout} disabled={logoutPending}>
            {logoutPending ? 'Выход…' : 'Выйти'}
          </button>
          {#if logoutError}<p class="error-text" role="alert">{logoutError}</p>{/if}
        {:else}
          <a href="/login" onclick={() => (menu = false)}>Войти или зарегистрироваться</a>
        {/if}
        <div class="menu-divider mobile-label" role="separator"></div>
        <a class="mobile-label" href="/about">О проекте</a><a class="mobile-label" href="/apis">
          API
        </a>
      </div>
    {/if}
  </div>
</header>

<style>
  .site-header {
    position: sticky;
    top: 0;
    z-index: 20;
    display: flex;
    height: 54px;
    padding: 0 16px;
    align-items: center;
    gap: 26px;
    border-bottom: 1px solid var(--border);
    background: var(--header);
  }
  .brand {
    color: var(--text);
    display: flex;
    align-items: center;
    gap: 9px;
    font-size: 20px;
    font-weight: 700;
    white-space: nowrap;
  }
  .brand img {
    width: 30px;
    height: 30px;
    border-radius: 5px;
  }
  nav {
    display: flex;
    height: 100%;
    gap: 16px;
    align-items: stretch;
  }
  nav a {
    display: flex;
    align-items: center;
    font-size: 14px;
    padding: 0 7px;
    color: var(--link);
    border-bottom: 0;
  }
  nav a.active {
    font-weight: 700;
    color: var(--text);
  }
  .global-search {
    display: flex;
    align-items: center;
    padding: 0 10px;
    flex: 1;
    min-width: 70px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 4px;
    color: var(--muted);
    height: 34px;
  }
  .global-search input {
    border: 0;
    background: transparent;
    width: 100%;
    padding: 5px;
    outline: none;
  }
  .account {
    position: relative;
    flex-shrink: 0;
  }
  .account-toggle {
    height: 34px;
    border: 1px solid var(--border);
    padding: 3px 6px;
    gap: 5px;
  }
  .account-toggle[aria-expanded='true'] {
    background: var(--control);
  }
  .account-toggle img {
    width: 26px;
    height: 26px;
    object-fit: cover;
    border-radius: 4px;
  }
  .account-menu img {
    width: 29px;
    height: 29px;
    object-fit: cover;
    border-radius: 4px;
  }
  .desktop-label {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .account-arrow {
    color: var(--secondary);
    transform: rotate(90deg);
    transition: transform 140ms ease;
  }
  .account-arrow.expanded {
    transform: rotate(-90deg);
  }
  .mobile-label,
  .account-menu a.mobile-label,
  .account-toggle.guest {
    display: none;
  }
  .guest-login {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    border: 1px solid var(--border);
    border-radius: 4px;
    padding: 6px 10px;
    height: 34px;
    min-width: 104px;
  }
  .guest-login:hover {
    background: var(--control);
    text-decoration: none;
  }
  .account-menu {
    position: absolute;
    right: 0;
    top: calc(100% + 9px);
    width: 225px;
    background: var(--card);
    border: 1px solid var(--line);
    padding: 7px;
    border-radius: 4px;
    box-shadow: 0 12px 28px #0006;
    display: grid;
    gap: 3px;
  }
  .account-menu a,
  .account-menu button {
    display: flex;
    align-items: center;
    gap: 7px;
    justify-content: flex-start;
    padding: 8px 10px;
    border: 0;
    text-align: left;
    background: transparent;
  }
  .account-menu a:hover,
  .account-menu button:hover {
    background: var(--control);
    text-decoration: none;
  }
  .menu-divider {
    height: 1px;
    margin: 4px 8px;
    background: var(--line);
  }
  @media (max-width: 912px) {
    .site-header {
      height: 101px;
      display: grid;
      grid-template-columns: 1fr auto;
      grid-template-rows: 51px 40px;
      gap: 0 8px;
      padding: 0 12px 6px;
    }
    .brand {
      grid-column: 1;
      grid-row: 1;
      font-size: 20px;
    }
    .brand img {
      width: 27px;
      height: 27px;
    }
    nav {
      display: none;
    }
    .account {
      grid-column: 2;
      grid-row: 1;
      min-width: 0;
    }
    .account-toggle {
      min-width: 38px;
      min-height: 38px;
      border: 0;
      background: transparent;
    }
    .desktop-label {
      display: none;
    }
    .mobile-label,
    .account-menu a.mobile-label,
    .account-toggle.guest {
      display: flex;
    }
    .guest-login {
      display: none;
    }
    .global-search {
      grid-row: 2;
      grid-column: 1/-1;
      height: 40px;
    }
    .account-menu {
      top: 100%;
      max-height: 65dvh;
      overflow: auto;
    }
    .account-toggle img {
      width: 24px;
      height: 24px;
    }
  }
</style>

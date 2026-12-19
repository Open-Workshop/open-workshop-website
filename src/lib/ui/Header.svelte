<script lang="ts">
  import type { PublicConfig } from '#lib/config.ts';
  import type { Session } from '#lib/api/types.ts';
  import Icon from './Icon.svelte';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { fallbackAvatar } from '#lib/config.ts';
  import { logoutAnalytics } from '#lib/analytics.ts';
  let { session, config }: { session: Session; config: PublicConfig } = $props();
  let menu = $state(false);
  let search = $state('');
  $effect(() => {
    search = page.url.searchParams.get('name') ?? '';
    menu = false;
  });
  function submit(e: SubmitEvent) {
    e.preventDefault();
    const query = new URLSearchParams(page.url.pathname === '/' ? page.url.search : 'kind=mod');
    query.set('name', search.trim());
    query.delete('page');
    void goto('/?' + query);
  }
  async function logout() {
    const response = await fetch(config.manager + '/sessions/current', {
      method: 'DELETE',
      credentials: 'include',
    });
    if (response.ok) {
      logoutAnalytics(session);
      location.reload();
    }
  }
</script>

<header class="site-header">
  <a class="brand" href="/"><img src="/assets/images/favicon.png" alt="" />Open Workshop</a>
  <nav aria-label="Основная навигация">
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
      placeholder="Найти игру, мод или модпак"
      bind:value={search}
    />
  </form>
  <div class="account">
    <button
      class="account-toggle"
      aria-label="Меню аккаунта"
      aria-expanded={menu}
      onclick={() => (menu = !menu)}
    >
      {#if session.authenticated}<img
          src={session.profile?.avatar_url || fallbackAvatar}
          alt=""
        /><span class="desktop-label"><Icon name="chevron" /></span>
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
          <button onclick={logout}>Выйти</button>
        {:else}
          <a href="/login">Войти или зарегистрироваться</a>
        {/if}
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
    color: var(--secondary);
    border-bottom: 3px solid transparent;
  }
  nav a.active {
    font-weight: 700;
    border-color: var(--accent);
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
    min-width: 104px;
  }
  .account-toggle {
    width: 100%;
    height: 34px;
    border: 1px solid var(--border);
    padding: 5px 9px;
    justify-content: flex-start;
  }
  .account-toggle img,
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
  .mobile-label {
    display: none;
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
  @media (max-width: 760px) {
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
      border: 0;
      background: transparent;
    }
    .desktop-label {
      display: none;
    }
    .mobile-label {
      display: flex;
    }
    .global-search {
      grid-row: 2;
      grid-column: 1/-1;
      height: 40px;
    }
    .account-menu {
      top: 100%;
    }
  }
</style>

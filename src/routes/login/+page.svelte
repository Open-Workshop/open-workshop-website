<script lang="ts">
  import { managerClient, checked } from '#lib/api/browser.ts';
  import { openOAuth } from '#lib/api/oauth.ts';
  let { data } = $props();
  let login = $state('');
  let password = $state('');
  let agree = $state(false);
  let message = $state('');
  let busy = $state(false);
  async function signIn(event: SubmitEvent) {
    event.preventDefault();
    if (busy || !agree) return;
    busy = true;
    message = '';
    try {
      checked(
        await managerClient(data.config).POST('/sessions', {
          body: { method: 'password', login, password },
        }),
      );
      location.href = '/';
    } catch (cause) {
      message = cause instanceof Error ? cause.message : 'Ошибка авторизации';
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head>
  <title>Вход · Open Workshop</title><meta name="robots" content="noindex" />
</svelte:head>
<main class="content-width auth-page">
  <form class="panel stack" onsubmit={signIn}>
    <h1>Вход в Open Workshop</h1>
    <div class="providers">
      {#each ['google', 'yandex'] as provider}<a
          href={'/api/login-popup?provider=' + provider}
          onclick={(e) => {
            e.preventDefault();
            openOAuth(provider as 'google' | 'yandex', data.config, (text) => (message = text));
          }}
        >
          <img src={'/assets/images/webp/' + provider + '.webp'} alt="" />{provider === 'google'
            ? 'Войти через Google'
            : 'Войти через Яндекс'}
        </a>{/each}
    </div>
    <div class="separator"><span>или по паролю</span></div>
    <label class="form-field">
      <span>Логин</span><input autocomplete="username" required bind:value={login} />
    </label><label class="form-field">
      <span>Пароль</span><input
        type="password"
        autocomplete="current-password"
        required
        bind:value={password}
      />
    </label><label class="consent">
      <input type="checkbox" bind:checked={agree} /><span>
        Я согласен с <a href="/legal/site-rules">правилами сайта</a> и
        <a href="/legal/privacy-policy">обработкой персональных данных</a>.
      </span>
    </label>{#if message}<p class="notice error">{message}</p>{/if}<button
      class="primary"
      disabled={!agree || busy}
      type="submit"
    >
      Войти
    </button>
    <p class="muted">Чтобы создать аккаунт, войдите через Google или Яндекс.</p>
  </form>
</main>

<style>
  .auth-page {
    max-width: 480px;
    padding-top: 45px;
  }
  .auth-page form {
    padding: 25px;
  }
  .providers {
    display: grid;
    gap: 8px;
  }
  .providers a {
    display: flex;
    align-items: center;
    gap: 11px;
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: 4px;
  }
  .providers img {
    width: 24px;
    height: 24px;
    object-fit: contain;
  }
  .separator {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--muted);
    font-size: 12px;
  }
  .separator:before,
  .separator:after {
    content: '';
    flex: 1;
    height: 1px;
    background: var(--border);
  }
  .consent {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    font-size: 13px;
  }
  .consent a {
    color: var(--focus);
  }
  .auth-page .muted {
    font-size: 13px;
  }
  @media (max-width: 620px) {
    .auth-page {
      padding-top: 18px;
    }
    .auth-page form {
      padding: 16px;
    }
  }
</style>

<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import { managerClient, checked } from '#lib/api/browser.ts';
  import LoginConsent from './LoginConsent.svelte';
  import { openOAuth } from '#lib/api/oauth.ts';
  import type { PublicConfig } from '#lib/config.ts';
  const { t } = useLanguage();
  let {
    config,
    onSuccess,
    popup = false,
  }: { config: PublicConfig; onSuccess: () => void | Promise<void>; popup?: boolean } = $props();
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
        await managerClient(config).POST('/sessions', {
          body: { method: 'password', login, password },
        }),
      );
      await onSuccess();
    } catch (cause) {
      message = cause instanceof Error ? cause.message : t('Ошибка авторизации');
    } finally {
      busy = false;
    }
  }
</script>

<form class="login-form stack" onsubmit={signIn}>
  <h1>{t('Вход в Open Workshop')}</h1>
  <div class="providers">
    {#each ['google', 'yandex'] as provider}<a
        href={'/api/login-popup?provider=' + provider + (popup ? '&popup=1' : '')}
        onclick={(e) => {
          if (popup) return;
          e.preventDefault();
          message = '';
          openOAuth(provider as 'google' | 'yandex', config, (text) => (message = text), onSuccess);
        }}
      >
        <img src={'/assets/images/webp/' + provider + '.webp'} alt="" />{t(
          'Продолжить через {0}',
          provider === 'google' ? 'Google' : t('Яндекс'),
        )}
      </a>{/each}
    <p class="muted">{t('Чтобы создать аккаунт, войдите через Google или Яндекс.')}</p>
  </div>
  <div class="separator"><span>{t('или по паролю')}</span></div>
  <label class="form-field">
    <span>{t('Логин')}</span><input autocomplete="username" required bind:value={login} />
  </label><label class="form-field">
    <span>{t('Пароль')}</span><input
      type="password"
      autocomplete="current-password"
      required
      bind:value={password}
    />
  </label>
  <LoginConsent bind:agree />
  {#if message}<p class="notice error" role="alert">{message}</p>{/if}<button
    class="primary"
    disabled={!agree || busy}
    type="submit"
  >
    {busy ? t('Вход…') : t('Войти')}
  </button>
</form>

<style>
  .login-form {
    min-width: 0;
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
  .login-form .muted {
    font-size: 13px;
  }
</style>

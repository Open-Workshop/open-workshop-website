<script lang="ts">
  import { permissionChanges } from '#lib/api/permission-changes.ts';
  import UploadProgress from '#lib/ui/UploadProgress.svelte';
  import type { UploadState } from '#lib/api/upload-progress.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import FilePicker from '#lib/ui/FilePicker.svelte';
  import Avatar from '#lib/ui/Avatar.svelte';
  import { managerClient, checked } from '#lib/api/browser.ts';
  import { uploadFile } from '#lib/api/upload.ts';
  import { track } from '#lib/analytics.ts';
  import { openOAuth } from '#lib/api/oauth.ts';
  import { invalidateAll, goto } from '$app/navigation';
  import { guardUnsavedChanges } from '#lib/ui/unsaved-changes.ts';
  import RichEditor from '#lib/ui/RichEditor.svelte';
  const { t } = useLanguage();
  let { data } = $props();
  let p = $derived(data.profile.general);
  let tab = $state('profile');
  let username = $state('');
  let about = $state('');
  let grade = $state('');
  let muteUntil = $state('');
  let password = $state('');
  let passwordRepeat = $state('');
  let avatar = $state<File | null>(null);
  let avatarRemoved = $state(false);
  let rightsId = $state<number | null>(null);
  let rightsOverride = $state('');
  let admin = $state(false);
  let deleting = $state(false);
  let busy = $state(false);
  let message = $state('');
  let failed = $state(false);
  let upload = $state<UploadState>();
  let initialized = $state(0);
  let allowLeave = false;
  let profileDirty = $derived(
    initialized > 0 &&
      (username !== p.username ||
        about !== (p.about ?? '') ||
        grade !== (p.grade ?? '') ||
        muteUntil !== (p.mute_until?.slice(0, 16) ?? '') ||
        avatar !== null ||
        avatarRemoved),
  );
  let rightsDirty = $derived(
    initialized > 0 &&
      (rightsId !== (data.profile.rights?.rights_set_id ?? null) ||
        rightsOverride !== (data.profile.rights?.permissions_override ?? '') ||
        admin !== (data.profile.rights?.admin ?? false)),
  );
  let dirty = $derived(profileDirty || rightsDirty || password !== '' || passwordRepeat !== '');
  guardUnsavedChanges(() => {
    if (allowLeave) return;
    if (busy) return t('Операция ещё выполняется. Покинуть страницу?');
    if (dirty) return t('Есть несохранённые изменения. Покинуть страницу?');
  });
  $effect(() => {
    if (initialized === p.id) return;
    initialized = p.id;
    avatar = null;
    avatarRemoved = false;
    password = '';
    passwordRepeat = '';
    deleting = false;
    message = '';
    tab = 'profile';
    username = p.username;
    about = p.about ?? '';
    grade = p.grade ?? '';
    muteUntil = p.mute_until?.slice(0, 16) ?? '';
    rightsId = data.profile.rights?.rights_set_id ?? null;
    rightsOverride = data.profile.rights?.permissions_override ?? '';
    admin = data.profile.rights?.admin ?? false;
  });
  let client = $derived(managerClient(data.config));
  let edit = $derived(data.permission.edit);
  async function run(action: () => Promise<void>, success = t('Изменения сохранены')) {
    if (busy) return;
    busy = true;
    message = '';
    failed = false;
    try {
      await action();
      message = success;
      await invalidateAll();
    } catch (cause) {
      failed = true;
      message = cause instanceof Error ? cause.message : t('Ошибка сохранения');
    } finally {
      busy = false;
      upload = undefined;
    }
  }
  function saveProfile() {
    if (!profileDirty) return;
    if (!username.trim() || about.length > 512) {
      message = t('Проверьте имя и длину описания.');
      failed = true;
      return;
    }
    return run(async () => {
      const body = {
        ...(edit.nickname.value && username !== p.username ? { username } : {}),
        ...(edit.description.value && about !== (p.about ?? '') ? { about } : {}),
        ...(edit.grade.value && grade !== (p.grade ?? '') ? { grade } : {}),
        ...(edit.mute.value && muteUntil !== (p.mute_until?.slice(0, 16) ?? '')
          ? { mute_until: muteUntil ? new Date(muteUntil).toISOString() : null }
          : {}),
      };
      if (Object.keys(body).length)
        checked(
          await client.PATCH('/profiles/{user_id}', {
            params: { path: { user_id: p.id } },
            body,
          }),
        );
      if (avatar && edit.avatar.value) {
        await uploadFile(
          data.config,
          { kind: 'profile_avatar', owner_type: 'profile', owner_id: p.id, mode: 'replace' },
          avatar,
          (state) => (upload = state),
        );
        avatar = null;
      } else if (avatarRemoved && edit.avatar.value) {
        const response = await client.DELETE('/profiles/{user_id}/avatar', {
          params: { path: { user_id: p.id } },
        });
        if (response.response.status !== 404) checked(response);
        avatarRemoved = false;
      }
      track('profile_updated', {
        section: 'profile',
        target_user_id: String(p.id),
        scope: data.mine ? 'self' : 'other',
      });
    });
  }
  function savePassword() {
    return run(async () => {
      if (password !== passwordRepeat || password.length < 6)
        throw new Error(t('Пароли не совпадают или слишком короткие'));
      checked(
        await client.PATCH('/profiles/{user_id}/password', {
          params: { path: { user_id: p.id } },
          body: { new_password: password },
        }),
      );
      password = '';
      passwordRepeat = '';
    });
  }
  function removePassword() {
    if (confirm(t('Удалить пароль для этого аккаунта?')))
      void run(async () => {
        checked(
          await client.DELETE('/profiles/{user_id}/password', {
            params: { path: { user_id: p.id } },
          }),
        );
      });
  }
  function saveRights() {
    return run(async () => {
      const old = data.profile.rights;
      const permissions_override = permissionChanges(
        old?.permissions_override,
        rightsOverride,
        t('Проверьте коды прав и значения 0 или 1.'),
      );
      const changeAdmin = admin !== (old?.admin ?? false);
      const changeRole = rightsId !== (old?.rights_set_id ?? null);
      if (!changeAdmin && !changeRole && !permissions_override) return;
      checked(
        await client.PATCH('/profiles/{user_id}/rights', {
          params: { path: { user_id: p.id } },
          body: {
            admin: changeAdmin ? admin : undefined,
            rights_set_id: changeRole ? rightsId : undefined,
            permissions_override,
          },
        }),
      );
    });
  }
  async function removeAccount() {
    if (!deleting) return;
    await run(async () => {
      checked(await client.DELETE('/profiles/{user_id}', { params: { path: { user_id: p.id } } }));
      allowLeave = true;
      await goto('/');
    });
  }
</script>

<svelte:head>
  <title>{t('Настройки ·')} {p.username}</title><meta name="robots" content="noindex" />
</svelte:head>
<main class="content-width settings">
  <div class="breadcrumbs">
    <a href={'/user/' + p.id}>{p.username}</a><span>›</span>{t('Настройки')}
  </div>
  <div class="split-heading">
    <h1>{t('Настройки')}</h1>
    <a class="action quiet" href={'/user/' + p.id}>
      {t('К профилю')}<Icon name="arrow-right" size={16} />
    </a>
  </div>
  <div class="settings-grid">
    <nav class="menu-group" aria-label={t('Настройки')}>
      {#each [['profile', t('Профиль')], ...(data.mine || edit.rights.value ? [['integrations', t('Интеграции')]] : []), ...(edit.rights.value ? [['rights', t('Права')]] : []), ...(data.mine && data.permission.delete.value ? [['delete', t('Удаление аккаунта')]] : [])] as [key, label]}<button
          class:active={tab === key}
          aria-current={tab === key ? 'page' : undefined}
          disabled={busy}
          onclick={() => {
            tab = key;
            message = '';
          }}
        >
          {label}
        </button>{/each}
    </nav>
    <fieldset class="stack settings-main" disabled={busy}>
      {#if message}<p class="notice" class:error={failed} role="status">{message}</p>{/if}
      {#if tab === 'profile'}<section class="panel stack">
          <h2>{t('Профиль')}</h2>
          <div class="avatar-row">
            <Avatar
              profile={avatarRemoved ? { ...p, avatar_url: null } : p}
              manager={data.config.manager}
              size={96}
              mobileSize={72}
            />
            <div class="stack">
              {#if edit.avatar.value}<FilePicker
                  label={t('Новый аватар')}
                  accept="image/*"
                  bind:file={avatar}
                  disabled={busy || avatarRemoved}
                />{#if p.avatar_url}<button
                    type="button"
                    disabled={busy}
                    onclick={() => {
                      avatarRemoved = !avatarRemoved;
                      if (avatarRemoved) avatar = null;
                    }}
                  >
                    {avatarRemoved ? t('Отменить удаление') : t('Удалить аватар')}
                  </button>{/if}{/if}
            </div>
          </div>
          <label class="form-field">
            <span>{t('Имя пользователя')}</span><input
              bind:value={username}
              disabled={!edit.nickname.value || busy}
              maxlength="128"
            />
          </label><RichEditor
            bind:value={about}
            html={data.aboutHtml}
            label={t('О себе')}
            limit={512}
            disabled={!edit.description.value || busy}
          />{#if edit.grade.value}<label class="form-field">
              <span>{t('Статус')}</span><input bind:value={grade} maxlength="128" />
            </label>{/if}{#if edit.mute.value}<label class="form-field">
              <span>{t('Ограничение до')}</span><input
                type="datetime-local"
                bind:value={muteUntil}
              />
            </label>{/if}{#if upload}<UploadProgress state={upload} />{/if}<button
            class="primary"
            onclick={saveProfile}
            disabled={busy || !profileDirty}
          >
            {t('Сохранить')}
          </button>
        </section>
        {#if edit.password.value}<section class="panel stack">
            <h2>{t('Пароль')}</h2>
            <label class="form-field">
              <span>{t('Новый пароль')}</span><input
                type="password"
                autocomplete="new-password"
                bind:value={password}
              />
            </label><label class="form-field">
              <span>{t('Повторить пароль')}</span><input
                type="password"
                autocomplete="new-password"
                bind:value={passwordRepeat}
              />
            </label>
            <div class="form-row">
              <button
                class="primary"
                disabled={busy || !password || !passwordRepeat}
                onclick={savePassword}
              >
                {t('Изменить пароль')}
              </button><button onclick={removePassword} disabled={busy}>
                {t('Удалить пароль')}
              </button>
            </div>
          </section>{/if}
      {:else if tab === 'integrations'}<section class="panel stack">
          <h2>{t('Подключённые сервисы')}</h2>
          {#each ['google', 'yandex'] as provider}<div class="provider">
              <img src={'/assets/images/webp/' + provider + '.webp'} alt="" />
              <div>
                <strong>{provider === 'google' ? 'Google' : t('Яндекс')}</strong>
                <p class="muted">
                  {data.profile.private?.[provider as 'google' | 'yandex']
                    ? t('Подключён')
                    : t('Не подключён')}
                </p>
              </div>
              {#if data.mine && !data.profile.private?.[provider as 'google' | 'yandex']}<a
                  class="primary"
                  href={'/api/login-popup?provider=' + provider}
                  onclick={(e) => {
                    e.preventDefault();
                    openOAuth(provider as 'google' | 'yandex', data.config, (text) => {
                      message = text;
                      failed = true;
                    });
                  }}
                >
                  {t('Подключить')}
                </a>{/if}
            </div>{/each}
        </section>
      {:else if tab === 'rights' && data.profile.rights}<section class="panel stack">
          <h2>{t('Права пользователя')}</h2>
          <label class="check">
            <input type="checkbox" bind:checked={admin} />{t('Администратор')}
          </label><label class="form-field">
            <span>{t('Набор прав')}</span><select bind:value={rightsId}>
              <option value={null}>{t('По умолчанию')}</option>{#each data.rightsSets as set}<option
                  value={set.id}
                >
                  {set.name}
                </option>{/each}
            </select>
          </label><label class="form-field">
            <span>{t('Индивидуальные права')}</span><textarea rows="7" bind:value={rightsOverride}
            ></textarea>
          </label><label class="form-field">
            <span>{t('Действующие права')}</span><textarea
              rows="6"
              readonly
              value={data.profile.rights.permissions}></textarea>
          </label><button class="primary" onclick={saveRights} disabled={busy || !rightsDirty}>
            {t('Сохранить права')}
          </button>
        </section>
      {:else if tab === 'delete' && data.mine}<section class="panel stack">
          <h2>{t('Удаление аккаунта')}</h2>
          <p>{t('Удаление аккаунта необратимо. Подтвердите, что хотите удалить свой профиль.')}</p>
          <label class="check">
            <input type="checkbox" bind:checked={deleting} />{t('Я подтверждаю удаление аккаунта')}
          </label><button class="danger" disabled={!deleting || busy} onclick={removeAccount}>
            {t('Удалить аккаунт')}
          </button>
        </section>{/if}
    </fieldset>
  </div>
</main>

<style>
  .settings {
    max-width: 1180px;
  }
  .settings-grid {
    display: grid;
    grid-template-columns: 235px minmax(0, 1fr);
    gap: 24px;
  }
  .settings-main {
    border: 0;
    padding: 0;
    margin: 0;
    min-inline-size: 0;
  }
  .settings-grid > fieldset {
    min-width: 0;
  }
  .settings-grid .panel {
    max-width: 740px;
  }
  .avatar-row,
  .provider,
  .check {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .avatar-row > div,
  .provider > div {
    flex: 1;
    min-width: 0;
  }
  .provider {
    padding: 10px;
    border: 1px solid var(--border);
    border-radius: 4px;
  }
  .provider img {
    width: 42px;
    height: 42px;
    object-fit: contain;
  }
  .danger {
    color: var(--danger);
    border-color: var(--danger);
  }
  @media (max-width: 480px) {
    .avatar-row > div {
      flex-basis: 100%;
    }
    .provider > div {
      flex: 1;
      min-width: 0;
    }
    .provider > a {
      width: 100%;
    }
  }
  @media (max-width: 912px) {
    .settings-grid {
      grid-template-columns: minmax(0, 1fr);
      gap: 12px;
    }
    .settings-grid nav {
      flex-direction: row;
      flex-wrap: wrap;
    }
    .settings-grid nav button {
      white-space: normal;
    }
    .avatar-row,
    .provider {
      flex-wrap: wrap;
    }
  }
</style>

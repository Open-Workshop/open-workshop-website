<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import { managerClient, checked } from '#lib/api/browser.ts';
  import type { CatalogCard } from '#lib/api/types.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import Avatar from '#lib/ui/Avatar.svelte';
  import PreviewCard from '#lib/catalog/PreviewCard.svelte';
  const { t, formatNumber, dateLabel, plural } = useLanguage();
  let { data } = $props();
  let p = $derived(data.profile.general);
  let rating = $state<number | null>(null);
  let votes = $state<number | null>(null);
  let message = $state('');
  let voting = $state(false);
  let selectedVote = $state<number | null>(null);
  let profileRating = $derived(data.profile.rating);
  let selected = $state<CatalogCard | null>(null);
  $effect(() => {
    profileRating;
    selected = null;
    rating = null;
    votes = null;
    message = '';
    selectedVote = profileRating?.current_vote ?? null;
  });
  let canEdit = $derived(
    data.mine || Object.values(data.permission.edit).some((right) => right.value),
  );
  async function vote(value: 1 | -1) {
    if (voting || !data.permission.vote_for_reputation.value) return;
    voting = true;
    message = '';
    const target = p.id;
    const next = selectedVote === value ? 0 : value;
    try {
      const result = checked(
        await managerClient(data.config).PUT('/profiles/{user_id}/rating', {
          params: { path: { user_id: p.id } },
          body: { value: next },
        }),
      );
      if (p.id !== target) return;
      selectedVote = next;
      rating = result?.rating ?? null;
      votes = result?.votes_count ?? null;
    } catch (cause) {
      if (p.id === target) message = cause instanceof Error ? cause.message : t('Ошибка');
    } finally {
      voting = false;
    }
  }
</script>

<svelte:head>
  <title>{p.username} · Open Workshop</title><link
    rel="canonical"
    href={data.config.origin + '/user/' + p.id}
  /><meta name="description" content={p.about || p.username} />
</svelte:head>
{#snippet cards(items: CatalogCard[])}
  <div class="profile-cards">
    {#each items as card (card.id)}
      <article
        data-card-id={card.id}
        class:selected={selected?.kind === card.kind && selected.id === card.id}
      >
        <PreviewCard {card} bind:selected />
      </article>{:else}<p class="muted">{t('Пока ничего нет')}</p>{/each}
  </div>
{/snippet}
<main class="content-width profile">
  <div class="breadcrumbs">
    <a href="/">{t('Каталог')}</a><Icon name="chevron" size={13} />{t('Профиль')}
  </div>
  <div class="profile-top">
    <div class="identity">
      <Avatar profile={p} manager={data.config.manager} size={126} mobileSize={92} framed />
      <div>
        <h1>{p.username}</h1>
        <p class="muted">{p.grade}</p>
        <small>{t('На сайте с')} {dateLabel(p.registration_date)}</small>
      </div>
    </div>
    <div class="profile-actions">
      {#if canEdit}<a class="primary" href={'/user/' + p.id + '/settings'}>
          <Icon name="edit" />{t('Настройки')}
        </a>{/if}{#if data.mine || data.permission.edit.rights.value}<a
          href={'/user/' + p.id + '/rating/history'}
        >
          {t('История голосов')}
        </a>{/if}
    </div>
  </div>
  <div class="profile-grid">
    <aside class="panel stack">
      <h2>{t('Профиль')}</h2>
      <div class="description">
        {@html data.aboutHtml || t('<p>О себе пока ничего не рассказал.</p>')}
      </div>
      <hr />
      <div class="stat">
        <strong>{formatNumber(p.author_mods)}</strong><span>{t('Модов')}</span>
      </div>
      <div class="stat">
        <strong>{formatNumber(p.comments)}</strong><span>{t('Комментариев')}</span>
      </div>
      <hr />
      <h3>{t('Оценки работ')}</h3>
      <div class="stat">
        <strong class="success-text">{p.rating}%</strong><span>
          {formatNumber(p.votes_count)}
          {plural(p.votes_count, t('голос'), t('голоса'), t('голосов'))}
        </span>
      </div>
      {#if profileRating}
        <h3>{t('Репутация')}</h3>
        <div class="stat">
          <strong class="success-text">{rating ?? profileRating.rating}%</strong><span>
            {formatNumber(votes ?? profileRating.votes_count)}
            {plural(votes ?? profileRating.votes_count ?? 0, t('голос'), t('голоса'), t('голосов'))}
          </span>
        </div>
        <div class="vote-buttons">
          <button
            disabled={!data.permission.vote_for_reputation.value || voting}
            aria-pressed={selectedVote === 1}
            class:active={selectedVote === 1}
            onclick={() => vote(1)}
            aria-label={t('Нравится')}
          >
            <Icon name="up" />
          </button><button
            disabled={!data.permission.vote_for_reputation.value || voting}
            aria-pressed={selectedVote === -1}
            class:active={selectedVote === -1}
            onclick={() => vote(-1)}
            aria-label={t('Не нравится')}
          >
            <Icon name="down" />
          </button>
        </div>
        {#if message}<p class="error-text">{message}</p>{/if}
      {/if}
    </aside>
    <div class="stack">
      <section class="panel">
        <div class="split-heading">
          <h2>{t('Моды')}</h2>
          <a href={'/user/' + p.id + '/mods' + (data.mine ? '?show_not_public=true' : '')}>
            {t('Все моды →')}
          </a>
        </div>
        {@render cards(data.mods)}
      </section>
      <section class="panel">
        <div class="split-heading">
          <h2>{t('Модпаки')}</h2>
          <a href={'/user/' + p.id + '/modpacks' + (data.mine ? '?show_not_public=true' : '')}>
            {t('Все модпаки →')}
          </a>
        </div>
        {@render cards(data.modpacks)}
      </section>
    </div>
  </div>
</main>

<style>
  .profile-top,
  .identity,
  .profile-actions {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .profile-top {
    justify-content: space-between;
    margin-bottom: 20px;
  }
  .identity small {
    color: var(--muted);
  }
  .profile-actions {
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  .profile-grid {
    display: grid;
    grid-template-columns: 289px minmax(0, 1fr);
    gap: 22px;
    align-items: start;
  }
  .profile-cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(185px, 1fr));
    gap: 10px;
  }
  .profile-cards article {
    min-width: 0;
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 4px;
    position: relative;
    align-self: start;
  }
  .profile-cards article:hover {
    border-color: var(--muted);
  }
  .profile-cards article.selected {
    z-index: 12;
    outline: 1px solid var(--focus);
    outline-offset: -1px;
  }
  .vote-buttons button.active {
    border-color: var(--focus);
    background: var(--control);
  }
  .stat {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .stat strong {
    font-size: 22px;
  }
  .stat span {
    color: var(--muted);
  }
  .vote-buttons {
    display: flex;
    gap: 8px;
  }
  .vote-buttons button {
    flex: 1;
  }
  hr {
    border: 0;
    border-top: 1px solid var(--border);
    width: 100%;
  }
  @media (max-width: 912px) {
    .profile-top {
      align-items: flex-start;
      flex-wrap: wrap;
    }
    .profile-grid {
      grid-template-columns: minmax(0, 1fr);
      gap: 12px;
    }
    .profile-grid > aside {
      order: 2;
    }
    .profile-cards {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>

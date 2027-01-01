<script lang="ts">
  import type { Snippet } from 'svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';

  type Vote = -1 | 0 | 1;
  type Rating = { rating?: number | null; votes_count?: number | null };
  let {
    target,
    currentVote,
    rating,
    count,
    allowed,
    wide = false,
    onVote,
    summary,
    after,
  }: {
    target: string;
    currentVote?: number | null;
    rating?: number | null;
    count?: number | null;
    allowed: boolean;
    wide?: boolean;
    onVote: (value: Vote) => Promise<Rating | undefined>;
    summary: Snippet<[number, number]>;
    after?: Snippet<[number, number]>;
  } = $props();

  const { t } = useLanguage();
  const directions = [1, -1] as const;
  let votesConfirmed = $state(0);
  let selected = $state(untrack(() => currentVote ?? null));
  let confirmed = $state<Rating>();
  let submitting = $state(false);
  let error = $state('');
  let request = 0;
  let percentage = $derived(confirmed?.rating ?? rating ?? 0);
  let votes = $derived(confirmed?.votes_count ?? count ?? 0);

  $effect(() => {
    target;
    currentVote;
    rating;
    count;
    request++;
    votesConfirmed = 0;
    selected = currentVote ?? null;
    confirmed = undefined;
    submitting = false;
    error = '';
  });

  async function vote(value: -1 | 1) {
    if (!allowed || submitting) return;
    const generation = ++request;
    const next = selected === value ? 0 : value;
    submitting = true;
    error = '';
    try {
      const result = await onVote(next);
      if (request !== generation) return;
      selected = next;
      if (next) votesConfirmed++;
      confirmed = result;
    } catch (cause) {
      if (request === generation)
        error = cause instanceof Error ? cause.message : t('Ошибка сохранения');
    } finally {
      if (request === generation) submitting = false;
    }
  }
</script>

<div class="votes" class:wide>
  {@render summary(percentage, votes)}
  <div class="vote-buttons">
    {#each directions as value (value)}
      {@const label = value === 1 ? t('Нравится') : t('Не нравится')}
      <button
        type="button"
        class:positive={selected === 1 && value === 1}
        class:negative={selected === -1 && value === -1}
        aria-pressed={selected === value}
        aria-label={label}
        title={label}
        disabled={!allowed || submitting}
        onclick={() => vote(value)}
      >
        <Icon pulse={selected === value ? votesConfirmed : 0} name={value === 1 ? 'up' : 'down'} />
      </button>
    {/each}
  </div>
</div>
{@render after?.(percentage, votes)}
{#if error}<p class="error-text" role="alert">{error}</p>{/if}

<style>
  .votes {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8px;
  }
  .votes.wide {
    flex-direction: column;
    align-items: stretch;
  }
  .vote-buttons {
    display: flex;
    gap: 6px;
    flex-shrink: 0;
  }
  .vote-buttons button {
    width: 42px;
    height: 37px;
    padding: 0;
  }
  .wide button {
    flex: 1;
  }
  button.positive {
    color: var(--success);
    border-color: var(--success);
  }
  button.negative {
    color: var(--danger);
    border-color: var(--danger);
  }
</style>

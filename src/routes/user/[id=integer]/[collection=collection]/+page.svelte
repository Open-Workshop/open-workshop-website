<script lang="ts">
  import Catalog from '#lib/catalog/Catalog.svelte';
  let { data } = $props();
</script>

<svelte:head>
  <title
    >{data.profile.username} · {data.query.kind === 'mod' ? 'Моды' : 'Модпаки'} · Open Workshop</title
  >
</svelte:head>
<div class="user-catalog">
  <a href={'/user/' + data.profile.id}>{data.profile.username}</a><span>›</span>{data.query.kind ===
  'mod'
    ? 'Моды'
    : 'Модпаки'}
</div>
<Catalog {data} />

<style>
  .user-catalog {
    display: flex;
    gap: 8px;
    padding: 12px 16px;
    font-size: 15px;
    color: var(--muted);
  }
  .user-catalog a {
    color: var(--text);
  }
</style>

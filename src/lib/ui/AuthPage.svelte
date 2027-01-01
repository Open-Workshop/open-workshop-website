<script lang="ts">
  import type { Snippet } from 'svelte';
  let { popup, children }: { popup: boolean; children: Snippet } = $props();
</script>

<main class="auth-page stack" class:panel={!popup} class:popup>
  {@render children()}
</main>

<style>
  .auth-page {
    width: min(416px, calc(100% - 24px));
    margin: 45px auto 24px;
    padding: 24px;
  }
  .auth-page.popup {
    width: min(100%, 448px);
    margin: auto;
    padding: clamp(16px, 5vw, 24px);
  }
  .popup :global(h1) {
    text-align: center;
  }
</style>

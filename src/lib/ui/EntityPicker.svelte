<script lang="ts">
  import type { PublicConfig } from '#lib/config.ts';
  import { managerClient, checked } from '#lib/api/browser.ts';
  import type { CatalogKind } from '#lib/api/types.ts';
  let {
    config,
    kind,
    gameId,
    onselect,
    placeholder = 'Поиск',
    disabled = false,
  }: {
    config: PublicConfig;
    kind: CatalogKind | 'profile' | 'tag' | 'genre';
    gameId?: number | null;
    onselect: (value: { id: number; name: string }) => void;
    placeholder?: string;
    disabled?: boolean;
  } = $props();
  let query = $state('');
  let results = $state<{ id: number; name: string }[]>([]);
  let open = $state(false);
  let pending = $state(false);
  let message = $state('');
  let generation = 0;
  let timer: ReturnType<typeof setTimeout>;
  function search() {
    clearTimeout(timer);
    const current = ++generation;
    timer = setTimeout(async () => {
      if (disabled) return;
      pending = true;
      message = '';
      open = true;
      const client = managerClient(config);
      const common = { name: query.trim() || undefined, page_size: 15 };
      try {
        let next: { id: number; name: string }[] = [];
        if (kind === 'game')
          next = checked(await client.GET('/games', { params: { query: common } }))?.items ?? [];
        if (kind === 'mod')
          next =
            checked(
              await client.GET('/mods', {
                params: { query: { ...common, game_id: gameId ?? undefined } },
              }),
            )?.items ?? [];
        if (kind === 'modpack')
          next =
            checked(
              await client.GET('/modpacks', {
                params: { query: { ...common, game_id: gameId ?? undefined } },
              }),
            )?.items ?? [];
        if (kind === 'tag')
          next =
            checked(
              await client.GET('/tags', {
                params: { query: { ...common, game_id: gameId ?? undefined } },
              }),
            )?.items ?? [];
        if (kind === 'genre')
          next = checked(await client.GET('/genres', { params: { query: common } }))?.items ?? [];
        if (kind === 'profile') {
          const response = checked(
            await client.GET('/profiles', {
              params: { query: { username: query.trim(), page_size: 15 } },
            }),
          );
          next = response?.items.map((item) => ({ id: item.id, name: item.username })) ?? [];
        }
        if (generation === current) results = next;
      } catch (cause) {
        if (generation === current)
          message = cause instanceof Error ? cause.message : 'Ошибка поиска';
      } finally {
        if (generation === current) pending = false;
      }
    }, 250);
  }
  function choose(value: { id: number; name: string }) {
    onselect(value);
    query = '';
    results = [];
    open = false;
  }
</script>

<div class="picker">
  <input
    type="search"
    aria-label={placeholder}
    {placeholder}
    bind:value={query}
    {disabled}
    onfocus={search}
    oninput={search}
  />
  {#if open}<div class="results">
      <button class="close" onclick={() => (open = false)} aria-label="Закрыть список">
        ×
      </button>{#if pending}<p>Поиск…</p>{:else if message}<p class="error-text">
          {message}
        </p>{:else if results.length === 0}<p class="muted">
          Ничего не найдено
        </p>{:else}{#each results as result (result.id)}<button
            class="choice"
            onclick={() => choose(result)}
          >
            {result.name}<small>#{result.id}</small>
          </button>{/each}{/if}
    </div>{/if}
</div>

<style>
  .picker {
    position: relative;
    min-width: 0;
  }
  .picker input {
    width: 100%;
  }
  .results {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    right: 0;
    z-index: 10;
    background: var(--card);
    border: 1px solid var(--line);
    border-radius: 4px;
    padding: 24px 6px 6px;
    max-height: 300px;
    overflow: auto;
    box-shadow: 0 10px 24px #0006;
  }
  .results p {
    padding: 9px;
  }
  .choice {
    width: 100%;
    display: flex;
    justify-content: space-between;
    text-align: left;
    background: transparent;
    border: 0;
    padding: 7px;
  }
  .choice small {
    color: var(--muted);
  }
  .close {
    position: absolute;
    right: 3px;
    top: 2px;
    height: 22px;
    width: 25px;
    padding: 0;
  }
</style>

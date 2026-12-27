<script lang="ts">
  let { name, size = 18 }: { name: string; size?: number } = $props();
  const paths: Record<string, string> = {
    info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v5m0-9v.4',
    upload: 'M12 16V3m-5 5 5-5 5 5M3 15v6h18v-6',
    lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
    game: 'M8 6h8c3 0 4 2 5 6l1 5a2 2 0 0 1-3.5 1.5L15 15H9l-3.5 3.5A2 2 0 0 1 2 17l1-5c1-4 2-6 5-6ZM6 10.5h4M8 8.5v4m7-1h.1m2-2h.1',
    app: 'M3 4h18v16H3zM3 9h18M6 6.5h.1M9 6.5h.1',
    external: 'M14 4h6v6m0-6L10 14M10 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5',
    globe:
      'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2c-5.5 5.2-5.5 14.8 0 20 5.5-5.2 5.5-14.8 0-20Z',
    'arrow-left': 'M20 12H4m7-7-7 7 7 7',
    retry: 'M20 11a8 8 0 1 0-2 6M20 4v7h-7',
    login: 'M14 3h7v18h-7M3 12h13m-5-5 5 5-5 5',
    copy: 'M8 8h12v12H8zM16 8V4H4v12h4',
    help: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm-3-13a3 3 0 1 1 5 2.2c-1.6 1.1-2 1.6-2 3.3M12 18h.01',
    image: 'M3 4h18v16H3zM3 17l5-5 4 4 3-3 6 6M16 8h.1',
    expand: 'M6 9l6 6 6-6',
    grip: 'M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1',
    trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
    search: 'M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16Zm6-2 5 5',
    menu: 'M3 6h18M3 12h18M3 18h18',
    user: 'M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM3 22v-3a7 7 0 0 1 7-7h4a7 7 0 0 1 7 7v3',
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    'table-grid': 'M3 4h18v16H3zM3 10h18M3 15h18M9 4v16M15 4v16',
    'eye-off':
      'M3 3l18 18M10 5c5-1 9 2 12 7a16 16 0 0 1-4 4M6 6a17 17 0 0 0-4 6c4 6 8 8 14 6M10 10a3 3 0 0 0 4 4',
    undo: 'M9 4l-6 6 6 6M3 10h11a6 6 0 0 1 0 12',
    redo: 'M15 4l6 6-6 6M21 10H10a6 6 0 0 0 0 12',
    table: 'M8 5h14M8 12h14M8 19h14M3 5h1M3 12h1M3 19h1',
    download: 'M12 3v12m-5-5 5 5 5-5M3 15v6h18v-6',
    package: 'M12 2 22 7v10l-10 5L2 17V7l10-5Zm0 10v10M2 7l10 5 10-5M7 4.5l10 5',
    archive: 'M3 3h18v5H3zM5 8v13h14V8M10 12h4',
    torrent: 'M8 5h12l-4-4M20 5l-4 4M16 19H4l4 4M4 19l4-4',
    filter: 'M3 4h18l-7 8v7l-4 2v-9z',
    close: 'm5 5 14 14M19 5 5 19',
    chevron: 'm9 5 7 7-7 7',
    plus: 'M12 4v16M4 12h16',
    minus: 'M4 12h16',
    conflict: 'M12 3 2 21h20L12 3Zm0 6v5m0 3v1',
    check: 'm4 12 5 5L20 6',
    edit: 'm3 17 14-14 4 4L7 21H3zM14 6l4 4',
    link: 'M8 16l8-8M10 6l2-2a6 6 0 0 1 8 8l-2 2M14 18l-2 2a6 6 0 0 1-8-8l2-2',
    up: 'M6 10v11H2V10zm0 0 5-8c2 0 3 2 2 5l-1 3h7a2 2 0 0 1 2 2l-2 7a2 2 0 0 1-2 2H6',
    down: 'M6 14V3H2v11zm0 0 5 8c2 0 3-2 2-5l-1-3h7a2 2 0 0 0 2-2l-2-7a2 2 0 0 0-2-2H6',
  };
</script>

<svg
  aria-hidden="true"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.7"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  {#if name === 'sort-desc' || name === 'sort-asc'}
    <path d="M5 4v16m-4-4 4 4 4-4M12 10h7" />
    <g class="sort-bars" class:ascending={name === 'sort-asc'}>
      <path class="top" d="M12 5h10" />
      <path class="bottom" d="M12 15h10" />
    </g>
  {:else}
    <path d={paths[name] ?? paths.chevron} />
  {/if}
</svg>

<style>
  .sort-bars path {
    transform-origin: 12px 0;
    vector-effect: non-scaling-stroke;
    stroke-width: 1.275;
    transition: transform 180ms ease-in-out;
  }
  .sort-bars .bottom,
  .sort-bars.ascending .top {
    transform: scaleX(0.4);
  }
  .sort-bars.ascending .bottom {
    transform: scaleX(1);
  }
  @media (prefers-reduced-motion: reduce) {
    .sort-bars path {
      transition: none;
    }
  }
</style>

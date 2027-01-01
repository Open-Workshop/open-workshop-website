<script lang="ts">
  import Lens from './Lens.svelte';
  let { status }: { status: number } = $props();
  const id = $props.id();
  const four = 'M52 0 H84 V77 H99 V99 H84 V124 H58 V99 H0 V80 Z M58 77 V29 L26 77 Z';
  const zero =
    'M50 -2 C84 -2 98 21 98 62 C98 103 84 126 50 126 C16 126 2 103 2 62 C2 21 16 -2 50 -2 Z M50 20 C35 20 30 33 30 62 C30 91 35 104 50 104 C65 104 70 91 70 62 C70 33 65 20 50 20 Z';
  let width = $derived(status === 404 ? 360 : status === 403 ? 352 : 336);
</script>

<div class="code" style:width={width / 100 + 'em'} aria-hidden="true">
  <svg viewBox={'0 0 ' + width + ' 124'} fill={'url(#' + id + '-digit)'} fill-rule="evenodd">
    <defs>
      <linearGradient id={id + '-digit'} x2="0" y2="1">
        <stop stop-color="#fafbff" /><stop offset="1" stop-color="#d6dbe3" />
      </linearGradient>
      <linearGradient id={id + '-break'} x2="0" y2="1">
        <stop stop-color="#ffccc6" /><stop offset=".52" stop-color="#ff9183" /><stop
          offset="1"
          stop-color="#d96359"
        />
      </linearGradient>
    </defs>
    {#if status === 403 || status === 404}
      <path d={four} />
      {#if status === 404}
        <path transform="translate(260 0)" d={four} />
      {:else}
        <g transform="translate(126 0)" fill="#f2c17c">
          <path class="shackle" d="M14 64V36a36 36 0 0 1 72 0v19H70V36a20 20 0 0 0-40 0v28Z" />
          <path
            class="lock"
            d="M14 46H86a14 14 0 0 1 14 14v50a14 14 0 0 1-14 14H14a14 14 0 0 1-14-14V60a14 14 0 0 1 14-14ZM43 78a7 7 0 0 1 14 0v14a7 7 0 0 1-14 0Z"
          />
        </g>
        <path
          transform="translate(252 0)"
          d="M5 10 Q22 -2 48 -2 C75 -2 93 9 93 31 Q93 53 73 59 V60 Q97 65 97 90 C97 116 74 126 46 126 Q17 126 1 113 L13 93 Q28 104 45 104 Q69 104 69 88 Q69 72 45 72 H30 V50 H45 Q65 50 65 34 Q65 20 46 20 Q30 20 17 29 Z"
        />
      {/if}
    {:else if status === 500}
      <path
        d="M10 0 H91 V23 H33 L31 46 Q40 43 50 43 C78 43 95 59 95 83 C95 113 73 126 45 126 Q18 126 1 113 L13 93 Q28 104 44 104 C59 104 67 97 67 84 Q67 65 43 65 Q33 65 22 70 L6 63 Z"
      />
      <g transform="translate(115 0)" fill={'url(#' + id + '-break)'}>
        <path d={zero} class="piece top" />
        <path d={zero} class="piece middle" />
        <path d={zero} class="piece bottom" />
      </g>
      <path transform="translate(236 0)" d={zero} />
    {:else}
      <text x="50%" y="116" font-size="162" font-weight="700" text-anchor="middle">{status}</text>
    {/if}
  </svg>
  {#if status === 404}<div class="lens"><Lens /></div>{/if}
</div>

<style>
  .code {
    position: relative;
  }
  svg {
    display: block;
    width: 100%;
    overflow: visible;
  }
  .lens {
    position: absolute;
    left: 1.16em;
    top: 0;
    width: 1.24em;
  }
  .piece {
    transform-box: fill-box;
    transform: translateX(var(--offset));
  }
  .top {
    clip-path: inset(0 0 59%);
    --offset: 0px;
    --jump: 5px;
    --y: -4px;
  }
  .middle {
    clip-path: inset(45% 0 42%);
    --offset: -10px;
    --jump: -7px;
    --y: 0px;
  }
  .bottom {
    clip-path: inset(62% 0 0);
    --offset: 3px;
    --jump: 5px;
    --y: 4px;
  }
  @media (prefers-reduced-motion: no-preference) {
    .piece {
      animation: glitch 0.73s var(--status-scene-delay) ease-in-out backwards;
    }
    .shackle {
      animation: close 0.79s var(--status-scene-delay) ease-in-out backwards;
    }
    .lock {
      animation: click 0.74s var(--status-scene-delay) ease-in-out backwards;
    }
  }
  @keyframes close {
    0%,
    35% {
      transform: translateY(-14px);
      animation-timing-function: ease-in;
    }
    66% {
      transform: translateY(2px);
    }
    82% {
      transform: translateY(-1px);
    }
    100% {
      transform: none;
    }
  }
  @keyframes click {
    0%,
    65%,
    100% {
      transform: none;
    }
    74% {
      transform: translateY(2px);
    }
  }
  @keyframes glitch {
    0%,
    33% {
      transform: none;
    }
    44% {
      transform: translateX(calc(var(--offset) + var(--jump)));
    }
    57% {
      transform: translate(var(--offset), var(--y));
    }
    70% {
      transform: translate(calc(var(--offset) - var(--jump) / 2), var(--y));
    }
    100% {
      transform: translateX(var(--offset));
    }
  }
</style>

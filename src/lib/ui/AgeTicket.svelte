<script lang="ts">
  import { onMount } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';

  const id = $props.id();
  const outline =
    'M7 0L82 0C82 3 84 5 87 5C90 5 92 3 92 0L114 0C118 0 120 2 120 6L120 24C110 24 110 40 120 40L120 58C120 62 118 64 114 64L92 64C92 61 90 59 87 59C84 59 82 61 82 64L6 64C2 64 0 62 0 58L0 40C10 40 10 24 0 24L0 6C0 2 2.33 0 7 0Z';
  let back: SVGGElement;
  let front: SVGGElement;
  let beam: SVGGElement;
  let stub: SVGGElement;

  const smooth = 'cubic-bezier(.45,0,.55,1)';
  const spring = 'cubic-bezier(.2,.8,.3,1)';

  onMount(() => {
    if (prefersReducedMotion.current) return;
    const fan = { delay: 500, duration: 700, fill: 'backwards' } as const;
    back.animate(
      [
        { transform: 'translate(-6px,-4px) rotate(9deg)', easing: spring },
        { transform: 'translate(3px,1px) rotate(-5deg)', easing: smooth },
        { transform: 'none' },
      ],
      fan,
    );
    front.animate(
      [
        { transform: 'translate(5px,3px) rotate(-9deg)', easing: spring },
        { transform: 'translate(-6px,-4px) rotate(5deg)', easing: smooth },
        { transform: 'none' },
      ],
      fan,
    );
  });

  // Start the next gesture where the previous one was interrupted.
  function takeOver(sheet: SVGGElement) {
    const transform = getComputedStyle(sheet).transform;
    sheet.getAnimations().forEach((animation) => animation.cancel());
    return { transform };
  }

  export function scan() {
    if (prefersReducedMotion.current || beam.getAnimations().length) return;
    back.animate(
      [takeOver(back), { transform: 'translateX(4px) rotate(-3deg)' }, { transform: 'none' }],
      { duration: 1000, easing: smooth },
    );
    const tilt = 'translate(-2px,-3px) rotate(-8deg)';
    front.animate(
      [
        { ...takeOver(front), easing: spring },
        { transform: tilt, offset: 0.27 },
        { transform: tilt, offset: 0.7, easing: smooth },
        { transform: 'none' },
      ],
      1060,
    );
    beam.animate(
      [
        { opacity: 0, transform: 'translateY(0)' },
        { opacity: 1, offset: 0.2 },
        { opacity: 1, offset: 0.8 },
        { opacity: 0, transform: 'translateY(46px)' },
      ],
      { delay: 180, duration: 560, easing: smooth },
    );
  }

  export async function tear() {
    if (prefersReducedMotion.current) return;
    beam.getAnimations().forEach((a) => a.cancel());
    const recoil = { duration: 530, easing: smooth };
    back.animate(
      [takeOver(back), { transform: 'translateX(2px) rotate(7deg)' }, { transform: 'none' }],
      recoil,
    );
    front.animate(
      [
        takeOver(front),
        { transform: 'translate(4px,-2px) rotate(-5deg)', offset: 0.23 },
        { transform: 'translateX(-8px) rotate(3deg)' },
        { transform: 'none' },
      ],
      recoil,
    );
    const rip = stub.animate(
      [
        { transform: 'none', opacity: 1, easing: 'ease-in' },
        { transform: 'translate(8px,2px) rotate(16deg)', offset: 0.31 },
        { transform: 'translate(28px,6px) rotate(32deg)', offset: 0.63, opacity: 1 },
        { transform: 'translate(52px,22px) rotate(54deg)', opacity: 0 },
      ],
      { delay: 120, duration: 440, fill: 'forwards' },
    );
    await rip.finished.catch(() => {});
  }
</script>

<svg viewBox="0 0 152 92" width="152" height="92" aria-hidden="true">
  <defs>
    <linearGradient
      id={id + '-amber'}
      x1="0"
      y1=".5"
      x2="1"
      y2=".5"
      gradientTransform="matrix(.891 1.089 -1.089 .891 .599 -.49)"
    >
      <stop stop-color="#ffe2ac" />
      <stop offset="1" stop-color="#ffb772" />
    </linearGradient>
    <linearGradient id={id + '-back'} x2="0" y2="1">
      <stop stop-color="#b86d53" />
      <stop offset="1" stop-color="#643544" />
    </linearGradient>
    <clipPath id={id + '-face'}><rect width="87" height="67" /></clipPath>
    <clipPath id={id + '-stub'}><rect x="87" width="33" height="67" /></clipPath>
    <g id={id + '-paper'}>
      <path d={outline} fill="#af6244" transform="translate(0 3)" />
      <path d={outline} fill={'url(#' + id + '-amber)'} />
    </g>
  </defs>
  <g transform="translate(21 15)">
    <g class="sheet" bind:this={back}>
      <g transform="rotate(-9 60 32)">
        <path d={outline} fill={'url(#' + id + '-back)'} />
        <path d="M87 9V55" stroke="#5e3d38" stroke-width="2" stroke-dasharray="4 3" />
      </g>
    </g>
  </g>
  <g transform="translate(10 8)">
    <g class="sheet" bind:this={front}>
      <g transform="rotate(9 60 32)">
        <use href={'#' + id + '-paper'} clip-path={'url(#' + id + '-face)'} />
        <path
          fill="#452a26"
          fill-rule="evenodd"
          d="M19 23L28 16L34 16L34 48L27 48L27 24L22 28L19 23ZM52 15C59 15 63 18 63 24C63 28 61 30 58 31C62 33 64 35 64 40C64 46 59 49 52 49C45 49 40 46 40 40C40 36 42 33 46 31C43 29 41 27 41 24C41 18 45 15 52 15ZM52 21C46 21 46 29 52 29C58 29 58 21 52 21ZM52 34C45 34 45 43 52 43C59 43 59 34 52 34ZM71 22L76 22L76 28L82 28L82 33L76 33L76 39L71 39L71 33L65 33L65 28L71 28L71 22Z"
        />
        <path d="M87 9V55" stroke="#c77b50" stroke-width="2" stroke-dasharray="4 3" />
        <g class="stub" bind:this={stub}>
          <use href={'#' + id + '-paper'} clip-path={'url(#' + id + '-stub)'} />
          <path
            d="M96 11H109M96 14H109M96 17H109M96 20H109M96 23H109M96 26H109M96 29H109M96 32H109M96 35H109M96 38H109M96 41H109M96 44H109M96 47H109M96 50H109M96 53H109"
            stroke="#774732"
            stroke-width="1.5"
          />
          <g opacity="0" bind:this={beam}>
            <rect x="91" y="6" width="23" height="6" rx="3" fill="#ffefb0" opacity=".42" />
            <rect x="91" y="8" width="23" height="2" rx="1" fill="#fffde7" />
          </g>
        </g>
      </g>
    </g>
  </g>
</svg>

<style>
  svg {
    display: block;
    overflow: visible;
    margin: 0 auto 11px;
    pointer-events: none;
  }
  .sheet {
    transform-origin: 60px 32px;
  }
  .stub {
    transform-origin: 103.5px 33.5px;
  }
</style>

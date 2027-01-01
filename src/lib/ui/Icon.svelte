<script lang="ts">
  import { untrack } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { icons } from './icons.ts';
  import { iconFrame } from './icon-motion.ts';

  let {
    name,
    trigger,
    size = 18,
    active = false,
    pulse = 0,
    passive = false,
  }: {
    name: string;
    trigger?: 'hover' | 'click';
    size?: number;
    active?: boolean;
    pulse?: number;
    passive?: boolean;
  } = $props();

  let svg: SVGSVGElement;
  let icon = $derived(icons[name] ?? icons.chevron);
  let persistent = $derived(icon.trigger === 'toggle' || icon.trigger === 'drag');
  let progress = $state(untrack(() => Number(persistent && active)));
  let previous = untrack(() => ({ name, active, pulse }));
  let frame = 0;

  function play(target = 1) {
    if (prefersReducedMotion.current || passive || !icon.ms) return;
    if (frame && !persistent) return;
    cancelAnimationFrame(frame);
    const start = performance.now();
    const from = progress;
    const duration = icon.ms * Math.abs(target - from);
    function tick(now: number) {
      const t = duration ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
      progress = from + (target - from) * t;
      frame = t < 1 ? requestAnimationFrame(tick) : 0;
      if (!frame && !persistent) progress = 0;
    }
    frame = requestAnimationFrame(tick);
  }

  $effect(() => {
    const next = { name, active, pulse };
    const reduced = prefersReducedMotion.current;
    const rest = Number(persistent && active);
    if (reduced || passive || previous.name !== name) {
      cancelAnimationFrame(frame);
      frame = 0;
      progress = rest;
    } else if (persistent && previous.active !== active) {
      untrack(() => play(rest));
    } else if (icon.trigger === 'success' && pulse && pulse !== previous.pulse) {
      untrack(() => play());
    }
    previous = next;
  });

  $effect(() => {
    if (passive || (icon.trigger !== 'hover' && icon.trigger !== 'click')) return;
    const control = svg.closest('button,a[href],label,[data-icon-trigger]');
    if (!control) return;
    const events = new AbortController();
    function run(event: Event) {
      if (control?.matches(':disabled,[aria-disabled="true"],label:has(> input:disabled)')) return;
      if (
        event.type === 'focusin' &&
        !(event.target instanceof Element && event.target.matches(':focus-visible'))
      )
        return;
      if (
        event instanceof PointerEvent &&
        event.pointerType === 'touch' &&
        event.type === 'pointerenter'
      )
        return;
      play();
    }
    const types =
      (trigger ?? icon.trigger) === 'click' ? ['click'] : ['pointerenter', 'focusin', 'touchstart'];
    for (const type of types)
      control.addEventListener(type, run, { signal: events.signal, passive: true });
    return () => events.abort();
  });

  $effect(() => () => cancelAnimationFrame(frame));
</script>

<svg
  bind:this={svg}
  aria-hidden="true"
  data-icon={name}
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-linecap="round"
  stroke-linejoin="round"
  fill-rule="evenodd"
>
  {#each icon.parts as part}
    {@const pose = iconFrame(part, progress, icon.ms)}
    {#if !passive || pose.opacity}
      <path
        d={pose.d}
        transform={pose.transform}
        opacity={pose.opacity === 1 ? undefined : pose.opacity}
        stroke={part.fill ? 'none' : part.stroke}
        fill={part.fill}
        stroke-width={part.fill ? undefined : Math.max(part.width ?? 1.7, (1.35 * 24) / size)}
      />
    {/if}
  {/each}
</svg>

<style>
  svg {
    overflow: visible;
    flex-shrink: 0;
    pointer-events: none;
  }
  svg[data-icon='grid'] {
    clip-path: inset(4.16667% 0);
  }
</style>

<script lang="ts">
  import { useLanguage } from '#lib/i18n/context.ts';
  import { untrack } from 'svelte';
  const { t, formatSize, formatNumber } = useLanguage();
  let {
    label,
    minimum,
    maximum,
    lower,
    upper,
    onchange,
  }: {
    label: string;
    minimum: number;
    maximum: number;
    lower?: number;
    upper?: number;
    onchange: (min: number | undefined, max: number | undefined) => void;
  } = $props();
  const scale = 1000;
  const thumbGap = 20;
  const initialLower = untrack(() => Math.max(minimum, Math.min(maximum, lower ?? minimum)));
  const initialUpper = untrack(() => Math.max(initialLower, Math.min(maximum, upper ?? maximum)));
  let minPosition = $state(untrack(() => toSlider(initialLower)));
  let maxPosition = $state(untrack(() => (maximum <= minimum ? scale : toSlider(initialUpper))));
  let minInput: HTMLInputElement;
  let maxInput: HTMLInputElement;
  let min = $state(initialLower);
  let max = $state(initialUpper);

  function fromSlider(value: number) {
    return Math.round(minimum + (maximum - minimum) * (value / scale));
  }
  function toSlider(value: number) {
    if (maximum <= minimum) return 0;
    return Math.max(
      0,
      Math.min(scale, Math.round(((value - minimum) / (maximum - minimum)) * scale)),
    );
  }
  $effect(() => {
    const first = Math.max(minimum, Math.min(maximum, lower ?? minimum));
    const last = Math.max(first, Math.min(maximum, upper ?? maximum));
    min = first;
    max = last;
    minPosition = toSlider(first);
    maxPosition = maximum <= minimum ? scale : toSlider(last);
  });
  function move(which: 'min' | 'max', value: number) {
    const gap = Math.max(1, Math.ceil((maximum - minimum) / scale));
    const next = fromSlider(value);
    if (which === 'min') {
      min = Math.min(next, maximum - gap);
      if (min >= max) max = Math.min(maximum, min + gap);
    } else {
      max = Math.max(next, minimum + gap);
      if (max <= min) min = Math.max(minimum, max - gap);
    }
    minPosition = toSlider(min);
    maxPosition = toSlider(max);
    // Native range inputs retain their own DOM value when clamped to an unchanged state.
    minInput.value = String(minPosition);
    maxInput.value = String(maxPosition);
  }
  function commit() {
    onchange(min <= minimum ? undefined : min, max >= maximum ? undefined : max);
  }
  function position(value: number) {
    const fraction = value / scale;
    return `calc(${fraction * 100}% - ${fraction * thumbGap}px)`;
  }
  let labels = $derived.by(() => {
    const first = formatSize(min),
      last = formatSize(max);
    if (first === last && min !== max)
      return [formatNumber(min) + t(' Б'), formatNumber(max) + t(' Б')];
    return [first, last];
  });
</script>

<div class="range">
  <div class="caption">
    <strong>{label}</strong><span>{labels[0]} — {labels[1]}</span>
  </div>
  <div class="slider" style:--thumb-gap={thumbGap + 'px'}>
    <div class="track">
      <div
        class="selected"
        style:left={position(minPosition)}
        style:right={position(scale - maxPosition)}
      ></div>
    </div>
    <input
      class="minimum"
      bind:this={minInput}
      aria-label={t('Минимум ') + label}
      aria-valuetext={labels[0]}
      type="range"
      min="0"
      max={scale}
      value={minPosition}
      disabled={maximum <= minimum}
      oninput={(e) => move('min', e.currentTarget.valueAsNumber)}
      onchange={commit}
    /><input
      class="maximum"
      bind:this={maxInput}
      aria-label={t('Максимум ') + label}
      aria-valuetext={labels[1]}
      type="range"
      min="0"
      max={scale}
      value={maxPosition}
      disabled={maximum <= minimum}
      oninput={(e) => move('max', e.currentTarget.valueAsNumber)}
      onchange={commit}
    />
  </div>
</div>

<style>
  .range {
    display: grid;
    gap: 4px;
    padding: 3px 0;
  }
  .caption {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 3px;
    flex-wrap: wrap;
    font-size: 12px;
  }
  .caption span {
    color: var(--secondary);
    font-size: 11px;
    white-space: nowrap;
  }
  .slider {
    position: relative;
    height: 24px;
    margin: 0 9px;
  }
  .track {
    height: 3px;
    position: absolute;
    top: 10px;
    left: 9px;
    right: 9px;
    background: var(--line);
    border-radius: 3px;
  }
  .selected {
    position: absolute;
    inset: 0;
    border-radius: 3px;
    background: var(--accent);
  }
  input {
    position: absolute;
    inset: 0;
    width: calc(100% - var(--thumb-gap));
    margin: 0;
    padding: 0;
    appearance: none;
    background: transparent;
    border: 0;
    pointer-events: none;
    height: 24px;
  }
  input.maximum {
    left: var(--thumb-gap);
  }
  input::-webkit-slider-thumb {
    appearance: none;
    pointer-events: auto;
    touch-action: none;
    background: var(--accent);
    border: 0;
    border-radius: 100%;
    height: 18px;
    width: 18px;
    cursor: grab;
  }
  input::-moz-range-thumb {
    pointer-events: auto;
    touch-action: none;
    background: var(--accent);
    border: 0;
    border-radius: 100%;
    height: 18px;
    width: 18px;
    cursor: grab;
  }
</style>

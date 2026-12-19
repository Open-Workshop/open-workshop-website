<script lang="ts">
  import { formatSize } from '#lib/format.ts';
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
  let min = $state(0),
    max = $state(0);
  $effect(() => {
    const newMin = Math.max(minimum, Math.min(maximum, lower ?? minimum));
    min = newMin;
    max = Math.max(newMin, Math.min(maximum, upper ?? maximum));
  });
  const scale = 1000;
  const fromSlider = (value: number) => Math.round(minimum + (maximum - minimum) * (value / scale));
  const toSlider = (value: number) =>
    maximum === minimum ? 0 : Math.round(((value - minimum) / (maximum - minimum)) * scale);
  function commit() {
    onchange(min <= minimum ? undefined : min, max >= maximum ? undefined : max);
  }
</script>

<div class="range">
  <div class="caption">
    <strong>{label}</strong><span>{formatSize(min)} — {formatSize(max)}</span>
  </div>
  <div class="slider">
    <div class="track"></div>
    <div
      class="selected"
      style:left={toSlider(min) / 10 + '%'}
      style:right={100 - toSlider(max) / 10 + '%'}
    ></div>
    <input
      aria-label={'Минимум ' + label}
      aria-valuetext={formatSize(min)}
      type="range"
      min="0"
      max={scale}
      value={toSlider(min)}
      disabled={maximum <= minimum}
      oninput={(e) => (min = Math.min(max, fromSlider(e.currentTarget.valueAsNumber)))}
      onchange={commit}
    /><input
      aria-label={'Максимум ' + label}
      aria-valuetext={formatSize(max)}
      type="range"
      min="0"
      max={scale}
      value={toSlider(max)}
      disabled={maximum <= minimum}
      oninput={(e) => (max = Math.max(min, fromSlider(e.currentTarget.valueAsNumber)))}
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
  .track,
  .selected {
    height: 3px;
    position: absolute;
    top: 10px;
    left: 0;
    right: 0;
    background: var(--line);
    border-radius: 3px;
  }
  .selected {
    background: var(--accent);
  }
  input {
    position: absolute;
    inset: 0;
    width: 100%;
    margin: 0;
    padding: 0;
    appearance: none;
    background: transparent;
    border: 0;
    pointer-events: none;
    height: 24px;
  }
  input::-webkit-slider-thumb {
    appearance: none;
    pointer-events: auto;
    background: var(--accent);
    border: 0;
    border-radius: 100%;
    height: 18px;
    width: 18px;
    cursor: grab;
  }
  input::-moz-range-thumb {
    pointer-events: auto;
    background: var(--accent);
    border: 0;
    border-radius: 100%;
    height: 18px;
    width: 18px;
    cursor: grab;
  }
</style>

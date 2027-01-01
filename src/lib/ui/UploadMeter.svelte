<script lang="ts">
  let {
    label,
    bytes,
    total,
    paused = false,
  }: {
    label: string;
    bytes: number;
    total: number;
    paused?: boolean;
  } = $props();
</script>

<progress class:paused aria-label={label} max={total} value={bytes}></progress>

<style>
  progress {
    --fill: var(--success);
    appearance: none;
    display: block;
    overflow: hidden;
    width: 100%;
    height: 5px;
    border: 0;
    border-radius: 3px;
    background: var(--line);
    accent-color: var(--fill);
  }
  progress.paused {
    --fill: var(--link);
  }
  progress::-webkit-progress-bar {
    background: var(--line);
  }
  progress::-webkit-progress-value {
    border-radius: inherit;
    background: var(--fill);
  }
  progress::-moz-progress-bar {
    border-radius: inherit;
    background: var(--fill);
  }
</style>

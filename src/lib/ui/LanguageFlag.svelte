<script lang="ts">
  import type { Language } from '#lib/i18n/locale.ts';
  import ru from './flags/ru.svg?inline';
  import en from './flags/en.svg?inline';
  import zh from './flags/zh.svg?inline';

  const flags = { ru, en, zh };
  let { code, width = 21 }: { code: Language; width?: number } = $props();
</script>

<img class="language-flag" src={flags[code]} alt="" {width} height={(width * 2) / 3} />

<style>
  .language-flag {
    flex: none;
    display: block;
  }
</style>

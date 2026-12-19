<script lang="ts">
  import type { PublicConfig } from '#lib/config.ts';
  let {config}:{config:PublicConfig}=$props();
</script>
<footer><a href="/about">О проекте</a><a href="/legal/site-rules">Правила</a><a href="/legal/privacy-policy">Конфиденциальность</a><a href="https://github.com/Open-Workshop">GitHub</a><a class="status" href={config.statusUrl}><span></span>Статус сервиса</a></footer>
<style>
  footer{display:flex;gap:64px;align-items:center;margin:32px 32px 0;padding:24px 0;border-top:1px solid var(--border);font-size:13px;color:var(--muted)}
  .status{margin-left:auto;display:flex;align-items:center;gap:8px}.status span{width:8px;height:8px;background:var(--muted);border-radius:100%}
  @media(max-width:760px){footer{margin:20px 12px 0;padding:16px 0;gap:12px 20px;flex-wrap:wrap}.status{margin-left:0}}
</style>

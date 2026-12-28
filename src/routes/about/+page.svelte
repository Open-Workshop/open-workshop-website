<script lang="ts">
  import Icon from '#lib/ui/Icon.svelte';
  import { useLanguage } from '#lib/i18n/context.ts';
  const { t } = useLanguage();
  let { data } = $props();
</script>

<svelte:head>
  <title>{t('О проекте · Open Workshop')}</title><meta
    name="description"
    content={t('О свободном каталоге модификаций Open Workshop.')}
  />
</svelte:head>
<main class="content-width about">
  <div class="breadcrumbs"><a href="/">{t('Каталог')}</a><span>›</span>{t('О проекте')}</div>
  <h1>{t('Об Open Workshop')}</h1>
  <section class="panel stack">
    <h2>{t('Свободный каталог модификаций')}</h2>
    <p>
      {t('Open Workshop — open-source проект с открытым')} <a href="/apis">API</a>
      {t('и')}
      <a data-site-link href="https://github.com/Open-Workshop">{t('исходным кодом')}</a>{t(
        '. Скачивайте, обновляйте и ищите моды без ограничений.',
      )}
    </p>
    <a class="primary" href="/">{t('Перейти в каталог')}</a>
  </section>
  <section class="panel stack">
    <h2>{t('Наши проекты')}</h2>
    <div class="project">
      <div>
        <h3>{t('Расширение для браузера')}</h3>
        <p class="muted">{t('Скачивание модификаций по их ID в Steam.')}</p>
      </div>
      <a
        class="action quiet"
        data-site-link
        href="https://github.com/Open-Workshop/open-workshop-browser-extension/releases"
      >
        {t('Скачать')}
      </a>
    </div>
    <div class="project">
      <div>
        <h3>{t('Боты')}</h3>
        <p class="muted">{t('Каталог OW в соцсетях.')}</p>
      </div>
      <a
        class="action quiet"
        data-site-link
        href="https://discord.com/oauth2/authorize?client_id=1497192227686842549"
      >
        Discord
      </a><a class="action quiet" data-site-link href="https://t.me/get_from_steam_bot">Telegram</a>
    </div>
    <div class="project">
      <div>
        <h3>{t('Каталог')}</h3>
        <p class="muted">{t('Поиск игр, модов и модпаков.')}</p>
      </div>
      <a class="action quiet" href="/">{t('Открыть')}</a>
    </div>
  </section>
  <section class="panel stack">
    <h2>{t('Что можно создать с OW')}</h2>
    <p>
      {t(
        'Веб-сайт для поиска и скачивания модов, бота для Discord или Telegram, настольный клиент или лаунчер для загрузки и проверки обновлений.',
      )}
    </p>
    <a class="action quiet" href="/apis">
      {t('Документация API')}<Icon name="arrow-right" size={16} />
    </a>
  </section>
  <section class="panel stack documents">
    <h2>{t('Юридическая информация')}</h2>
    {#each [['license', t('Лицензия')], ['cookies', t('Использование файлов cookie')], ['privacy-policy', t('Обработка персональных данных')], ['site-rules', t('Правила сайта')], ['copyright', t('Соглашение по использованию')]] as [page, title]}<a
        class="action quiet"
        href={'/legal/' + page}
      >
        {title}
      </a>{/each}
  </section>
</main>

<style>
  .about {
    max-width: 1000px;
    display: grid;
    gap: 17px;
  }
  .about p a {
    color: var(--focus);
  }
  .panel > .action {
    align-self: flex-start;
    text-align: left;
  }
  .documents {
    gap: 4px;
  }
  .documents h2 {
    margin-bottom: 6px;
  }
  .project {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    padding: 12px 0;
    border-bottom: 1px solid var(--border);
  }
  .project > div {
    flex: 1 1 220px;
  }
  .project:last-child {
    border: 0;
  }
  .project a {
    white-space: nowrap;
  }
</style>

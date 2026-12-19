<script lang="ts">
  let { data } = $props();
</script>

<svelte:head>
  <title>О проекте · Open Workshop</title><meta
    name="description"
    content="О свободном каталоге модификаций Open Workshop."
  />
</svelte:head>
<main class="content-width about">
  <div class="breadcrumbs"><a href="/">Каталог</a><span>›</span>О проекте</div>
  <h1>Об Open Workshop</h1>
  <section class="panel stack">
    <h2>Свободный каталог модификаций</h2>
    <p>
      Open Workshop — open-source проект с открытым <a href="/apis">API</a> и
      <a href="https://github.com/Open-Workshop">исходным кодом</a>. Скачивайте, обновляйте и ищите
      моды без ограничений.
    </p>
    <a class="primary" href="/">Перейти в каталог</a>
  </section>
  <section class="panel stack">
    <h2>Наши проекты</h2>
    <div class="project">
      <div>
        <h3>Расширение для браузера</h3>
        <p class="muted">Скачивание модификаций по их ID в Steam.</p>
      </div>
      <a href="https://github.com/Open-Workshop/open-workshop-browser-extension/releases">
        Скачать
      </a>
    </div>
    <div class="project">
      <div>
        <h3>Боты</h3>
        <p class="muted">Каталог OW в соцсетях.</p>
      </div>
      <a href="https://discord.com/oauth2/authorize?client_id=1497192227686842549">Discord</a><a
        href="https://t.me/get_from_steam_bot"
      >
        Telegram
      </a>
    </div>
    <div class="project">
      <div>
        <h3>Каталог</h3>
        <p class="muted">Поиск игр, модов и модпаков.</p>
      </div>
      <a href="/">Открыть</a>
    </div>
  </section>
  <section class="panel stack">
    <h2>Что можно создать с OW</h2>
    <p>
      Веб-сайт для поиска и скачивания модов, бота для Discord или Telegram, настольный клиент или
      лаунчер для загрузки и проверки обновлений.
    </p>
    <a href="/apis">Документация API →</a>
  </section>
  <section class="panel stack">
    <h2>Юридическая информация</h2>
    {#each [['license', 'Лицензия'], ['cookies', 'Использование файлов cookie'], ['privacy-policy', 'Обработка персональных данных'], ['site-rules', 'Правила сайта'], ['copyright', 'Соглашение по использованию']] as [page, title]}<a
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
  .about .panel a {
    color: var(--focus);
  }
  .about .panel a.primary {
    color: var(--accent-text);
    justify-self: start;
  }
  .project {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 0;
    border-bottom: 1px solid var(--border);
  }
  .project > div {
    flex: 1;
  }
  .project:last-child {
    border: 0;
  }
  .project a {
    white-space: nowrap;
  }
</style>

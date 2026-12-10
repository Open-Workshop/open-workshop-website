/* eslint-env browser */

(function () {
  const runtime = window.OWEditRuntime;
  if (!runtime) return;

  runtime.define('mod-edit-upload-flow', function createModEditUploadFlow(options) {
    const settings = options || {};
    const api = settings.api;
    const entityKind = String(settings.entityKind || 'mod').toLowerCase();
    const entityId = Number(settings.entityId || 0);
    function trackAction(name, details) {
      try {
        if (window.OWAnalytics && typeof window.OWAnalytics.track === 'function') {
          window.OWAnalytics.track(name, details);
        }
      } catch (_) { /* analytics must not affect uploads */ }
    }
    const ENTITY_FORMS = {
      mod: { nominative: 'мод', genitive: 'мода', accusative: 'мод' },
      modpack: { nominative: 'модпак', genitive: 'модпака', accusative: 'модпак' },
    };
    const entityForms = ENTITY_FORMS[entityKind] || ENTITY_FORMS.mod;
    const uploadButton = runtime.resolveElement(settings.uploadButton);
    if (!uploadButton) return null;
    const progressRoot = runtime.resolveElement(settings.progressRoot);
    const progress = window.OWUI ? window.OWUI.createUploadProgress(progressRoot) : null;
    const subscribers = new Set();

    let busy = false;

    function notify(detail) {
      const payload = {
        busy,
        ...(detail || {}),
      };

      subscribers.forEach(function (listener) {
        listener(payload);
      });
    }

    function subscribe(listener) {
      if (typeof listener !== 'function') {
        return function noop() {};
      }

      subscribers.add(listener);
      listener({ busy });
      return function unsubscribe() {
        subscribers.delete(listener);
      };
    }

    function setStatus(text, metaText) {
      if (progress) {
        progress.setLabel(text || '');
        if (typeof progress.setMeta === 'function') {
          progress.setMeta(metaText || '');
        }
      }
      notify({ label: text || '', meta: metaText || '' });
    }

    function applyTransferState(message) {
      if (!progress || typeof progress.applyTransferState !== 'function') {
        return null;
      }

      const snapshot = progress.applyTransferState(message);
      notify({
        stage: snapshot.stage,
        label: snapshot.label,
        meta: snapshot.metaText,
        progress: snapshot.percent,
        bytes: snapshot.bytes,
        total: snapshot.total,
        speed: snapshot.speed,
      });
      return snapshot;
    }

    function setStage(stage) {
      if (!stage) return;
      const snapshot = progress && typeof progress.setStage === 'function'
        ? progress.setStage(stage)
        : null;

      if (snapshot) {
        notify({
          stage: snapshot.stage,
          label: snapshot.label,
          meta: snapshot.metaText,
          progress: snapshot.percent,
          bytes: snapshot.bytes,
          total: snapshot.total,
          speed: snapshot.speed,
        });
        return;
      }

      notify({ stage });
    }

    async function start(file) {
      if (busy) return;
      if (!file) {
        runtime.showToast('Файл не выбран', 'Выберите архив ' + entityForms.genitive, 'info');
        return;
      }

      busy = true;
      let failureReported = false;
      function reportFailure(stage) {
        if (failureReported) return;
        failureReported = true;
        trackAction('version_upload_failed', {
          entity_kind: entityKind, entity_id: String(entityId), stage,
        });
      }
      runtime.setButtonBusy(uploadButton, true);
      notify({ stage: 'starting' });

      if (progress) {
        progress.start('Начинаем...');
      } else if (progressRoot) {
        progressRoot.hidden = false;
        progressRoot.style.display = '';
      }

      applyTransferState({
        event: 'progress',
        stage: 'uploading',
        bytes: 0,
        total: Number.isFinite(file.size) ? file.size : null,
      });

      try {
        const previousInfo = await api.fetchModInfo();
        const previousResult = previousInfo || null;
        const previousDate = previousResult ? previousResult.file_updated_at : null;
        const uploadMode = previousResult && previousResult.condition === 'published' ? 'replace' : 'create';

        const transfer = await api.startVersionTransfer({
          kind: 'mod_archive',
          owner_type: 'mod',
          owner_id: previousResult ? previousResult.id : 0,
          mode: uploadMode,
          format: 'zip',
          compression_level: 3,
        });
        const uploadUrl = transfer && transfer.transfer_url;
        if (!uploadUrl) {
          throw new Error('Не удалось получить ссылку загрузки');
        }

        let finalizeStarted = false;
        const maxFinalizeMs = 20 * 60 * 1000;

        function startFinalizePoll() {
          if (finalizeStarted) return;
          finalizeStarted = true;
          const finalizeStart = Date.now();

          setStage('packed');

          const poll = async function () {
            if (Date.now() - finalizeStart > maxFinalizeMs) {
              reportFailure('processing_timeout');
              setStatus('Обработка занимает слишком долго');
              runtime.showToast(
                'Обработка занимает слишком долго',
                'Попробуйте обновить страницу через несколько минут.',
                'warning',
                { interval: 6000 },
              );
              busy = false;
              runtime.setButtonBusy(uploadButton, false);
              notify({ stage: 'timeout' });
              return;
            }

            const info = await api.fetchModInfo().catch(function () { return null; });
            const nextResult = info || null;
            const nextDate = nextResult ? nextResult.file_updated_at : null;
              if (nextDate && nextDate !== previousDate) {
              trackAction('version_upload_completed', {
                entity_kind: entityKind, entity_id: String(entityId), mode: uploadMode,
              });
              setStatus('Новая версия сохранена');
              runtime.showToast('Готово', 'Новая версия ' + entityForms.genitive + ' загружена', 'success');
              notify({ stage: 'complete' });
              window.location.reload();
              return;
            }

            window.setTimeout(poll, 3000);
          };

          poll();
        }

        await api.uploadBinaryToTransfer(transfer, file, applyTransferState);
        startFinalizePoll();
      } catch (error) {
        reportFailure('transfer');
        busy = false;
        runtime.setButtonBusy(uploadButton, false);
        setStatus('Ошибка загрузки');
        runtime.showError(error, { fallbackText: 'Не удалось загрузить новую версию ' + entityForms.genitive });
        notify({ stage: 'error', error });
      }
    }

    return {
      start,
      subscribe,
      isBusy: function () {
        return busy;
      },
    };
  });
})();

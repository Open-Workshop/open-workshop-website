/* eslint-env browser */

(function () {
  const root = document.querySelector('main.catalog');
  if (!root) return;

  const { getApiPaths, apiUrl } = window.OWCore;
  const apiPaths = getApiPaths();
  const catalogCore = window.OWCatalogCore || {};

  let blocking = false;
  let outOfCards = false;
  let warns = [false, false, false];
  let suppressDependencySync = false;
  let suppressGenreSync = false;
  let suppressTagSync = false;
  let suppressConflictSync = false;
  let pendingTagSync = false;
  let pendingGenreSync = false;
  let infiniteScrollObserver = null;
  let infiniteScrollSentinel = null;
  let pendingInfiniteScrollCheck = 0;
  let catalogAdultMode = -1;
  const INFINITE_SCROLL_ROOT_MARGIN_PX = 2500;

  function getCatalogKind() {
    if (!(root instanceof Element)) return '';
    return String(root.dataset.catalogKind || '').trim().toLowerCase();
  }

  function resolveCatalogMode(mode) {
    if (typeof catalogCore.resolveCatalogMode === 'function') {
      return catalogCore.resolveCatalogMode(mode);
    }
    if (mode === 'game' || mode === 'mod' || mode === 'modpack') {
      return mode;
    }
    return mode ? 'game' : 'mod';
  }

  const CATALOG_MOD_TYPE_CONFIGS = {
    all: { min: null, max: null },
    mods: { min: 0, max: 0 },
    framework: { min: 1, max: null },
    'notable-framework': { min: 5, max: null },
    'popular-framework': { min: 10, max: null },
    'framework-standard': { min: 50, max: null },
  };
  const CATALOG_DEPENDENCY_FILTER_MODES = {
    dependencies: 'dependencies',
    excluded_dependencies: 'excluded_dependencies',
  };

  function getTagsEditor() {
    return window.OWPickerEditors ? window.OWPickerEditors.get('catalog-tags-editor') : null;
  }

  function getTagsEditorRoot() {
    return document.getElementById('catalog-tags-editor');
  }

  function getTagFilterRoots() {
    const roots = Array.from(document.querySelectorAll('[data-picker-editor-kind="tags"]'))
      .filter(function (node) {
        return node.id === 'catalog-tags-editor' || node.dataset.catalogTagFilter === 'true';
      });
    const mainRoot = getTagsEditorRoot();
    if (mainRoot && !roots.includes(mainRoot)) {
      roots.unshift(mainRoot);
    }
    return roots;
  }

  function getTagFilterEditors() {
    if (!window.OWPickerEditors) return [];
    return getTagFilterRoots()
      .map(function (editorRoot) {
        return window.OWPickerEditors.get(editorRoot.id);
      })
      .filter(Boolean);
  }

  function getTagGroupFiltersRoot() {
    return document.querySelector('[data-catalog-tag-groups-root]');
  }

  function getGenresEditor() {
    return window.OWPickerEditors ? window.OWPickerEditors.get('catalog-genres-editor') : null;
  }

  function getDependenciesEditor() {
    return window.OWPickerEditors ? window.OWPickerEditors.get('catalog-dependencies-editor') : null;
  }

  function getDependenciesEditorRoot() {
    return document.getElementById('catalog-dependencies-editor');
  }

  function getConflictsEditor() {
    return window.OWPickerEditors ? window.OWPickerEditors.get('catalog-conflicts-editor') : null;
  }

  function getConflictsEditorRoot() {
    return document.getElementById('catalog-conflicts-editor');
  }

  const dependencyItemModes = new Map();
  const tagItemModes = new Map();

  const CATALOG_TAG_FILTER_MODES = {
    tags: 'tags',
    excluded_tags: 'excluded_tags',
  };

  function normalizeDependencyFilterMode(value) {
    const normalized = String(value || '').trim();
    return normalized === CATALOG_DEPENDENCY_FILTER_MODES.excluded_dependencies
      ? CATALOG_DEPENDENCY_FILTER_MODES.excluded_dependencies
      : CATALOG_DEPENDENCY_FILTER_MODES.dependencies;
  }

  function getDependencyItemId(itemNode) {
    if (!(itemNode instanceof Element)) return '';
    return String(itemNode.dataset.pickerId || '').trim();
  }

  function getDependencyItemNodes(itemId) {
    const normalizedId = String(itemId || '').trim();
    const root = getDependenciesEditorRoot();
    if (!root || normalizedId === '') return [];

    return Array.from(root.querySelectorAll('[data-picker-id="' + normalizedId + '"]'));
  }

  function applyDependencyItemModeToNode(itemNode, mode, selected) {
    if (!(itemNode instanceof Element)) return;

    const normalizedMode = normalizeDependencyFilterMode(mode);
    const isSelected = typeof selected === 'boolean'
      ? selected
      : itemNode.classList.contains('is-selected') || itemNode.dataset.pickerSlot === 'selected';

    itemNode.dataset.catalogDependenciesMode = normalizedMode;
    itemNode.dataset.catalogDependenciesSelected = isSelected ? 'true' : 'false';

    itemNode.querySelectorAll('[data-action="catalog-dependencies-mode"]').forEach(function (button) {
      const buttonMode = normalizeDependencyFilterMode(button.dataset.dependenciesMode);
      const isActive = buttonMode === normalizedMode;
      button.classList.toggle('is-active', isActive);
      button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
  }

  function syncDependencyItemModeState(itemId) {
    const normalizedId = String(itemId || '').trim();
    if (!normalizedId) return;

    const mode = getDependencyItemMode(normalizedId);
    getDependencyItemNodes(normalizedId).forEach(function (itemNode) {
      applyDependencyItemModeToNode(itemNode, mode);
    });
  }

  function getDependencyItemMode(itemId) {
    const normalizedId = String(itemId || '').trim();
    if (!normalizedId) return CATALOG_DEPENDENCY_FILTER_MODES.dependencies;

    if (dependencyItemModes.has(normalizedId)) {
      return normalizeDependencyFilterMode(dependencyItemModes.get(normalizedId));
    }

    const itemNodes = getDependencyItemNodes(normalizedId);
    const selectedNode = itemNodes.find(function (node) {
      return node.dataset.pickerSlot === 'selected' || node.classList.contains('is-selected');
    });
    const node = selectedNode || itemNodes[0] || null;
    if (node && node.dataset.catalogDependenciesMode) {
      const mode = normalizeDependencyFilterMode(node.dataset.catalogDependenciesMode);
      dependencyItemModes.set(normalizedId, mode);
      return mode;
    }

    return CATALOG_DEPENDENCY_FILTER_MODES.dependencies;
  }

  function setDependencyItemMode(itemId, mode, skipSync = false) {
    const normalizedId = String(itemId || '').trim();
    if (!normalizedId) return CATALOG_DEPENDENCY_FILTER_MODES.dependencies;

    const normalizedMode = normalizeDependencyFilterMode(mode);
    dependencyItemModes.set(normalizedId, normalizedMode);
    if (!skipSync) {
      syncDependencyItemModeState(normalizedId);
    }
    return normalizedMode;
  }

  window.OWCatalogDependencies = window.OWCatalogDependencies || {};
  window.OWCatalogDependencies.getItemMode = getDependencyItemMode;
  window.OWCatalogDependencies.setItemMode = setDependencyItemMode;
  window.OWCatalogDependencies.decorateItemModeControls = function decorateDependencyItemModeControls(itemNode, itemId, selected) {
    const normalizedId = String(itemId || '').trim();
    const mode = getDependencyItemMode(normalizedId);
    applyDependencyItemModeToNode(itemNode, mode, selected);
  };
  window.OWCatalogDependencies.applyCardMode = function applyCatalogDependencyCardMode(mode, editor, itemNode) {
    const normalizedMode = normalizeDependencyFilterMode(mode);
    const pickerEditor = editor && typeof editor.toggle === 'function' ? editor : null;
    const itemId = getDependencyItemId(itemNode);
    if (!itemId) return;
    const selectedIds = getSelectedDependencyIds();
    const isAlreadySelected = itemId !== ''
      && selectedIds.some(function (selectedId) {
        return String(selectedId) === itemId;
      });

    setDependencyItemMode(itemId, normalizedMode, true);
    if (pickerEditor && itemNode instanceof Element && !isAlreadySelected) {
      suppressDependencySync = true;
      try {
        pickerEditor.toggle(itemNode);
      } finally {
        suppressDependencySync = false;
      }
    }

    syncDependencyItemModeState(itemId);
    syncDependenciesUrlFromSelection(true);
  };

  function normalizeTagFilterMode(value) {
    const normalized = String(value || '').trim();
    return normalized === CATALOG_TAG_FILTER_MODES.excluded_tags
      ? CATALOG_TAG_FILTER_MODES.excluded_tags
      : CATALOG_TAG_FILTER_MODES.tags;
  }

  function getTagItemId(itemNode) {
    if (!(itemNode instanceof Element)) return '';
    return String(itemNode.dataset.pickerId || '').trim();
  }

  function getTagItemNodes(itemId) {
    const normalizedId = String(itemId || '').trim();
    if (normalizedId === '') return [];

    return getTagFilterRoots().flatMap(function (editorRoot) {
      return Array.from(editorRoot.querySelectorAll('[data-picker-id="' + normalizedId + '"]'));
    });
  }

  function applyTagItemModeToNode(itemNode, mode, selected) {
    if (!(itemNode instanceof Element)) return;

    const normalizedMode = normalizeTagFilterMode(mode);
    const isSelected = typeof selected === 'boolean'
      ? selected
      : itemNode.classList.contains('is-selected') || itemNode.dataset.pickerSlot === 'selected';

    itemNode.dataset.catalogTagFilterMode = normalizedMode;
    itemNode.dataset.catalogTagFilterSelected = isSelected ? 'true' : 'false';

    itemNode.querySelectorAll('[data-action="catalog-tags-mode"]').forEach(function (button) {
      const buttonMode = normalizeTagFilterMode(button.dataset.tagMode);
      const isActive = buttonMode === normalizedMode;
      button.classList.toggle('is-active', isActive);
      button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
  }

  function syncTagItemModeState(itemId) {
    const normalizedId = String(itemId || '').trim();
    if (!normalizedId) return;

    const mode = getTagItemMode(normalizedId);
    getTagItemNodes(normalizedId).forEach(function (itemNode) {
      applyTagItemModeToNode(itemNode, mode);
    });
  }

  function getTagItemMode(itemId) {
    const normalizedId = String(itemId || '').trim();
    if (!normalizedId) return CATALOG_TAG_FILTER_MODES.tags;

    if (tagItemModes.has(normalizedId)) {
      return normalizeTagFilterMode(tagItemModes.get(normalizedId));
    }

    const itemNodes = getTagItemNodes(normalizedId);
    const selectedNode = itemNodes.find(function (node) {
      return node.dataset.pickerSlot === 'selected' || node.classList.contains('is-selected');
    });
    const node = selectedNode || itemNodes[0] || null;
    if (node && node.dataset.catalogTagFilterMode) {
      const mode = normalizeTagFilterMode(node.dataset.catalogTagFilterMode);
      tagItemModes.set(normalizedId, mode);
      return mode;
    }

    return CATALOG_TAG_FILTER_MODES.tags;
  }

  function setTagItemMode(itemId, mode, skipSync = false) {
    const normalizedId = String(itemId || '').trim();
    if (!normalizedId) return CATALOG_TAG_FILTER_MODES.tags;

    const normalizedMode = normalizeTagFilterMode(mode);
    tagItemModes.set(normalizedId, normalizedMode);
    if (!skipSync) {
      syncTagItemModeState(normalizedId);
    }
    return normalizedMode;
  }

  window.OWCatalogTags = window.OWCatalogTags || {};
  window.OWCatalogTags.getItemMode = getTagItemMode;
  window.OWCatalogTags.setItemMode = setTagItemMode;
  window.OWCatalogTags.clearItemModes = function clearTagItemModes() {
    tagItemModes.clear();
  };
  window.OWCatalogTags.applyCardMode = function applyCatalogTagCardMode(mode, editor, itemNode) {
    const normalizedMode = normalizeTagFilterMode(mode);
    const pickerEditor = editor && typeof editor.toggle === 'function' ? editor : null;
    const itemId = getTagItemId(itemNode);
    if (!itemId) return;
    const selectedIds = getSelectedTagIds();
    const isAlreadySelected = itemId !== ''
      && selectedIds.some(function (selectedId) {
        return String(selectedId) === itemId;
      });

    setTagItemMode(itemId, normalizedMode, true);
    if (pickerEditor && itemNode instanceof Element && !isAlreadySelected) {
      suppressTagSync = true;
      try {
        pickerEditor.toggle(itemNode);
      } finally {
        suppressTagSync = false;
      }
    }

    syncTagItemModeState(itemId);

    if (pickerEditor && typeof pickerEditor.isOpen === 'function' && pickerEditor.isOpen()) {
      pendingTagSync = true;
      return;
    }

    syncTagsUrlFromSelection(getSelectedTagSelection(), true);
  };

  function getCatalogModTypeSelect() {
    return document.getElementById('mod-type-select');
  }

  function normalizeCatalogModType(value) {
    const normalized = String(value || 'all');
    return Object.prototype.hasOwnProperty.call(CATALOG_MOD_TYPE_CONFIGS, normalized)
      ? normalized
      : 'all';
  }

  function getCatalogModTypeConfig(value) {
    return CATALOG_MOD_TYPE_CONFIGS[normalizeCatalogModType(value)] || CATALOG_MOD_TYPE_CONFIGS.all;
  }

  function resolveCatalogModTypeFromParams(params) {
    const rawMin = parseNumericValue(params.get('dependents_count_min', ''), null);
    const rawMax = parseNumericValue(params.get('dependents_count_max', ''), null);

    for (const key in CATALOG_MOD_TYPE_CONFIGS) {
      const config = CATALOG_MOD_TYPE_CONFIGS[key];
      if (config.min === rawMin && config.max === rawMax) {
        return key;
      }
    }

    return 'all';
  }

  function syncCatalogModTypeSelect() {
    const select = getCatalogModTypeSelect();
    if (!select) return;

    select.value = resolveCatalogModTypeFromParams(URLManager.getParams());
  }

  function applyCatalogModTypeSelect(input) {
    const select = input instanceof Element ? input : getCatalogModTypeSelect();
    if (!select) return;

    const modType = normalizeCatalogModType(select.value);
    const config = getCatalogModTypeConfig(modType);
    const updates = [
      new Dictionary({
        key: 'dependents_count_min',
        value: config.min === null ? null : config.min,
        default: null,
      }),
      new Dictionary({
        key: 'dependents_count_max',
        value: config.max === null ? null : config.max,
        default: null,
      }),
      new Dictionary({ key: 'page', value: 0 }),
    ];

    URLManager.updateParams(updates);
    resetCatalog();
  }

  function getCatalogGameTypeSelect() {
    return document.getElementById('catalog-game-type-select');
  }

  function normalizeCatalogGameType(value) {
    const normalized = String(value || 'all').trim().toLowerCase();
    if (normalized === 'app' || normalized === 'game') return normalized;
    return 'all';
  }

  function resolveCatalogGameTypeFromParams(params) {
    const rawGameType = String(params.get('game_type', '') || '');
    const rawLegacyTypes = String(params.get('types', '') || '');
    return normalizeCatalogGameType(rawGameType !== '' ? rawGameType : rawLegacyTypes);
  }

  function syncCatalogGameTypeSelect() {
    const select = getCatalogGameTypeSelect();
    if (!select) return;

    select.value = resolveCatalogGameTypeFromParams(URLManager.getParams());
  }

  function applyCatalogGameTypeSelect(input) {
    const select = input instanceof Element ? input : getCatalogGameTypeSelect();
    if (!select) return;

    const gameType = normalizeCatalogGameType(select.value);
    URLManager.updateParams([
      new Dictionary({ key: 'game_type', value: gameType, default: 'all' }),
      new Dictionary({ key: 'page', value: 0 }),
    ]);
    resetCatalog();
  }

  const CATALOG_RANGE_CONFIGS = {
    size_direct: {
      minParam: 'size_direct_min',
      maxParam: 'size_direct_max',
    },
    size_torrent: {
      minParam: 'size_torrent_min',
      maxParam: 'size_torrent_max',
    },
    size_unpacked: {
      minParam: 'size_unpacked_min',
      maxParam: 'size_unpacked_max',
    },
  };

  let catalogRangeFeed = null;
  let catalogRangeDrag = null;

  function getCatalogRangeFeedUrl() {
    if (getCatalogKind() === 'modpack') return '';
    const feedPath = apiPaths.mod && apiPaths.mod.feed
      ? apiPaths.mod.feed.path
      : '';
    if (!feedPath) return '';

    const params = URLManager.getParams();
    const gameId = parseNumericValue(params.get('game', ''), null);
    const userId = parseNumericValue(params.get('user', ''), null);
    const showNotPublic = params.get('show_not_public', 'false') === 'true';
    const query = new URLSearchParams();

    if (gameId !== null && gameId > 0) {
      query.set('game', String(gameId));
    }

    if (showNotPublic && userId !== null && userId > 0) {
      query.set('user', String(userId));
      query.set('show_not_public', 'true');
    }

    const queryString = query.toString();
    return queryString ? apiUrl(feedPath) + '?' + queryString : apiUrl(feedPath);
  }

  function getCatalogRangeSetting() {
    return document.querySelector('setting.catalog-range-setting');
  }

  function getCatalogRangeGroup(key) {
    return document.querySelector('setting.catalog-range-setting .catalog-range-group[data-range-key="' + key + '"]');
  }

  function getCatalogRangeInput(key, role) {
    const group = getCatalogRangeGroup(key);
    if (!group) return null;
    return group.querySelector('input[data-action="catalog-range"][data-range-role="' + role + '"]');
  }

  function getCatalogRangeCurrentNode(key) {
    return document.querySelector('[data-range-current="' + key + '"]');
  }

  function getCatalogRangeSliderNode(key) {
    const group = getCatalogRangeGroup(key);
    if (!group) return null;
    return group.querySelector('.catalog-range-slider');
  }

  function getCatalogRangeFillNode(key) {
    const slider = getCatalogRangeSliderNode(key);
    if (!slider) return null;
    return slider.querySelector('.catalog-range-slider__fill');
  }

  function getCatalogRangeSliderRect(slider) {
    const track = slider.querySelector('.catalog-range-slider__track');
    const target = track || slider;
    return target.getBoundingClientRect();
  }

  function getCatalogRangePercentFromClientX(slider, clientX) {
    const rect = getCatalogRangeSliderRect(slider);
    if (!rect.width) return 0;

    const percent = ((clientX - rect.left) / rect.width) * 100;
    return Math.max(0, Math.min(100, percent));
  }

  function snapCatalogRangeValue(value, bounds, step) {
    if (!Number.isFinite(value)) return bounds.min;

    const safeStep = Math.max(1, step || 1);
    // Snap to the exact ends so the slider can reach the feed bounds.
    if (value <= bounds.min + safeStep / 2) return bounds.min;
    if (value >= bounds.max - safeStep / 2) return bounds.max;

    const snapped = bounds.min + Math.round((value - bounds.min) / safeStep) * safeStep;
    return clampNumericValue(snapped, bounds.min, bounds.max);
  }

  function resolveCatalogRangeRoleFromPointer(key, percent, bounds) {
    const minInput = getCatalogRangeInput(key, 'min');
    const maxInput = getCatalogRangeInput(key, 'max');
    if (!minInput || !maxInput) return 'min';

    const minValue = clampNumericValue(parseNumericValue(minInput.value, bounds.min), bounds.min, bounds.max);
    const maxValue = clampNumericValue(parseNumericValue(maxInput.value, bounds.max), bounds.min, bounds.max);
    const denominator = Math.max(bounds.max - bounds.min, 1);
    const minPercent = ((minValue - bounds.min) / denominator) * 100;
    const maxPercent = ((maxValue - bounds.min) / denominator) * 100;
    const minDistance = Math.abs(percent - minPercent);
    const maxDistance = Math.abs(percent - maxPercent);

    if (Math.abs(minDistance - maxDistance) < 0.0001) {
      return percent <= (minPercent + maxPercent) / 2 ? 'min' : 'max';
    }

    return minDistance < maxDistance ? 'min' : 'max';
  }

  function updateCatalogRangePointerValue(key, clientX, role, triggerReset) {
    const slider = getCatalogRangeSliderNode(key);
    const bounds = getCatalogRangeBounds(key);
    const minInput = getCatalogRangeInput(key, 'min');
    const maxInput = getCatalogRangeInput(key, 'max');

    if (!slider || !minInput || !maxInput || bounds.min === null || bounds.max === null) {
      return false;
    }

    const percent = getCatalogRangePercentFromClientX(slider, clientX);
    const step = computeCatalogRangeStep(bounds.min, bounds.max);
    const rawValue = bounds.min + ((bounds.max - bounds.min) * percent) / 100;
    const snappedValue = snapCatalogRangeValue(rawValue, bounds, step);

    if (role === 'min') {
      minInput.value = String(Math.min(snappedValue, parseNumericValue(maxInput.value, bounds.max)));
    } else {
      maxInput.value = String(Math.max(snappedValue, parseNumericValue(minInput.value, bounds.min)));
    }

    return syncCatalogRangeGroupFromInputs(key, triggerReset, role);
  }

  function handleCatalogRangePointerDown(event) {
    if (!(event.target instanceof Element)) return;
    if (event.button !== 0) return;

    const slider = event.target.closest('.catalog-range-slider');
    if (!slider) return;

    const key = slider.dataset.rangeSlider || '';
    const bounds = getCatalogRangeBounds(key);
    const minInput = getCatalogRangeInput(key, 'min');
    const maxInput = getCatalogRangeInput(key, 'max');
    if (!key || !minInput || !maxInput || minInput.disabled || maxInput.disabled || bounds.min === null || bounds.max === null) {
      return;
    }

    const percent = getCatalogRangePercentFromClientX(slider, event.clientX);
    const role = resolveCatalogRangeRoleFromPointer(key, percent, bounds);

    catalogRangeDrag = {
      key,
      pointerId: event.pointerId,
      role,
    };

    slider.classList.add('is-dragging');
    if (typeof slider.setPointerCapture === 'function') {
      try {
        slider.setPointerCapture(event.pointerId);
      } catch (error) {
        // Ignore pointer capture failures; dragging still works via the document handlers.
      }
    }

    updateCatalogRangePointerValue(key, event.clientX, role, false);

    const activeInput = getCatalogRangeInput(key, role);
    if (activeInput && typeof activeInput.focus === 'function') {
      try {
        activeInput.focus({ preventScroll: true });
      } catch (error) {
        activeInput.focus();
      }
    }

    event.preventDefault();
  }

  function finishCatalogRangeDrag(event, triggerReset) {
    if (!catalogRangeDrag) return;
    if (event.pointerId !== undefined && event.pointerId !== null && catalogRangeDrag.pointerId !== event.pointerId) {
      return;
    }

    const { key, pointerId, role } = catalogRangeDrag;
    const slider = getCatalogRangeSliderNode(key);
    if (slider) {
      slider.classList.remove('is-dragging');
      if (typeof slider.releasePointerCapture === 'function') {
        try {
          slider.releasePointerCapture(pointerId);
        } catch (error) {
          // Ignore release errors when capture was never established.
        }
      }
    }

    syncCatalogRangeGroupFromInputs(key, triggerReset, role);
    catalogRangeDrag = null;
    event.preventDefault();
  }

  function handleCatalogRangePointerMove(event) {
    if (!catalogRangeDrag) return;
    if (event.pointerId !== catalogRangeDrag.pointerId) return;

    updateCatalogRangePointerValue(catalogRangeDrag.key, event.clientX, catalogRangeDrag.role, false);
    event.preventDefault();
  }

  function handleCatalogRangePointerUp(event) {
    finishCatalogRangeDrag(event, true);
  }

  function handleCatalogRangePointerCancel(event) {
    finishCatalogRangeDrag(event, true);
  }

  function parseNumericValue(value, fallback = null) {
    if (value === null || value === undefined) return fallback;
    if (typeof value === 'string' && value.trim() === '') return fallback;
    const numericValue = Number(value);
    return Number.isFinite(numericValue) ? numericValue : fallback;
  }

  function clampNumericValue(value, min, max) {
    if (!Number.isFinite(value)) return value;
    return Math.min(Math.max(value, min), max);
  }

  function normalizeRangeBounds(minValue, maxValue, fallbackMin = null, fallbackMax = null) {
    let min = parseNumericValue(minValue, fallbackMin);
    let max = parseNumericValue(maxValue, fallbackMax);

    if (min === null && max === null) {
      return { min: fallbackMin, max: fallbackMax };
    }

    if (min === null) {
      min = max;
    }
    if (max === null) {
      max = min;
    }

    if (min === null || max === null) {
      return { min: fallbackMin, max: fallbackMax };
    }

    if (min > max) {
      const swap = min;
      min = max;
      max = swap;
    }

    return { min, max };
  }

  function formatCatalogSize(value) {
    const numericValue = parseNumericValue(value, null);
    if (numericValue === null) return '—';

    const units = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ'];
    let size = Math.abs(numericValue);
    let unitIndex = 0;

    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex += 1;
    }

    const formattedSize = size.toLocaleString('ru-RU', {
      maximumFractionDigits: 1,
    });
    const prefix = numericValue < 0 ? '-' : '';
    return prefix + formattedSize + ' ' + units[unitIndex];
  }

  function formatCatalogRangeSummary(minValue, maxValue) {
    const minText = formatCatalogSize(minValue);
    const maxText = formatCatalogSize(maxValue);
    if (minText === maxText) return minText;
    return minText + ' — ' + maxText;
  }

  function computeCatalogRangeStep(minValue, maxValue) {
    const range = Math.abs(parseNumericValue(maxValue, 0) - parseNumericValue(minValue, 0));
    if (!Number.isFinite(range) || range <= 1) return 1;

    const roughStep = range / 200;
    if (roughStep < 1) return 1;

    const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
    const normalized = roughStep / magnitude;
    let nice = 10;

    if (normalized <= 1) {
      nice = 1;
    } else if (normalized <= 2) {
      nice = 2;
    } else if (normalized <= 5) {
      nice = 5;
    }

    return Math.max(1, Math.round(nice * magnitude));
  }

  function getCatalogRangeBounds(key) {
    const range = catalogRangeFeed && catalogRangeFeed[key] ? catalogRangeFeed[key] : null;
    return {
      min: range ? parseNumericValue(range.min, null) : null,
      max: range ? parseNumericValue(range.max, null) : null,
    };
  }

  function setCatalogRangeControlsDisabled(disabled) {
    const setting = getCatalogRangeSetting();
    if (setting) {
      setting.setAttribute('aria-busy', disabled ? 'true' : 'false');
    }

    document.querySelectorAll('input[data-action="catalog-range"]').forEach(function (input) {
      if ('disabled' in input) {
        input.disabled = disabled;
      }
    });
  }

  function normalizeCatalogTagGroupItems(rawGroups) {
    const items = Array.isArray(rawGroups) ? rawGroups : [];
    return items
      .map(function (item) {
        const id = String(item && item.id !== undefined ? item.id : '').trim();
        const name = String(item && item.name !== undefined ? item.name : '').trim();
        if (!/^\d+$/.test(id) || !name) return null;
        return { id, name };
      })
      .filter(Boolean)
      .sort(function (left, right) {
        return left.name.localeCompare(right.name, 'ru-RU');
      });
  }

  function buildCatalogTagGroupEditorId(groupId) {
    return 'catalog-tag-group-' + String(groupId || '').trim() + '-editor';
  }

  function createCatalogTagGroupEditor(group) {
    const editorId = buildCatalogTagGroupEditorId(group.id);
    const editor = document.createElement('div');
    editor.id = editorId;
    editor.className = 'picker-editor picker-editor--chips catalog-tag-group-picker';
    editor.dataset.pickerEditor = '';
    editor.dataset.pickerEditorKind = 'tags';
    editor.dataset.catalogTagFilter = 'true';
    editor.dataset.catalogTagGroupId = group.id;
    editor.dataset.pickerContextGameId = '';
    editor.dataset.pickerContextTagGroupId = group.id;
    editor.dataset.pickerShowOptionalToggle = 'false';
    editor.dataset.pickerShowViewLink = 'false';
    editor.dataset.pickerItemImageAlt = '';
    editor.dataset.pickerRemoveActionAlt = '';
    editor.setAttribute('import-height', '#' + editorId + ' .picker-editor__shell');

    const shell = document.createElement('div');
    shell.className = 'picker-editor__shell';
    const main = document.createElement('div');
    main.className = 'picker-editor__main';

    const selectedList = document.createElement('div');
    selectedList.className = 'picker-editor__selected-list';
    selectedList.dataset.pickerSlot = 'selected';
    const selectedEmpty = document.createElement('p');
    selectedEmpty.className = 'picker-editor__empty';
    selectedEmpty.textContent = group.name + ' не выбрано';
    selectedList.appendChild(selectedEmpty);

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'picker-editor__toggle small';
    toggle.dataset.pickerToggle = '';
    toggle.textContent = 'Выбрать ' + group.name;

    const popup = document.createElement('div');
    popup.className = 'picker-editor__popup';
    popup.dataset.pickerPopup = '';

    const search = document.createElement('input');
    search.className = 'picker-editor__search';
    search.dataset.pickerSearch = '';
    search.type = 'text';
    search.placeholder = 'Поиск...';

    const resultsList = document.createElement('div');
    resultsList.className = 'picker-editor__results-list';
    resultsList.dataset.pickerSlot = 'results';
    const resultsEmpty = document.createElement('p');
    resultsEmpty.className = 'picker-editor__empty';
    resultsEmpty.textContent = 'Не найдено';
    resultsList.appendChild(resultsEmpty);

    const footer = document.createElement('div');
    footer.className = 'picker-editor__footer';
    const showMore = document.createElement('p');
    showMore.className = 'picker-editor__show-more';
    showMore.dataset.pickerShowMore = '';
    showMore.hidden = true;
    footer.appendChild(showMore);

    popup.append(search, resultsList, footer);
    main.append(selectedList, toggle, popup);
    shell.appendChild(main);
    editor.appendChild(shell);

    return editor;
  }

  function syncCatalogTagGroupFilters(rawGroups) {
    const container = getTagGroupFiltersRoot();
    if (!container) return false;

    const groups = normalizeCatalogTagGroupItems(rawGroups);
    const signature = groups.map(function (group) {
      return group.id + ':' + group.name;
    }).join('|');

    if (container.dataset.catalogTagGroupsSignature === signature) {
      return false;
    }

    container.replaceChildren();
    container.hidden = groups.length === 0;
    container.dataset.catalogTagGroupsSignature = signature;

    groups.forEach(function (group) {
      container.appendChild(createCatalogTagGroupEditor(group));
    });

    if (window.OWTagsEditors && typeof window.OWTagsEditors.init === 'function') {
      window.OWTagsEditors.init();
    }

    bindPickerEvents();
    syncTagsSearchGame(URLManager.getParams().get('game', ''));
    void hydrateTagsFilter(Array.from(new Set([
      ...parseTagsParam(URLManager.getParams().get('tags', '')),
      ...parseTagsParam(URLManager.getParams().get('excluded_tags', '')),
    ])));
    applyCatalogState(resolveCatalogState());

    return true;
  }

  function updateCatalogRangeGroupState(key, values, bounds, activeRole = '') {
    const group = getCatalogRangeGroup(key);
    const slider = getCatalogRangeSliderNode(key);
    const fillNode = getCatalogRangeFillNode(key);
    const minInput = getCatalogRangeInput(key, 'min');
    const maxInput = getCatalogRangeInput(key, 'max');
    const currentNode = getCatalogRangeCurrentNode(key);

    if (!group || !slider || !minInput || !maxInput || !currentNode || bounds.min === null || bounds.max === null) {
      return;
    }

    const minValue = clampNumericValue(parseNumericValue(values.min, bounds.min), bounds.min, bounds.max);
    const maxValue = clampNumericValue(parseNumericValue(values.max, bounds.max), bounds.min, bounds.max);
    const normalized = normalizeRangeBounds(minValue, maxValue, bounds.min, bounds.max);
    const touchStep = computeCatalogRangeStep(bounds.min, bounds.max);
    const denominator = Math.max(bounds.max - bounds.min, 1);
    const minPercent = Math.max(0, Math.min(100, ((normalized.min - bounds.min) / denominator) * 100));
    const maxPercent = Math.max(0, Math.min(100, ((normalized.max - bounds.min) / denominator) * 100));
    const fillWidth = Math.max(0, maxPercent - minPercent);
    const touching = Math.abs(normalized.max - normalized.min) <= touchStep;

    [minInput, maxInput].forEach(function (input) {
      input.min = String(bounds.min);
      input.max = String(bounds.max);
      input.step = '1';
      input.disabled = false;
    });

    let minZIndex = touching ? 3 : 2;
    let maxZIndex = touching ? 4 : 3;
    if (activeRole === 'min') {
      minZIndex = 4;
      maxZIndex = 3;
    } else if (activeRole === 'max') {
      minZIndex = 3;
      maxZIndex = 4;
    }

    minInput.style.zIndex = String(minZIndex);
    maxInput.style.zIndex = String(maxZIndex);

    minInput.value = String(normalized.min);
    maxInput.value = String(normalized.max);

    currentNode.textContent = formatCatalogRangeSummary(normalized.min, normalized.max);

    slider.style.setProperty('--range-fill-left', minPercent.toFixed(3) + '%');
    slider.style.setProperty('--range-fill-width', fillWidth.toFixed(3) + '%');
    if (fillNode) {
      fillNode.setAttribute('aria-hidden', 'true');
    }

    minInput.setAttribute('aria-valuemin', String(bounds.min));
    minInput.setAttribute('aria-valuemax', String(bounds.max));
    minInput.setAttribute('aria-valuenow', String(normalized.min));
    minInput.setAttribute('aria-valuetext', formatCatalogSize(normalized.min));
    maxInput.setAttribute('aria-valuemin', String(bounds.min));
    maxInput.setAttribute('aria-valuemax', String(bounds.max));
    maxInput.setAttribute('aria-valuenow', String(normalized.max));
    maxInput.setAttribute('aria-valuetext', formatCatalogSize(normalized.max));
  }

  function getCatalogRangeValuesFromParams(params, key, bounds) {
    const config = CATALOG_RANGE_CONFIGS[key];
    if (!config) return { min: bounds.min, max: bounds.max };

    const rawMin = parseNumericValue(params.get(config.minParam, ''), bounds.min);
    const rawMax = parseNumericValue(params.get(config.maxParam, ''), bounds.max);
    return normalizeRangeBounds(rawMin, rawMax, bounds.min, bounds.max);
  }

  function syncCatalogRangeUrl(key, values, bounds, triggerReset) {
    const config = CATALOG_RANGE_CONFIGS[key];
    if (!config || bounds.min === null || bounds.max === null) return false;

    const params = URLManager.getParams();
    const currentValues = getCatalogRangeValuesFromParams(params, key, bounds);
    if (currentValues.min === values.min && currentValues.max === values.max) {
      return false;
    }

    URLManager.updateParams([
      new Dictionary({ key: config.minParam, value: values.min, default: bounds.min }),
      new Dictionary({ key: config.maxParam, value: values.max, default: bounds.max }),
      new Dictionary({ key: 'page', value: 0 }),
    ]);

    if (triggerReset) {
      resetCatalog();
    }
    return true;
  }

  function syncCatalogRangeGroupFromInputs(key, triggerReset, changedRole = '') {
    const bounds = getCatalogRangeBounds(key);
    const config = CATALOG_RANGE_CONFIGS[key];
    const minInput = getCatalogRangeInput(key, 'min');
    const maxInput = getCatalogRangeInput(key, 'max');

    if (!config || !minInput || !maxInput || bounds.min === null || bounds.max === null) {
      return false;
    }

    let minValue = parseNumericValue(minInput.value, bounds.min);
    let maxValue = parseNumericValue(maxInput.value, bounds.max);
    const activeRole = changedRole || (document.activeElement === minInput ? 'min' : (document.activeElement === maxInput ? 'max' : ''));

    if (activeRole === 'min' && minValue > maxValue) {
      maxValue = minValue;
    } else if (activeRole === 'max' && maxValue < minValue) {
      minValue = maxValue;
    } else if (minValue > maxValue) {
      const swap = minValue;
      minValue = maxValue;
      maxValue = swap;
    }

    const normalized = normalizeRangeBounds(minValue, maxValue, bounds.min, bounds.max);
    updateCatalogRangeGroupState(key, normalized, bounds, activeRole);
    if (triggerReset) {
      return syncCatalogRangeUrl(key, normalized, bounds, true);
    }
    return true;
  }

  async function loadCatalogRangeFeed() {
    const feedUrl = getCatalogRangeFeedUrl();
    setCatalogRangeControlsDisabled(true);

    if (!feedUrl) {
      catalogRangeFeed = null;
      syncCatalogTagGroupFilters([]);
      return false;
    }

    try {
      const response = await fetch(feedUrl, {
        method: 'GET',
        redirect: 'follow',
        credentials: 'include',
      });

      const payload = await response.json();
      if (!response.ok || !payload || typeof payload !== 'object') {
        throw new Error('Invalid catalog range feed response');
      }

      if (
        !Object.prototype.hasOwnProperty.call(payload, 'count')
        || !payload.size_direct
        || typeof payload.size_direct !== 'object'
        || !payload.size_torrent
        || typeof payload.size_torrent !== 'object'
        || !payload.size_unpacked
        || typeof payload.size_unpacked !== 'object'
      ) {
        throw new Error('Invalid catalog range feed response');
      }

      const feedCount = parseNumericValue(payload.count, null);
      if (feedCount === null) {
        throw new Error('Invalid catalog range feed response');
      }

      const directBounds = normalizeRangeBounds(payload.size_direct.min, payload.size_direct.max, null, null);
      const torrentBounds = normalizeRangeBounds(payload.size_torrent.min, payload.size_torrent.max, null, null);
      const unpackedBounds = normalizeRangeBounds(
        payload.size_unpacked.min,
        payload.size_unpacked.max,
        null,
        null,
      );

      catalogRangeFeed = {
        count: feedCount,
        size_direct: directBounds,
        size_torrent: torrentBounds,
        size_unpacked: unpackedBounds,
      };
      syncCatalogTagGroupFilters(payload.tag_groups);

      const hasSizeBounds = directBounds.min !== null && directBounds.max !== null
        && torrentBounds.min !== null && torrentBounds.max !== null;
      const hasUnpackedBounds = unpackedBounds.min !== null && unpackedBounds.max !== null;
      const hasValidBounds = hasSizeBounds && hasUnpackedBounds;
      setCatalogRangeControlsDisabled(!hasValidBounds);

      if (!hasValidBounds) {
        return false;
      }

      const params = URLManager.getParams();
      const updates = [];
      Object.keys(CATALOG_RANGE_CONFIGS).forEach(function (key) {
        const bounds = getCatalogRangeBounds(key);
        if (bounds.min === null || bounds.max === null) {
          return;
        }

        const values = getCatalogRangeValuesFromParams(params, key, bounds);
        updateCatalogRangeGroupState(key, values, bounds);

        const config = CATALOG_RANGE_CONFIGS[key];
        const currentMin = parseNumericValue(params.get(config.minParam, ''), bounds.min);
        const currentMax = parseNumericValue(params.get(config.maxParam, ''), bounds.max);
        if (currentMin !== values.min || currentMax !== values.max) {
          updates.push(new Dictionary({ key: config.minParam, value: values.min, default: bounds.min }));
          updates.push(new Dictionary({ key: config.maxParam, value: values.max, default: bounds.max }));
        }
      });

      if (updates.length > 0) {
        updates.push(new Dictionary({ key: 'page', value: 0 }));
        URLManager.updateParams(updates);
        return true;
      }

      return false;
    } catch (error) {
      catalogRangeFeed = null;
      syncCatalogTagGroupFilters([]);
      setCatalogRangeControlsDisabled(true);
      return false;
    }
  }

  function resetCatalogAfterRangeFeed(rangeFeedPromise) {
    resetCatalog();
    void Promise.resolve(rangeFeedPromise).then(function (rangeFeedUpdated) {
      if (rangeFeedUpdated) {
        resetCatalog();
      }
    });
  }

  function sortOptionsList(mode) {
    const select = document.querySelector('select#sort-select');
    if (!select) return;
    if (mode === 'modpack') {
      select.classList.remove('game');
      select.classList.remove('mod');
      select.classList.add('modpack');
      return;
    }

    const isGameMode = mode === 'game'
      ? true
      : mode === 'mod'
        ? false
        : Boolean(mode);
    select.classList.toggle('game', !isGameMode);
    select.classList.toggle('mod', isGameMode);
    select.classList.remove('modpack');
  }

  function getCatalogSortSelect() {
    return document.querySelector('select#sort-select');
  }

  function getCatalogSortInvertButton() {
    return document.querySelector('button#sort-select-invert');
  }

  function normalizeCatalogSortValue(sortMode) {
    if (typeof catalogCore.normalizeCatalogSortValue === 'function') {
      return catalogCore.normalizeCatalogSortValue(sortMode);
    }
    return String(sortMode || '').replace(/^-/, '').toLowerCase();
  }

  function getCatalogSortDefaultValue(catalogMode) {
    if (typeof catalogCore.getCatalogSortStateForMode === 'function') {
      return catalogCore.getCatalogSortStateForMode('', catalogMode).value;
    }
    return resolveCatalogMode(catalogMode) === 'game' ? 'mods_count' : 'downloads';
  }

  function isCatalogSortAllowedForMode(sortValue, catalogMode) {
    if (typeof catalogCore.isCatalogSortAllowedForMode === 'function') {
      return catalogCore.isCatalogSortAllowedForMode(sortValue, catalogMode);
    }
    return Boolean(normalizeCatalogSortValue(sortValue));
  }

  function getCatalogSortStateForMode(sortMode, catalogMode) {
    if (typeof catalogCore.getCatalogSortStateForMode === 'function') {
      return catalogCore.getCatalogSortStateForMode(sortMode, catalogMode);
    }
    const value = normalizeCatalogSortValue(sortMode) || getCatalogSortDefaultValue(catalogMode);
    const descending = String(sortMode || '').trim().startsWith('-');
    return { descending, sort: (descending ? '-' : '') + value, value };
  }

  function syncCatalogSortForMode(sortMode, catalogMode) {
    const sortState = getCatalogSortStateForMode(sortMode, catalogMode);
    const select = getCatalogSortSelect();
    if (select) {
      select.value = sortState.value;
    }

    const invertButton = getCatalogSortInvertButton();
    if (invertButton) {
      invertButton.classList.toggle('toggled', sortState.descending);
    }

    return sortState;
  }

  function getGameSetting() {
    return document.querySelector('setting#game-select');
  }

  function getDependencySetting() {
    return document.querySelector('setting#depen');
  }

  function getDependencyEditorSetting() {
    return document.querySelector('setting.catalog-dependencies-setting');
  }

  function setSettingChecked(setting, checked) {
    if (!(setting instanceof Element)) return;
    const input = setting.querySelector('input');
    if (input) {
      input.checked = checked;
    }
  }

  function normalizeCatalogAdultMode(value) {
    if (value === undefined || value === null) return 0;
    const rawValue = String(value).trim();
    if (rawValue === '') return 0;

    const parsed = Number.parseInt(rawValue, 10);
    if (parsed === -1) return -1;
    if (parsed === 0) return 0;
    if (parsed === 1) return 1;
    return 0;
  }

  function getCatalogAdultSelect() {
    return document.getElementById('catalog-adult-select');
  }

  function getCatalogAdultConfirmModal() {
    return document.getElementById('catalog-adult-confirm-modal');
  }

  function syncCatalogAdultMode(mode, options = {}) {
    const normalizedMode = normalizeCatalogAdultMode(mode);
    catalogAdultMode = normalizedMode;

    const select = getCatalogAdultSelect();
    if (select && options.syncSelect !== false) {
      select.value = String(normalizedMode);
    }

    if (root) {
      root.classList.toggle('catalog-adult-mode--adult-only', normalizedMode === 1);
    }

    return normalizedMode;
  }

  function applyCatalogAdultMode(mode) {
    const normalizedMode = syncCatalogAdultMode(mode);
    URLManager.updateParams([
      new Dictionary({ key: 'adult', value: String(normalizedMode), default: '0' }),
      new Dictionary({ key: 'page', value: 0 }),
    ]);
    resetCatalog();
  }

  async function promptCatalogAdultMode() {
    const modal = getCatalogAdultConfirmModal();
    if (window.OWUI && typeof window.OWUI.confirmModal === 'function' && modal) {
      return window.OWUI.confirmModal(modal);
    }

    return window.confirm('точно хотите искать 18+ моды?');
  }

  async function handleCatalogAdultModeChange(input) {
    const select = input instanceof Element ? input : getCatalogAdultSelect();
    if (!select) return;

    const requestedMode = normalizeCatalogAdultMode(select.value);
    if (requestedMode === catalogAdultMode) return;

    if (requestedMode === 1 && catalogAdultMode !== 1) {
      select.value = String(catalogAdultMode);
      const confirmed = await promptCatalogAdultMode();
      if (!confirmed) {
        return;
      }
      applyCatalogAdultMode(1);
      return;
    }

    applyCatalogAdultMode(requestedMode);
  }

  function setCatalogSearchValues(value) {
    document.querySelectorAll('#search-in-catalog-header, #search-in-catalog-menu').forEach(function (input) {
      input.value = value;
    });
  }

  function setEndOfCardsVisible(visible) {
    const label = document.querySelector('label#end-of-cards');
    if (!label) return;
    label.style.display = visible ? '' : 'none';
  }

  function hasNextPage(response) {
    return Boolean(response && response.pagination && response.pagination.has_next);
  }

  function getCatalogUserFilter() {
    return document.getElementById('catalog-user-filter');
  }

  function resolveCatalogState(params = URLManager.getParams()) {
    if (typeof catalogCore.resolveCatalogState === 'function') {
      return catalogCore.resolveCatalogState({
        catalogKind: getCatalogKind(),
        hasUserFilter: Boolean(getCatalogUserFilter()),
        sgame: params.get('sgame', undefined),
      });
    }

    const catalogKind = getCatalogKind() === 'modpack' ? 'modpack' : 'mod';
    const defaultSgame = catalogKind === 'modpack' && getCatalogUserFilter() ? 'no' : 'yes';
    const isGameView = params.get('sgame', defaultSgame) === 'yes';
    return {
      catalogKind,
      defaultSgame,
      isGameView,
      view: isGameView ? 'game' : catalogKind,
    };
  }

  function buildCatalogCleanupUpdates(params, state, extraKeys = []) {
    if (typeof catalogCore.buildCatalogCleanupOps === 'function') {
      return catalogCore.buildCatalogCleanupOps(params, state, extraKeys)
        .map(function (operation) {
          return new Dictionary({
            key: operation.key,
            value: operation.value,
            default: operation.defaultValue,
          });
        });
    }

    return extraKeys
      .filter(function (key) {
        return params.get(key, '') !== '';
      })
      .map(function (key) {
        return new Dictionary({ key, value: '', default: '' });
      });
  }

  function cleanupCatalogParamsForState(params, state, extraKeys = []) {
    const cleanupUpdates = buildCatalogCleanupUpdates(params, state, extraKeys);
    if (cleanupUpdates.length === 0) return params;

    cleanupUpdates.push(new Dictionary({ key: 'page', value: 0 }));
    URLManager.updateParams(cleanupUpdates);
    return URLManager.getParams();
  }

  function getCatalogSettingItems() {
    const menu = document.getElementById('settings-menu');
    if (!menu) return [];
    return Array.from(menu.querySelectorAll(':scope > [data-catalog-views]'));
  }

  function catalogItemSupportsView(item, view) {
    return String(item.dataset.catalogViews || '')
      .split(/\s+/)
      .filter(Boolean)
      .includes(view);
  }

  function removeGeneratedCatalogSeparators() {
    document.querySelectorAll('#settings-menu > hr.catalog-generated-separator').forEach(function (separator) {
      separator.remove();
    });
  }

  function isCatalogSettingItemVisible(item) {
    if (item.hidden) return false;
    if (typeof window.getComputedStyle === 'function') {
      return window.getComputedStyle(item).display !== 'none';
    }
    return true;
  }

  function renderCatalogSeparators() {
    removeGeneratedCatalogSeparators();
    const visibleItems = getCatalogSettingItems().filter(function (item) {
      return isCatalogSettingItemVisible(item);
    });

    visibleItems.forEach(function (item, index) {
      if (index >= visibleItems.length - 1) return;
      const separator = document.createElement('hr');
      separator.className = 'catalog-generated-separator';
      separator.setAttribute('aria-hidden', 'true');
      item.after(separator);
    });
  }

  function closeCatalogEditorsForView(view) {
    if (view !== 'mod') {
      const dependenciesEditor = getDependenciesEditor();
      if (dependenciesEditor && typeof dependenciesEditor.close === 'function') {
        dependenciesEditor.close();
      }

      const conflictsEditor = getConflictsEditor();
      if (conflictsEditor && typeof conflictsEditor.close === 'function') {
        conflictsEditor.close();
      }
    }

    if (view !== 'mod' && view !== 'modpack') {
      getTagFilterEditors().forEach(function (tagsEditor) {
        if (tagsEditor && typeof tagsEditor.close === 'function') {
          tagsEditor.close();
        }
      });
    }

    if (view !== 'game') {
      const genresEditor = getGenresEditor();
      if (genresEditor && typeof genresEditor.close === 'function') {
        suppressGenreSync = true;
        pendingGenreSync = false;
        genresEditor.close();
        suppressGenreSync = false;
      }
    }
  }

  function applyCatalogState(state = resolveCatalogState()) {
    root.dataset.catalogView = state.view;
    root.classList.toggle('catalog-game-selection-mode', state.view === 'game');
    syncCatalogModeSwitch(state.catalogKind);
    sortOptionsList(state.view);

    getCatalogSettingItems().forEach(function (item) {
      item.hidden = !catalogItemSupportsView(item, state.view);
    });

    setSettingChecked(getGameSetting(), state.view === 'game');
    closeCatalogEditorsForView(state.view);
    renderCatalogSeparators();
    return state;
  }

  function parseDependenciesParam(value) {
    return String(value || '')
      .replaceAll('[', '')
      .replaceAll(']', '')
      .replaceAll('_', ',')
      .split(',')
      .map(function (id) {
        return String(id).trim();
      })
      .filter(function (id) {
        return /^\d+$/.test(id);
      });
  }

  function parseTagsParam(value) {
    return String(value || '')
      .replaceAll('[', '')
      .replaceAll(']', '')
      .replaceAll('_', ',')
      .split(',')
      .map(function (id) {
        return String(id).trim();
      })
      .filter(function (id) {
        return /^\d+$/.test(id);
      });
  }

  function parseGenresParam(value) {
    return String(value || '')
      .replaceAll('[', '')
      .replaceAll(']', '')
      .replaceAll('_', ',')
      .split(',')
      .map(function (id) {
        return String(id).trim();
      })
      .filter(function (id) {
        return /^\d+$/.test(id);
      });
  }

  function getSelectedDependencyIds() {
    const editor = getDependenciesEditor();
    if (!editor) return [];

    return editor.getState().visible
      .map(function (item) {
        return String(item.id);
      })
      .filter(function (id) {
        return id.length > 0;
      });
  }

  function getSelectedConflictIds() {
    const editor = getConflictsEditor();
    if (!editor) return [];

    return editor.getState().visible
      .map(function (item) {
        return String(item.id);
      })
      .filter(function (id) {
        return id.length > 0;
      });
  }

  function getSelectedDependencySelection() {
    const editor = getDependenciesEditor();
    const selection = {
      dependencies: [],
      excluded_dependencies: [],
    };

    if (!editor) return selection;

    editor.getState().visible.forEach(function (item) {
      const itemId = String(item.id || '').trim();
      if (!itemId) return;

      const mode = getDependencyItemMode(itemId);
      selection[mode].push(itemId);
    });

    return selection;
  }

  function getSelectedTagIds() {
    const ids = new Set();
    getTagFilterEditors().forEach(function (editor) {
      editor.getState().visible.forEach(function (item) {
        const itemId = String(item.id || '').trim();
        if (itemId.length > 0) {
          ids.add(itemId);
        }
      });
    });
    return Array.from(ids);
  }

  function getSelectedTagSelection() {
    const seen = new Set();
    const selection = {
      tags: [],
      excluded_tags: [],
    };

    getTagFilterEditors().forEach(function (editor) {
      editor.getState().visible.forEach(function (item) {
        const itemId = String(item.id || '').trim();
        if (!itemId || seen.has(itemId)) return;

        seen.add(itemId);
        const mode = getTagItemMode(itemId);
        selection[mode].push(itemId);
      });
    });

    selection.tags.sort(function (a, b) { return Number(a) - Number(b); });
    selection.excluded_tags.sort(function (a, b) { return Number(a) - Number(b); });

    return selection;
  }

  function getSelectedGenreIds() {
    const editor = getGenresEditor();
    if (!editor) return [];

    return editor.getState().visible
      .map(function (item) {
        return String(item.id);
      })
      .filter(function (id) {
        return id.length > 0;
      });
  }

  function clearSelectedDependencies() {
    const editor = getDependenciesEditor();
    if (!editor) return;

    suppressDependencySync = true;
    try {
      editor.clearVisibleSelection();
    } finally {
      suppressDependencySync = false;
    }
  }

  function clearSelectedConflicts() {
    const editor = getConflictsEditor();
    if (!editor) return;

    suppressConflictSync = true;
    try {
      editor.clearVisibleSelection();
    } finally {
      suppressConflictSync = false;
    }
  }

  function clearSelectedTags() {
    const editors = getTagFilterEditors();
    if (!editors.length) {
      tagItemModes.clear();
      return;
    }

    suppressTagSync = true;
    try {
      editors.forEach(function (editor) {
        editor.clearVisibleSelection();
      });
    } finally {
      suppressTagSync = false;
      pendingTagSync = false;
    }

    tagItemModes.clear();

    getTagFilterRoots().forEach(function (editorRoot) {
      editorRoot.querySelectorAll('[data-picker-id]').forEach(function (itemNode) {
        applyTagItemModeToNode(itemNode, CATALOG_TAG_FILTER_MODES.tags);
      });
    });
  }

  function setDependenciesEditorDisabled(disabled) {
    const setting = getDependencyEditorSetting();
    if (setting) {
      setting.classList.toggle('is-disabled', disabled);
    }

    const root = getDependenciesEditorRoot();
    if (!root) return;

    root.classList.toggle('is-disabled', disabled);
    root.setAttribute('aria-disabled', disabled ? 'true' : 'false');

    root.querySelectorAll('[data-picker-toggle], [data-picker-search], [data-picker-create]').forEach(function (control) {
      if ('disabled' in control) {
        control.disabled = disabled;
      }
    });

    if (setting) {
      setting.querySelectorAll('[data-action="catalog-dependencies-mode"]').forEach(function (control) {
        if ('disabled' in control) {
          control.disabled = disabled;
        }
      });
    }
  }

  function syncDependenceSearchGame(gameID) {
    const editor = getDependenciesEditor();
    if (!editor) return;
    editor.setContext({ gameId: gameID ? String(gameID) : '' });
    if (editor.isOpen()) {
      editor.refresh();
    }
  }

  function syncConflictsSearchGame(gameID) {
    const editor = getConflictsEditor();
    if (!editor) return;
    editor.setContext({ gameId: gameID ? String(gameID) : '' });
    if (editor.isOpen()) {
      editor.refresh();
    }
  }

  function syncTagsSearchGame(gameID) {
    getTagFilterEditors().forEach(function (editor) {
      editor.setContext({ gameId: gameID ? String(gameID) : '' });
      if (editor.isOpen()) {
        editor.refresh();
      }
    });
  }

  function getCatalogTagSelectionForValidation() {
    const editorSelection = getSelectedTagSelection();
    const selectedTags = Array.isArray(editorSelection.tags) ? editorSelection.tags : [];
    const excludedTags = Array.isArray(editorSelection.excluded_tags) ? editorSelection.excluded_tags : [];

    if (selectedTags.length > 0 || excludedTags.length > 0) {
      return {
        tags: selectedTags,
        excluded_tags: excludedTags,
      };
    }

    const params = URLManager.getParams();
    return {
      tags: parseTagsParam(params.get('tags', '')),
      excluded_tags: parseTagsParam(params.get('excluded_tags', '')),
    };
  }

  function getCatalogTagSelectionIds(selection) {
    return Array.from(new Set(
      [
        ...(Array.isArray(selection && selection.tags) ? selection.tags : []),
        ...(Array.isArray(selection && selection.excluded_tags) ? selection.excluded_tags : []),
      ]
        .map(function (id) {
          return String(id || '').trim();
        })
        .filter(function (id) {
          return id.length > 0;
        }),
    ));
  }

  async function validateCatalogTagsForContext(selection, gameId) {
    const selectedIds = getCatalogTagSelectionIds(selection);
    if (selectedIds.length === 0) return true;

    const query = new URLSearchParams();
    selectedIds.forEach(function (id) {
      query.append('ids', id);
    });

    const normalizedGameId = String(gameId || '').trim();
    if (normalizedGameId !== '') {
      query.set('game_id', normalizedGameId);
    }

    const response = await fetch(`${apiUrl(apiPaths.tag.list.path)}?${query.toString()}`, {
      method: 'GET',
      credentials: 'include',
    }).catch(function () {
      return null;
    });

    if (!response) {
      return null;
    }

    if (!response.ok) {
      return response.status === 404 ? false : null;
    }

    const data = await response.json().catch(function () {
      return {};
    });
    const normalized = window.OWCore.normalizeCollectionResponse(data);
    const items = Array.isArray(normalized && normalized.items) ? normalized.items : null;
    if (!items) return null;

    const foundIds = new Set(items.map(function (item) {
      return String(item && item.id !== undefined ? item.id : '').trim();
    }).filter(function (id) {
      return id.length > 0;
    }));

    return selectedIds.every(function (id) {
      return foundIds.has(id);
    });
  }

  function syncDependenciesUrlFromSelection(triggerReset) {
    const params = URLManager.getParams();
    const selection = getSelectedDependencySelection();
    const dependenciesValue = selection.dependencies.join('_');
    const excludedDependenciesValue = selection.excluded_dependencies.join('_');
    const currentDependenciesValue = parseDependenciesParam(params.get('dependencies', '')).join('_');
    const currentExcludedDependenciesValue = parseDependenciesParam(params.get('excluded_dependencies', '')).join('_');
    const legacyModeValue = String(params.get('dependencies_mode', '') || '').trim();

    if (
      currentDependenciesValue === dependenciesValue
      && currentExcludedDependenciesValue === excludedDependenciesValue
      && legacyModeValue === ''
    ) {
      return false;
    }

    const hasDependencies = selection.dependencies.length > 0 || selection.excluded_dependencies.length > 0;
    const updates = [
      new Dictionary({ key: 'dependencies', value: dependenciesValue, default: '' }),
      new Dictionary({ key: 'excluded_dependencies', value: excludedDependenciesValue, default: '' }),
      new Dictionary({ key: 'dependencies_mode', value: '', default: '' }),
      new Dictionary({ key: 'page', value: 0 }),
    ];

    if (hasDependencies) {
      updates.push(new Dictionary({ key: 'sgame', value: 'no', default: 'yes' }));
      updates.push(new Dictionary({ key: 'depen', value: 'no', default: 'no' }));
      setSettingChecked(getDependencySetting(), false);
      setSettingChecked(getGameSetting(), false);
      sortOptionsList(false);
    }

    URLManager.updateParams(updates);
    applyCatalogState(resolveCatalogState());
    if (triggerReset) {
      resetCatalog();
    }
    return true;
  }

  function syncExcludedConflictsUrlFromSelection(triggerReset) {
    const params = URLManager.getParams();
    const selectedIds = getSelectedConflictIds();
    const excludedConflictsValue = selectedIds.join('_');
    const currentExcludedConflictsValue = parseDependenciesParam(params.get('excluded_conflicts', '')).join('_');

    if (excludedConflictsValue === currentExcludedConflictsValue) {
      return false;
    }

    const updates = [
      new Dictionary({ key: 'excluded_conflicts', value: excludedConflictsValue, default: '' }),
      new Dictionary({ key: 'page', value: 0 }),
    ];

    if (selectedIds.length > 0 && params.get('sgame', 'yes') !== 'no') {
      updates.push(new Dictionary({ key: 'sgame', value: 'no', default: 'yes' }));
      setSettingChecked(getGameSetting(), false);
      sortOptionsList(false);
    }

    URLManager.updateParams(updates);
    applyCatalogState(resolveCatalogState());
    if (triggerReset) {
      resetCatalog();
    }
    return true;
  }

  function syncTagsUrlFromSelection(selection, triggerReset) {
    const selectedTags = Array.isArray(selection && selection.tags) ? selection.tags : [];
    const excludedTags = Array.isArray(selection && selection.excluded_tags) ? selection.excluded_tags : [];
    const tagsValue = selectedTags.join('_');
    const excludedTagsValue = excludedTags.join('_');
    const params = URLManager.getParams();
    const currentTagsValue = parseTagsParam(params.get('tags', '')).join('_');
    const currentExcludedTagsValue = parseTagsParam(params.get('excluded_tags', '')).join('_');
    if (tagsValue === currentTagsValue && excludedTagsValue === currentExcludedTagsValue) return false;

    URLManager.updateParams([
      new Dictionary({ key: 'tags', value: tagsValue, default: '' }),
      new Dictionary({ key: 'excluded_tags', value: excludedTagsValue, default: '' }),
      new Dictionary({ key: 'page', value: 0 }),
    ]);

    if (triggerReset) {
      resetCatalog();
    }
    return true;
  }

  function syncGenresUrlFromSelected(selectedIds, triggerReset) {
    const genresValue = selectedIds.join('_');
    const params = URLManager.getParams();
    if (genresValue === String(params.get('genres', '') || '')) return false;

    URLManager.updateParams([
      new Dictionary({ key: 'genres', value: genresValue, default: '' }),
      new Dictionary({ key: 'sgame', value: 'yes', default: 'yes' }),
      new Dictionary({ key: 'page', value: 0 }),
    ]);

    applyCatalogState(resolveCatalogState());
    if (triggerReset) {
      resetCatalog();
    }
    return true;
  }

  async function hydrateDependenciesFilter(ids) {
    const editor = getDependenciesEditor();
    if (!ids.length || !editor) return;

    suppressDependencySync = true;
    try {
      await editor.setDefaultSelected(ids);
    } finally {
      suppressDependencySync = false;
    }
  }

  async function hydrateConflictsFilter(ids) {
    const editor = getConflictsEditor();
    if (!ids.length || !editor) return;

    suppressConflictSync = true;
    try {
      await editor.setDefaultSelected(ids);
    } finally {
      suppressConflictSync = false;
    }
  }

  async function hydrateTagsFilter(ids) {
    const editors = getTagFilterEditors();
    if (!ids.length || !editors.length) return;

    suppressTagSync = true;
    try {
      await Promise.all(editors.map(function (editor) {
        return editor.setDefaultSelected(ids);
      }));
    } finally {
      suppressTagSync = false;
    }
  }

  async function hydrateGenresFilter(ids) {
    const editor = getGenresEditor();
    if (!ids.length || !editor) return;

    await editor.setDefaultSelected(ids);
  }

  function toggleIndependent(settingElement) {
    const setting = settingElement instanceof Element ? settingElement : getDependencySetting();
    const input = setting ? setting.querySelector('input') : null;
    const checked = !(input && input.checked);
    if (input) {
      input.checked = checked;
    }

    const updates = [];

    if (checked) {
      updates.push(new Dictionary({ key: 'depen', value: 'yes', default: 'no' }));
    } else {
      updates.push(new Dictionary({ key: 'depen', value: 'no', default: 'no' }));
    }

    updates.push(new Dictionary({ key: 'dependencies_mode', value: '', default: '' }));
    updates.push(new Dictionary({ key: 'page', value: 0 }));
    URLManager.updateParams(updates);
    setDependenciesEditorDisabled(checked);
    resetCatalog();
  }

  async function toggleGameMode(settingElement) {
    const setting = settingElement instanceof Element ? settingElement : getGameSetting();
    const input = setting ? setting.querySelector('input') : null;
    const params = URLManager.getParams();
    const catalogKind = getCatalogKind();
    const currentSort = String(params.get('sort', '-downloads') || '');
    const checked = !(input && input.checked);
    const sortMode = catalogKind === 'modpack'
      ? (checked ? 'game' : 'modpack')
      : checked;
    const hasDependencies =
      getSelectedDependencyIds().length > 0
      || getSelectedConflictIds().length > 0
      || parseDependenciesParam(params.get('dependencies', '')).length > 0
      || parseDependenciesParam(params.get('excluded_dependencies', '')).length > 0
      || parseDependenciesParam(params.get('excluded_conflicts', '')).length > 0;

    if (catalogKind !== 'modpack' && !checked && params.get('game', '') === '' && !hasDependencies) {
      const label = setting ? setting.querySelector('label') : null;
      if (label) {
        label.textContent = 'Выберете игру!';
      }
      return;
    }

    if (input) {
      input.checked = checked;
    }

    let sortState = { sort: currentSort };
    sortOptionsList(sortMode);
    sortState = syncCatalogSortForMode(currentSort, sortMode);

    const tagsValidation = await validateCatalogTagsForContext(
      getCatalogTagSelectionForValidation(),
      checked ? '' : params.get('game', ''),
    );
    const shouldClearTags = tagsValidation === false;
    if (shouldClearTags) {
      clearSelectedTags();
    }

    const updates = [
      new Dictionary({ key: 'sgame', value: checked ? 'yes' : 'no', default: 'yes' }),
      new Dictionary({ key: 'dependencies_mode', value: '', default: '' }),
      new Dictionary({ key: 'page', value: 0 }),
    ];

    if (sortState.sort !== currentSort) {
      updates.push(new Dictionary({ key: 'sort', value: sortState.sort, default: '-downloads' }));
    }

    if (shouldClearTags) {
      updates.push(new Dictionary({ key: 'tags', value: '', default: '' }));
      updates.push(new Dictionary({ key: 'excluded_tags', value: '', default: '' }));
    }

    if (checked && catalogKind !== 'modpack') {
      clearSelectedDependencies();
      clearSelectedConflicts();
      updates.push(new Dictionary({ key: 'dependencies', value: '', default: '' }));
      updates.push(new Dictionary({ key: 'excluded_dependencies', value: '', default: '' }));
      updates.push(new Dictionary({ key: 'excluded_conflicts', value: '', default: '' }));
    }

    URLManager.updateParams(updates);
    syncDependenceSearchGame(checked ? '' : params.get('game', ''));
    syncConflictsSearchGame(checked ? '' : params.get('game', ''));
    applyCatalogState(resolveCatalogState());

    const settingsCatalog = document.getElementById('settings-catalog');
    if (settingsCatalog) {
      settingsCatalog.classList.remove('full-screen');
    }

    resetCatalog();
  }

  async function selectGame(gameID) {
    const params = URLManager.getParams();
    const catalogKind = getCatalogKind();
    const currentSort = String(params.get('sort', '-downloads') || '');
    const sortMode = catalogKind === 'modpack' ? 'modpack' : 'mod';
    let sortState = { sort: currentSort };
    sortOptionsList(sortMode);
    sortState = syncCatalogSortForMode(currentSort, sortMode);
    const updates = [
      new Dictionary({ key: 'sgame', value: 'no', default: 'yes' }),
      new Dictionary({ key: 'game', value: gameID, default: '' }),
      new Dictionary({ key: 'tags', value: '', default: '' }),
      new Dictionary({ key: 'excluded_tags', value: '', default: '' }),
      new Dictionary({ key: 'page', value: 0 }),
    ];
    if (sortState.sort !== currentSort) {
      updates.splice(4, 0, new Dictionary({ key: 'sort', value: sortState.sort, default: '-downloads' }));
    }
    URLManager.updateParams([
      ...updates,
    ]);

    const gameSetting = getGameSetting();
    const previewLogo = document.getElementById('preview-logo-card-' + gameID);
    const previewTitle = document.getElementById('titlename' + gameID);
    if (gameSetting) {
      const settingImg = gameSetting.querySelector('img');
      const settingLabel = gameSetting.querySelector('label');
      if (settingImg && previewLogo) {
        settingImg.setAttribute('src', previewLogo.getAttribute('src') || '');
      }
      if (settingLabel && previewTitle) {
        settingLabel.textContent = previewTitle.textContent || '';
      }
    }

    syncTagsSearchGame(gameID);
    syncDependenceSearchGame(gameID);
    syncConflictsSearchGame(gameID);
    pendingTagSync = false;
    clearSelectedTags();
    setSettingChecked(getGameSetting(), false);

    applyCatalogState(resolveCatalogState());

    resetCatalogAfterRangeFeed(loadCatalogRangeFeed());
  }

  async function syncCatalogSelectedGamePreview(gameID) {
    const normalizedGameID = String(gameID || '').trim();
    if (!normalizedGameID) return;

    const gameListPath = apiPaths.game.list.path;
    const resourcesPath = apiPaths.resource.list.path;
    const gameIds = [normalizedGameID].filter(Boolean);
    const gameParams = new URLSearchParams();
    gameIds.forEach(function (id) {
      gameParams.append('ids', id);
    });
    gameParams.append('page_size', '1');

    const [gameResponse, logoResponse] = await Promise.all([
      fetch(`${apiUrl(gameListPath)}?${gameParams.toString()}`),
      fetch(`${apiUrl(resourcesPath)}?owner_type=games&owner_ids=${gameIds.join('&owner_ids=')}&types=logo&only_urls=true`),
    ]);

    if (!gameResponse.ok || !logoResponse.ok) {
      return;
    }

    const [data, logo] = await Promise.all([gameResponse.json(), logoResponse.json()]);
    const normalizedData = window.OWCore.normalizeCollectionResponse(data);
    const normalizedLogo = window.OWCore.normalizeCollectionResponse(logo);
    const setting = getGameSetting();
    if (!setting) return;

    const selector = setting.querySelector('.main-body-game-selector');
    const img = selector ? selector.querySelector('img.game-select-logo') : setting.querySelector('img');
    const label = selector
      ? selector.querySelector('.select-game-menu p')
      : setting.querySelector('label');
    if (selector) {
      selector.dataset.gameid = normalizedGameID;
      selector.setAttribute('gameid', normalizedGameID);
    }
    if (img && Array.isArray(normalizedLogo.items) && normalizedLogo.items[0]) {
      img.setAttribute('src', normalizedLogo.items[0].url || normalizedLogo.items[0]);
    }
    if (label && normalizedData.items && normalizedData.items[0]) {
      label.textContent = normalizedData.items[0].name;
    }
  }

  function searchByName(input) {
    const searchInput = input instanceof Element
      ? input
      : document.querySelector(input || '#search-in-catalog-menu');
    if (!searchInput) return;

    setCatalogSearchValues(searchInput.value || '');

    URLManager.updateParams([
      new Dictionary({ key: 'name', value: searchInput.value || '', default: '' }),
      new Dictionary({ key: 'page', value: 0 }),
    ]);

    resetCatalog();
  }

  function refreshCatalogList(input) {
    const menuInput = document.getElementById('search-in-catalog-menu');
    const headerInput = document.getElementById('search-in-catalog-header');
    const searchInput = input || menuInput || headerInput;

    if (searchInput) {
      searchByName(searchInput);
      return;
    }

    URLManager.updateParam('page', 0);
    resetCatalog();
  }

  function syncCatalogModeSwitch(mode) {
    const normalizedMode = resolveCatalogMode(mode);
    document.querySelectorAll('.catalog-mode-switch').forEach(function (switchNode) {
      switchNode.dataset.activeKind = normalizedMode;
      const checkbox = switchNode.querySelector('.catalog-mode-switch__checkbox');
      if (checkbox) {
        checkbox.checked = normalizedMode === 'modpack';
      }
    });
  }

  function setCatalogKind(mode) {
    const normalizedMode = resolveCatalogMode(mode);
    if (root) {
      if (normalizedMode === 'modpack') {
        root.dataset.catalogKind = 'modpack';
      } else {
        delete root.dataset.catalogKind;
      }
    }
    syncCatalogModeSwitch(normalizedMode);
    return normalizedMode;
  }

  async function navigateCatalogMode(targetKind) {
    const normalizedTargetKind = String(targetKind || '').trim().toLowerCase();
    if (normalizedTargetKind !== 'modpack' && normalizedTargetKind !== 'mod') {
      return;
    }

    const currentKind = getCatalogKind();
    if (currentKind === normalizedTargetKind) {
      return;
    }

    const params = URLManager.getParams();
    const currentSgame = params.get('sgame', 'yes') === 'yes';
    const currentSort = String(params.get('sort', '-downloads') || '');
    const queryUpdates = [];
    const sortMode = normalizedTargetKind === 'modpack'
      ? (currentSgame ? 'game' : 'modpack')
      : currentSgame;
    const sortState = syncCatalogSortForMode(currentSort, sortMode);

    setCatalogKind(normalizedTargetKind);
    sortOptionsList(sortMode);
    syncCatalogAdultMode(normalizeCatalogAdultMode(params.get('adult', '')));

    const targetState = {
      catalogKind: normalizedTargetKind,
      view: currentSgame ? 'game' : normalizedTargetKind,
    };
    buildCatalogCleanupUpdates(params, targetState, ['trigger']).forEach(function (cleanupUpdate) {
      queryUpdates.push(cleanupUpdate);
    });

    if (normalizedTargetKind === 'modpack') {
      queryUpdates.push(new Dictionary({ key: 'catalog_kind', value: 'modpack', default: '' }));
    } else {
      queryUpdates.push(new Dictionary({ key: 'catalog_kind', value: '', default: '' }));
    }

    if (sortState.sort !== currentSort) {
      queryUpdates.push(new Dictionary({ key: 'sort', value: sortState.sort, default: '-downloads' }));
    }

    queryUpdates.push(new Dictionary({ key: 'page', value: 0 }));
    URLManager.updateParams(queryUpdates);

    let rangeFeedPromise = null;
    if (normalizedTargetKind === 'modpack') {
      setCatalogRangeControlsDisabled(true);
    } else {
      rangeFeedPromise = loadCatalogRangeFeed();
    }

    applyCatalogState(resolveCatalogState());

    const gameId = params.get('game', '');
    if (gameId !== '') {
      await syncCatalogSelectedGamePreview(gameId);
    }

    if (rangeFeedPromise) {
      resetCatalogAfterRangeFeed(rangeFeedPromise);
    } else {
      resetCatalog();
    }
  }

  function applySortSelect(input) {
    const select = input instanceof Element ? input : document.getElementById('sort-select');
    if (!select) return;

    const invertButton = document.querySelector('button#sort-select-invert');
    const invertMode = invertButton && invertButton.classList.contains('toggled') ? '-' : '';
    URLManager.updateParams([
      new Dictionary({
        key: 'sort',
        value: invertMode + select.value,
        default: '-downloads',
      }),
      new Dictionary({ key: 'page', value: 0 }),
    ]);

    resetCatalog();
  }

  function applyInvertSort(button) {
    const toggleButton = button instanceof Element ? button : document.querySelector('button#sort-select-invert');
    const select = document.querySelector('select#sort-select');
    if (!toggleButton || !select) return;

    const invertMode = toggleButton.classList.contains('toggled') ? '-' : '';
    URLManager.updateParams([
      new Dictionary({
        key: 'sort',
        value: invertMode + select.value,
        default: '-downloads',
      }),
      new Dictionary({ key: 'page', value: 0 }),
    ]);

    resetCatalog();
  }

  function clearUserFilter() {
    URLManager.updateParams([
      new Dictionary({ key: 'user', value: '', default: '' }),
      new Dictionary({ key: 'author_id', value: '', default: '' }),
      new Dictionary({ key: 'show_not_public', value: '', default: '' }),
      new Dictionary({ key: 'page', value: 0 }),
    ]);
    const filterEl = document.getElementById('catalog-user-filter');
    if (filterEl) filterEl.remove();
    resetCatalog();
  }

  async function render(params, requestToken) {
    const res = await Catalog.addPage(params, requestToken);
    if (requestToken != null && typeof Catalog.getRequestToken === 'function' && Catalog.getRequestToken() !== requestToken) {
      return null;
    }
    try {
      if (res && Array.isArray(res.items) && res.items.length > 0) {
        const catalogKind = getCatalogKind();
        const ownerType = params.get('sgame', 'yes') === 'yes'
          ? 'games'
          : (catalogKind === 'modpack' ? 'modpacks' : 'mods');
        await Cards.setterImgs(params.get('page', 0), ownerType, requestToken, res.items);
        return res;
      }
      return null;
    } catch (error) {
      return null;
    }
  }

  async function resetCatalog() {
    if (pendingInfiniteScrollCheck) {
      cancelAnimationFrame(pendingInfiniteScrollCheck);
      pendingInfiniteScrollCheck = 0;
    }

    const requestToken = Catalog.beginRequest();
    blocking = false;
    outOfCards = false;
    warns = [false, false, false];

    setEndOfCardsVisible(false);
    Catalog.removeAll();
    const renderRes = await render(URLManager.getParams(), requestToken);
    if (requestToken !== Catalog.getRequestToken()) {
      return;
    }
    if (!renderRes) {
      setEndOfCardsVisible(false);
      outOfCards = true;
      Catalog.notFound();
      return;
    }

    outOfCards = !hasNextPage(renderRes);
    setEndOfCardsVisible(outOfCards);

    if (!outOfCards) {
      queueInfiniteScrollCheck();
    }
  }

  function warnAboutCardCount(countElems) {
    if (countElems >= 500 && warns[0] === false) {
      warns[0] = true;
      new Toast({
        title: 'Рекомендуем обновить страницу',
        text: 'На странице ' + countElems + ' карточек из-за чего рендер замедляется!',
        theme: 'warning',
      });
    } else if (countElems > 700 && warns[1] === false) {
      warns[1] = true;
      new Toast({
        title: 'Обновите страницу',
        text: 'На странице ' + countElems + ' карточек из-за чего рендер замедляется!!',
        theme: 'error',
      });
    } else if (countElems > 1000 && warns[2] === false) {
      warns[2] = true;
      new Toast({
        title: 'Обновите страницу!',
        text: 'На странице ' + countElems + ' карточек из-за чего рендер замедляется!!!',
        theme: 'critical',
      });
    }
  }

  async function loadNextPage() {
    if (blocking || outOfCards) return;
    blocking = true;
    const requestToken = Catalog.getRequestToken();

    try {
      const params = URLManager.getParams();
      params.set('page', Number(params.get('page', 0)) + 1);

      const renderRes = await render(params, requestToken);
      if (requestToken !== Catalog.getRequestToken()) {
        return;
      }
      if (renderRes) {
        URLManager.updateParam('page', Number(params.get('page', 0)));
        warnAboutCardCount(document.querySelectorAll('.card').length);
        outOfCards = !hasNextPage(renderRes);
        setEndOfCardsVisible(outOfCards);
      } else {
        outOfCards = true;
        setEndOfCardsVisible(true);
      }
    } finally {
      blocking = false;
      if (requestToken === Catalog.getRequestToken() && !outOfCards) {
        queueInfiniteScrollCheck();
      }
    }
  }

  function shouldLoadNextPageImmediately() {
    const sentinel = ensureInfiniteScrollSentinel();
    if (!sentinel) return false;

    const rect = sentinel.getBoundingClientRect();
    return rect.top <= window.innerHeight + INFINITE_SCROLL_ROOT_MARGIN_PX;
  }

  function queueInfiniteScrollCheck() {
    if (pendingInfiniteScrollCheck) return;

    pendingInfiniteScrollCheck = requestAnimationFrame(function () {
      pendingInfiniteScrollCheck = 0;

      if (shouldLoadNextPageImmediately()) {
        loadNextPage();
      }
    });
  }

  function ensureInfiniteScrollSentinel() {
    if (infiniteScrollSentinel && infiniteScrollSentinel.isConnected) {
      return infiniteScrollSentinel;
    }

    const cardsContainer = document.getElementById('cards-container');
    if (!cardsContainer) return null;

    infiniteScrollSentinel = document.createElement('div');
    infiniteScrollSentinel.id = 'catalog-scroll-sentinel';
    infiniteScrollSentinel.setAttribute('aria-hidden', 'true');
    infiniteScrollSentinel.style.height = '1px';
    infiniteScrollSentinel.style.opacity = '0';
    infiniteScrollSentinel.style.pointerEvents = 'none';
    cardsContainer.appendChild(infiniteScrollSentinel);
    return infiniteScrollSentinel;
  }

  function bindInfiniteScroll() {
    const sentinel = ensureInfiniteScrollSentinel();
    if (!sentinel || !window.IntersectionObserver) return;

    if (infiniteScrollObserver) {
      infiniteScrollObserver.disconnect();
    }

    infiniteScrollObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          loadNextPage();
        }
      });
    }, {
      root: null,
      rootMargin: '0px 0px ' + INFINITE_SCROLL_ROOT_MARGIN_PX + 'px 0px',
      threshold: 0,
    });

    infiniteScrollObserver.observe(sentinel);
  }

  function handleTagsSelectionChange(event) {
    const editor = event && event.detail && event.detail.editor ? event.detail.editor : getTagsEditor();
    if (!editor) return;
    if (suppressTagSync) return;

    if (editor.isOpen()) {
      pendingTagSync = true;
      return;
    }

    pendingTagSync = false;
    syncTagsUrlFromSelection(getSelectedTagSelection(), true);
  }

  function handleTagsOpenChange(event) {
    if (suppressTagSync) return;
    if (!event.detail || event.detail.open !== false || !pendingTagSync) return;
    pendingTagSync = false;
    syncTagsUrlFromSelection(getSelectedTagSelection(), true);
  }

  function handleGenresSelectionChange() {
    const editor = getGenresEditor();
    if (!editor) return;
    if (suppressGenreSync) return;

    if (editor.isOpen()) {
      pendingGenreSync = true;
      return;
    }

    pendingGenreSync = false;
    syncGenresUrlFromSelected(getSelectedGenreIds(), true);
  }

  function handleGenresOpenChange(event) {
    if (suppressGenreSync) return;
    if (!event.detail || event.detail.open !== false || !pendingGenreSync) return;
    pendingGenreSync = false;
    syncGenresUrlFromSelected(getSelectedGenreIds(), true);
  }

  function handleDependenciesSelectionChange() {
    if (suppressDependencySync) return;
    if (URLManager.getParams().get('depen', 'no') === 'yes') return;
    syncDependenciesUrlFromSelection(true);
  }

  function handleConflictsSelectionChange() {
    if (suppressConflictSync) return;
    syncExcludedConflictsUrlFromSelection(true);
  }

  function bindPickerEvents() {
    getTagFilterRoots().forEach(function (tagsRoot) {
      if (tagsRoot.dataset.catalogBound === '1') return;

      tagsRoot.dataset.catalogBound = '1';
      tagsRoot.addEventListener('ow:picker-selection-change', handleTagsSelectionChange);
      tagsRoot.addEventListener('ow:picker-open-change', handleTagsOpenChange);
    });

    const genresRoot = document.getElementById('catalog-genres-editor');
    if (genresRoot && genresRoot.dataset.catalogBound !== '1') {
      genresRoot.dataset.catalogBound = '1';
      genresRoot.addEventListener('ow:picker-selection-change', handleGenresSelectionChange);
      genresRoot.addEventListener('ow:picker-open-change', handleGenresOpenChange);
    }

    const dependenciesRoot = document.getElementById('catalog-dependencies-editor');
    if (dependenciesRoot && dependenciesRoot.dataset.catalogBound !== '1') {
      dependenciesRoot.dataset.catalogBound = '1';
      dependenciesRoot.addEventListener('ow:picker-selection-change', handleDependenciesSelectionChange);
    }

    const conflictsRoot = getConflictsEditorRoot();
    if (conflictsRoot && conflictsRoot.dataset.catalogBound !== '1') {
      conflictsRoot.dataset.catalogBound = '1';
      conflictsRoot.addEventListener('ow:picker-selection-change', handleConflictsSelectionChange);
    }
  }

  async function initModpackCatalogPage() {
    let params = URLManager.getParams();
    const filterEl = document.getElementById('catalog-user-filter');
    if (filterEl) {
      const ownerId = filterEl.getAttribute('data-author-id') || filterEl.getAttribute('data-user-id') || '';
      const currentAuthorId = params.get('author_id', '');
      const currentUserId = params.get('user', '');
      const currentSGame = params.get('sgame', 'yes');
      const currentShowNotPublic = params.get('show_not_public', 'false');
      if (currentAuthorId !== String(ownerId) || currentUserId !== '' || currentSGame !== 'no' || currentShowNotPublic !== 'true') {
        URLManager.updateParams([
          new Dictionary({ key: 'author_id', value: String(ownerId), default: '' }),
          new Dictionary({ key: 'user', value: '', default: '' }),
          new Dictionary({ key: 'sgame', value: 'no', default: 'yes' }),
          new Dictionary({ key: 'show_not_public', value: 'true', default: 'false' }),
          new Dictionary({ key: 'page', value: 0 }),
        ]);
        params = URLManager.getParams();
      }
    }

    params = cleanupCatalogParamsForState(params, resolveCatalogState(params));

    const currentSort = String(params.get('sort', '-downloads') || '');
    const adultMode = normalizeCatalogAdultMode(params.get('adult', ''));
    syncCatalogAdultMode(adultMode);
    setCatalogSearchValues(params.get('name', ''));
    const sgame = params.get('sgame', 'yes') === 'yes';
    const sortMode = sgame ? 'game' : 'modpack';
    sortOptionsList(sortMode);
    const sortState = syncCatalogSortForMode(currentSort, sortMode);
    if (sortState.sort !== currentSort) {
      URLManager.updateParams([
        new Dictionary({ key: 'sort', value: sortState.sort, default: '-downloads' }),
        new Dictionary({ key: 'page', value: 0 }),
      ]);
      params = URLManager.getParams();
    }
    setSettingChecked(getGameSetting(), sgame);
    syncTagsSearchGame(params.get('game', ''));
    applyCatalogState(resolveCatalogState(params));
    await syncCatalogSelectedGamePreview(params.get('game', ''));
    bindPickerEvents();
    bindInfiniteScroll();
    resetCatalog();
  }

  async function initCatalogPage() {
    syncCatalogModeSwitch(getCatalogKind() || 'mod');
    if (getCatalogKind() === 'modpack') {
      await initModpackCatalogPage();
      return;
    }

    let params = URLManager.getParams();
    const filterEl = document.getElementById('catalog-user-filter');
    if (filterEl) {
      const userId = filterEl.getAttribute('data-user-id') || filterEl.getAttribute('data-author-id') || '';
      const currentUser = params.get('user', '');
      const currentAuthorId = params.get('author_id', '');
      const currentSGame = params.get('sgame', 'yes');
      const currentShowNotPublic = params.get('show_not_public', 'false');
      if (currentUser !== String(userId) || currentAuthorId !== '' || currentSGame !== 'no' || currentShowNotPublic !== 'true') {
        URLManager.updateParams([
          new Dictionary({ key: 'user', value: String(userId), default: '' }),
          new Dictionary({ key: 'author_id', value: '', default: '' }),
          new Dictionary({ key: 'sgame', value: 'no', default: 'yes' }),
          new Dictionary({ key: 'show_not_public', value: 'true', default: 'false' }),
          new Dictionary({ key: 'page', value: 0 }),
        ]);
        params = URLManager.getParams();
      }
    }

    const dependencyIds = parseDependenciesParam(params.get('dependencies', ''));
    const excludedDependencyIds = parseDependenciesParam(params.get('excluded_dependencies', ''));
    const excludedConflictIds = parseDependenciesParam(params.get('excluded_conflicts', ''));
    const tagIds = parseTagsParam(params.get('tags', ''));
    const excludedTagIds = parseTagsParam(params.get('excluded_tags', ''));
    const genreIds = parseGenresParam(params.get('genres', ''));
    const updates = [];
    const normalizedDependenciesValue = dependencyIds.join('_');
    const normalizedExcludedDependenciesValue = excludedDependencyIds.join('_');
    const normalizedExcludedConflictsValue = excludedConflictIds.join('_');
    const normalizedTagsValue = tagIds.join('_');
    const normalizedExcludedTagsValue = excludedTagIds.join('_');
    const normalizedGenresValue = genreIds.join('_');
    const rawGameType = String(params.get('game_type', '') || '');
    const rawLegacyGameTypes = String(params.get('types', '') || '');
    const gameType = normalizeCatalogGameType(rawGameType !== '' ? rawGameType : rawLegacyGameTypes);
    const rawAdultMode = String(params.get('adult', '') || '');
    const adultMode = normalizeCatalogAdultMode(rawAdultMode);
    const independentMode = params.get('depen', 'no') === 'yes';
    const dependencyHydrationIds = Array.from(new Set([...dependencyIds, ...excludedDependencyIds]));
    const conflictHydrationIds = excludedConflictIds;
    let tagHydrationIds = Array.from(new Set([...tagIds, ...excludedTagIds]));

    dependencyIds.forEach(function (id) {
      dependencyItemModes.set(String(id), CATALOG_DEPENDENCY_FILTER_MODES.dependencies);
    });
    excludedDependencyIds.forEach(function (id) {
      dependencyItemModes.set(String(id), CATALOG_DEPENDENCY_FILTER_MODES.excluded_dependencies);
    });
    tagIds.forEach(function (id) {
      tagItemModes.set(String(id), CATALOG_TAG_FILTER_MODES.tags);
    });
    excludedTagIds.forEach(function (id) {
      tagItemModes.set(String(id), CATALOG_TAG_FILTER_MODES.excluded_tags);
    });

    if (String(params.get('dependencies_mode', '') || '') !== '') {
      updates.push(new Dictionary({
        key: 'dependencies_mode',
        value: '',
        default: '',
      }));
    }

    if (!independentMode) {
      if (normalizedDependenciesValue !== String(params.get('dependencies', '') || '')) {
        updates.push(new Dictionary({
          key: 'dependencies',
          value: normalizedDependenciesValue,
          default: '',
        }));
      }
      if (normalizedExcludedDependenciesValue !== String(params.get('excluded_dependencies', '') || '')) {
        updates.push(new Dictionary({
          key: 'excluded_dependencies',
          value: normalizedExcludedDependenciesValue,
          default: '',
        }));
      }
      if ((dependencyIds.length > 0 || excludedDependencyIds.length > 0) && params.get('sgame', 'yes') !== 'no') {
        updates.push(new Dictionary({ key: 'sgame', value: 'no', default: 'yes' }));
      }
    }
    if (normalizedExcludedConflictsValue !== String(params.get('excluded_conflicts', '') || '')) {
      updates.push(new Dictionary({
        key: 'excluded_conflicts',
        value: normalizedExcludedConflictsValue,
        default: '',
      }));
    }
    if (excludedConflictIds.length > 0 && params.get('sgame', 'yes') !== 'no') {
      updates.push(new Dictionary({ key: 'sgame', value: 'no', default: 'yes' }));
    }
    if (normalizedGenresValue !== String(params.get('genres', '') || '')) {
      updates.push(new Dictionary({ key: 'genres', value: normalizedGenresValue, default: '' }));
    }
    if (rawGameType === 'all' || (rawGameType !== '' && rawGameType !== String(gameType))) {
      updates.push(new Dictionary({ key: 'game_type', value: String(gameType), default: 'all' }));
    }
    if (rawGameType === '' && rawLegacyGameTypes !== '') {
      updates.push(new Dictionary({ key: 'game_type', value: String(gameType), default: 'all' }));
    }
    if (rawLegacyGameTypes !== '') {
      updates.push(new Dictionary({ key: 'types', value: '', default: '' }));
    }
    if (rawAdultMode === '-1' || (rawAdultMode !== '' && rawAdultMode !== String(adultMode))) {
      updates.push(new Dictionary({ key: 'adult', value: String(adultMode), default: '0' }));
    }
    if (normalizedTagsValue !== String(params.get('tags', '') || '')) {
      updates.push(new Dictionary({ key: 'tags', value: normalizedTagsValue, default: '' }));
    }
    if (normalizedExcludedTagsValue !== String(params.get('excluded_tags', '') || '')) {
      updates.push(new Dictionary({ key: 'excluded_tags', value: normalizedExcludedTagsValue, default: '' }));
    }
    if (genreIds.length > 0 && params.get('sgame', 'yes') !== 'yes') {
      updates.push(new Dictionary({ key: 'sgame', value: 'yes', default: 'yes' }));
    }
    if (updates.length > 0) {
      updates.push(new Dictionary({ key: 'page', value: 0 }));
      URLManager.updateParams(updates);
      params = URLManager.getParams();
    }

    const sgame = params.get('sgame', 'yes') === 'yes';
    const sortMode = String(params.get('sort', '-downloads') || '');
    const sortState = syncCatalogSortForMode(sortMode, sgame);
    if (sortState.sort !== sortMode) {
      URLManager.updateParams([
        new Dictionary({ key: 'sort', value: sortState.sort, default: '-downloads' }),
        new Dictionary({ key: 'page', value: 0 }),
      ]);
      params = URLManager.getParams();
    }
    const tagsValidation = await validateCatalogTagsForContext(
      getCatalogTagSelectionForValidation(),
      sgame ? '' : params.get('game', ''),
    );
    if (tagsValidation === false) {
      clearSelectedTags();
      tagHydrationIds = [];
      URLManager.updateParams([
        new Dictionary({ key: 'tags', value: '', default: '' }),
        new Dictionary({ key: 'excluded_tags', value: '', default: '' }),
        new Dictionary({ key: 'page', value: 0 }),
      ]);
      params = URLManager.getParams();
    }

    setSettingChecked(getDependencySetting(), params.get('depen', 'no') === 'yes');
    setSettingChecked(getGameSetting(), sgame);
    setCatalogSearchValues(params.get('name', ''));
    syncCatalogAdultMode(adultMode);
    syncTagsSearchGame(params.get('game', ''));
    syncDependenceSearchGame(params.get('game', ''));
    syncConflictsSearchGame(params.get('game', ''));

    await hydrateDependenciesFilter(dependencyHydrationIds);
    await hydrateConflictsFilter(conflictHydrationIds);
    await hydrateTagsFilter(tagHydrationIds);
    await hydrateGenresFilter(genreIds);
    setDependenciesEditorDisabled(params.get('depen', 'no') === 'yes');
    setCatalogRangeControlsDisabled(true);

    URLManager.updateParam('page', Number(params.get('page', 0)));

    sortOptionsList(sgame);
    syncCatalogModTypeSelect();
    syncCatalogGameTypeSelect();

    applyCatalogState(resolveCatalogState(params));

    const rangeFeedPromise = loadCatalogRangeFeed();
    bindPickerEvents();
    bindInfiniteScroll();
    resetCatalogAfterRangeFeed(rangeFeedPromise);

    await syncCatalogSelectedGamePreview(params.get('game', ''));
  }

  document.addEventListener('ow:catalog-game-select', function (event) {
    const gameId = event.detail && event.detail.gameId ? String(event.detail.gameId) : '';
    if (gameId) {
      void selectGame(gameId);
    }
  });

  document.addEventListener('click', function (event) {
    const target = event.target instanceof Element ? event.target.closest('[data-action]') : null;
    if (!target) return;

    const action = target.dataset.action;

    if (action === 'catalog-toggle-fullscreen') {
      const settings = document.getElementById('settings-catalog');
      if (settings) {
        settings.classList.toggle('full-screen');
        renderCatalogSeparators();
      }
      return;
    }

    if (action === 'catalog-clear-user') {
      clearUserFilter();
      return;
    }

    if (action === 'catalog-refresh') {
      const input = document.querySelector(target.dataset.target || '');
      refreshCatalogList(input);
      return;
    }

    if (action === 'catalog-sort-invert') {
      target.classList.toggle('toggled');
      applyInvertSort(target);
      return;
    }

    if (action === 'catalog-toggle-game-mode') {
      void toggleGameMode(target);
      return;
    }

    if (action === 'catalog-toggle-independent') {
      toggleIndependent(target);
    }
  });

  document.addEventListener('input', function (event) {
    const target = event.target;
    if (!(target instanceof Element)) return;

    if (target.matches('[data-action="catalog-range"]')) {
      syncCatalogRangeGroupFromInputs(target.dataset.rangeKey || '', false, target.dataset.rangeRole || '');
    }
  });

  document.addEventListener('pointerdown', handleCatalogRangePointerDown);
  document.addEventListener('pointermove', handleCatalogRangePointerMove);
  document.addEventListener('pointerup', handleCatalogRangePointerUp);
  document.addEventListener('pointercancel', handleCatalogRangePointerCancel);

  document.addEventListener('change', function (event) {
    const target = event.target;
    if (!(target instanceof Element)) return;

    if (target.matches('[data-action="catalog-range"]')) {
      syncCatalogRangeGroupFromInputs(target.dataset.rangeKey || '', true, target.dataset.rangeRole || '');
      return;
    }

    if (target.matches('[data-action="catalog-search"]')) {
      searchByName(target);
      return;
    }

    if (target.matches('[data-action="catalog-adult-select"]')) {
      void handleCatalogAdultModeChange(target);
      return;
    }

    if (target.matches('[data-action="catalog-toggle-mode"]')) {
      void navigateCatalogMode(target.checked ? 'modpack' : 'mod');
      return;
    }

    if (target.matches('[data-action="catalog-game-type-select"]')) {
      applyCatalogGameTypeSelect(target);
      return;
    }

    if (target.matches('[data-action="catalog-mod-type-select"]')) {
      applyCatalogModTypeSelect(target);
      return;
    }

    if (target.matches('[data-action="catalog-sort-select"]')) {
      applySortSelect(target);
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCatalogPage);
  } else {
    initCatalogPage();
  }
})();

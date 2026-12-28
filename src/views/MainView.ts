import { state, type AppMode, type SplitImageResult } from '../state';
import {
  loadSettings, saveStitchMode, saveWidthScale, saveOverlayMode,
  saveOverlayArea, saveImageSpacing, saveSpacingColor,
  saveCutConfig, saveOutputFormat, saveOutputQuality,
  getTheme, saveTheme, applyThemeDOM, type Theme
} from '../storage';
import { loadImages } from '../components/FileDrop';
import { renderImageStrip } from '../components/ImageStrip';
import { renderColorPicker } from '../components/ColorPicker';
import { renderSegmentedControl } from '../components/SegmentedBtn';
import { estimateStitchDimensions, isHighMemoryRisk, stitchImages } from '../engine/stitch';
import { splitGrid } from '../engine/split';
import { closeImageBitmaps } from '../engine/bitmap';
import {
  SPLIT_MAX_DIMENSION,
  SPLIT_MIN_DIMENSION,
  getSplitTotalSlices,
  isSeamlessHorizontalSplit,
  isSplitConfigValid,
  isSplitLargeBatch,
} from '../split-config';
import { t, getLocale, setLocale, type Locale } from '../i18n';
import { getEncodingOptions } from '../output';
import {
  MosaicWorkspace,
  createMosaicSession,
  type MosaicSession,
} from './MosaicWorkspace';

const CIRCLE_COLORS = ['#FF6496', '#FABE00', '#E60046', '#006EBE'];

let _topBarDocClickHandler: (() => void) | null = null;
let _activeMosaicWorkspace: MosaicWorkspace | null = null;
const _mosaicSession: MosaicSession = createMosaicSession();

function destroyActiveMosaicWorkspace(): void {
  if (_activeMosaicWorkspace) {
    _activeMosaicWorkspace.destroy();
    _activeMosaicWorkspace = null;
  }
}

function renderTopBar(): HTMLElement {
  const bar = document.createElement('div');
  bar.className = 'top-bar';

  const logo = document.createElement('div');
  logo.className = 'logo';
  const circles = document.createElement('div');
  circles.className = 'circles';
  CIRCLE_COLORS.forEach(c => {
    const el = document.createElement('div');
    el.className = 'circle';
    el.style.borderColor = c;
    circles.appendChild(el);
  });
  const title = document.createElement('span');
  title.textContent = 'Chimera Web';
  logo.appendChild(circles);
  logo.appendChild(title);

  const actions = document.createElement('div');
  actions.className = 'actions';

  // Language selector with popover
  const langContainer = document.createElement('div');
  langContainer.className = 'lang-container';

  const langBtn = document.createElement('button');
  langBtn.className = 'icon-btn';
  langBtn.innerHTML = '<span class="material-symbols-outlined" style="font-size:20px">translate</span>';
  langBtn.title = t('change_lang');

  const langPopover = document.createElement('div');
  langPopover.className = 'lang-popover hidden';
  const curLocale = getLocale();
  const langOptions: { code: Locale; name: string }[] = [
    { code: 'zh', name: '中文' },
    { code: 'en', name: 'English' },
    { code: 'ja', name: '日本語' },
    { code: 'ko', name: '한국어' }
  ];

  langOptions.forEach(opt => {
    const optBtn = document.createElement('button');
    optBtn.className = 'lang-option' + (opt.code === curLocale ? ' active' : '');
    optBtn.textContent = opt.name;
    optBtn.addEventListener('click', () => {
      setLocale(opt.code);
    });
    langPopover.appendChild(optBtn);
  });

  langBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    langPopover.classList.toggle('hidden');
    popover.classList.add('hidden');
  });

  langContainer.appendChild(langBtn);
  langContainer.appendChild(langPopover);
  actions.appendChild(langContainer);

  // Theme toggle with popover
  const themeContainer = document.createElement('div');
  themeContainer.className = 'theme-container';

  const themeBtn = document.createElement('button');
  themeBtn.className = 'icon-btn';
  updateThemeIcon(themeBtn);
  themeBtn.title = t('toggle_theme');

  const popover = document.createElement('div');
  popover.className = 'theme-popover hidden';
  popover.innerHTML = `
    <button class="theme-option" data-theme="light">
      ${SUN_SVG}
    </button>
    <button class="theme-option" data-theme="auto">
      <span class="material-symbols-outlined" style="font-size:18px">brightness_auto</span>
    </button>
    <button class="theme-option" data-theme="dark">
      ${MOON_SVG}
    </button>
  `;

  function highlightActive(): void {
    const theme = getTheme();
    popover.querySelectorAll('.theme-option').forEach(el => {
      const btn = el as HTMLElement;
      btn.classList.toggle('active', btn.dataset.theme === theme);
    });
  }

  themeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    popover.classList.toggle('hidden');
    langPopover.classList.add('hidden');
    highlightActive();
  });

  popover.querySelectorAll('.theme-option').forEach(el => {
    el.addEventListener('click', () => {
      const theme = (el as HTMLElement).dataset.theme as Theme;
      saveTheme(theme);
      updateThemeIcon(themeBtn);
      popover.classList.add('hidden');
    });
  });

  if (_topBarDocClickHandler) {
    document.removeEventListener('click', _topBarDocClickHandler);
  }
  _topBarDocClickHandler = () => {
    langPopover.classList.add('hidden');
    popover.classList.add('hidden');
  };
  document.addEventListener('click', _topBarDocClickHandler);

  themeContainer.appendChild(themeBtn);
  themeContainer.appendChild(popover);
  actions.appendChild(themeContainer);

  // GitHub link
  const ghBtn = document.createElement('a');
  ghBtn.className = 'icon-btn';
  ghBtn.href = 'https://github.com/ReRokutosei/ChimeraWeb';
  ghBtn.target = '_blank';
  ghBtn.rel = 'noopener noreferrer';
  ghBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/></svg>';
  ghBtn.title = t('github');
  actions.appendChild(ghBtn);

  bar.appendChild(logo);
  bar.appendChild(actions);
  return bar;
}

const SUN_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>';
const MOON_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/></svg>';

function updateThemeIcon(btn: HTMLElement): void {
  const theme = getTheme();
  if (theme === 'auto') {
    btn.innerHTML = '<span class="material-symbols-outlined" style="font-size:20px">brightness_auto</span>';
  } else {
    btn.innerHTML = theme === 'dark' ? MOON_SVG : SUN_SVG;
  }
}

function renderDropZoneCard(onFiles: (files: File[]) => void): HTMLElement {
  const zone = document.createElement('div');
  zone.className = 'drop-zone';
  zone.innerHTML = `
    <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
      <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
      <polyline points="17 8 12 3 7 8"/>
      <line x1="12" y1="3" x2="12" y2="15"/>
    </svg>
    <div class="hint">${t('drop_hint')}<br><small>${t('drop_hint_small')}</small></div>
    <div class="hint-mobile">${t('tap_to_add')}</div>
  `;
  setupDropHandlers(zone, onFiles);
  zone.addEventListener('click', () => openFilePicker(onFiles));
  return zone;
}

function openFilePicker(onFiles: (files: File[]) => void): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = true;
  input.accept = 'image/jpeg,image/png,image/webp';
  input.addEventListener('change', () => { if (input.files) onFiles(Array.from(input.files)); });
  input.click();
}

function setupDropHandlers(el: HTMLElement, onFiles: (files: File[]) => void): void {
  el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('dragover'); });
  el.addEventListener('dragleave', () => el.classList.remove('dragover'));
  el.addEventListener('drop', e => {
    e.preventDefault();
    el.classList.remove('dragover');
    if (e.dataTransfer?.files.length) onFiles(Array.from(e.dataTransfer.files));
  });
}

function renderModeSection(): HTMLElement {
  const section = document.createElement('div');
  section.className = 'mode-section';

  const row = document.createElement('div');
  row.className = 'param-row';

  const modeCtrl = renderSegmentedControl(
    [
      { label: t('stitch'), value: 'stitch' },
      { label: t('cut'), value: 'cut' },
      { label: t('mosaic'), value: 'mosaic' },
    ],
    state.mode,
    val => { state.mode = val as AppMode; state.notify('mode'); }
  );
  row.appendChild(modeCtrl);

  section.appendChild(row);
  return section;
}

function renderStitchParams(): HTMLElement {
  const card = document.createElement('div');
  card.className = 'params-card';

  const dirRow = document.createElement('div');
  dirRow.className = 'param-row';
  dirRow.appendChild(createLabel(t('direction')));
  const dirCtrl = renderSegmentedControl(
    [{ label: t('vertical'), value: 'VERTICAL' }, { label: t('horizontal'), value: 'HORIZONTAL' }],
    state.stitchMode === 'DIRECT_HORIZONTAL' ? 'HORIZONTAL' : 'VERTICAL',
    val => saveStitchMode(val === 'HORIZONTAL' ? 'DIRECT_HORIZONTAL' : 'DIRECT_VERTICAL')
  );
  dirRow.appendChild(dirCtrl);
  card.appendChild(dirRow);

  const wRow = document.createElement('div');
  wRow.className = 'param-row';
  const wLabel = createLabel(t('width_scale'));
  wRow.appendChild(wLabel);

  const wContainer = document.createElement('div');
  wContainer.className = 'segmented-control';

  const wOpts = [
    { value: 'MIN_WIDTH' as const, labelW: t('min_width'), labelH: t('min_height') },
    { value: 'NONE' as const, labelW: t('no_scale'), labelH: t('no_scale') },
    { value: 'MAX_WIDTH' as const, labelW: t('max_width'), labelH: t('max_height') },
  ];

  const wButtons: HTMLElement[] = [];
  for (const opt of wOpts) {
    const isHoriz = state.stitchMode === 'DIRECT_HORIZONTAL';
    const btn = document.createElement('button');
    btn.className = 'segmented-btn' + (opt.value === state.widthScale ? ' active' : '');
    btn.textContent = isHoriz ? opt.labelH : opt.labelW;
    btn.dataset.val = opt.value;
    btn.addEventListener('click', () => {
      if (btn.classList.contains('disabled')) return;
      wContainer.querySelectorAll('.segmented-btn').forEach(el => el.classList.remove('active'));
      btn.classList.add('active');
      saveWidthScale(opt.value);
    });
    wContainer.appendChild(btn);
    wButtons.push(btn);
  }

  function updateScaleLabels(): void {
    const isHoriz = state.stitchMode === 'DIRECT_HORIZONTAL';
    wOpts.forEach((opt, i) => {
      wButtons[i].textContent = isHoriz ? opt.labelH : opt.labelW;
    });
  }

  function updateScaleDisabled(): void {
    const isOverlay = state.overlayMode === 'ENABLED';
    // NONE button is at index 1
    wButtons[1].classList.toggle('disabled', isOverlay);
    if (isOverlay && state.widthScale === 'NONE') {
      saveWidthScale('MIN_WIDTH');
      wButtons[0].classList.add('active');
      wButtons[1].classList.remove('active');
    }
  }

  state.on('stitchMode', updateScaleLabels);
  state.on('overlayMode', updateScaleDisabled);
  updateScaleLabels();
  updateScaleDisabled();

  wRow.appendChild(wContainer);
  card.appendChild(wRow);

  const ovRow = document.createElement('div');
  ovRow.className = 'param-row';
  ovRow.appendChild(createLabel(t('overlay')));
  const ovCtrl = renderSegmentedControl(
    [{ label: t('overlay_disabled'), value: 'DISABLED' }, { label: t('overlay_enabled'), value: 'ENABLED' }],
    state.overlayMode,
    val => saveOverlayMode(val as typeof state.overlayMode)
  );
  ovRow.appendChild(ovCtrl);
  card.appendChild(ovRow);

  const oaRow = document.createElement('div');
  oaRow.className = 'param-row';
  oaRow.id = 'overlay-area-row';
  oaRow.style.display = state.overlayMode === 'ENABLED' ? '' : 'none';
  oaRow.appendChild(createLabel(t('overlay_ratio')));
  const oaInput = createNumberInput('overlay-area-input', state.overlayArea, 0, 100);
  oaInput.addEventListener('change', () => saveOverlayArea(Number(oaInput.value)));
  oaRow.appendChild(oaInput);
  card.appendChild(oaRow);
  state.on('overlayMode', () => {
    oaRow.style.display = state.overlayMode === 'ENABLED' ? '' : 'none';
  });

  const spRow = document.createElement('div');
  spRow.className = 'param-row';
  spRow.id = 'spacing-row';
  spRow.style.display = state.overlayMode === 'ENABLED' ? 'none' : '';
  spRow.appendChild(createLabel(t('spacing')));
  const spInput = createNumberInput('spacing-input', state.imageSpacing, 0, 200);
  spInput.addEventListener('change', () => saveImageSpacing(Number(spInput.value)));
  spRow.appendChild(spInput);
  spRow.appendChild(createLabel(t('fill_color')));
  const cp = renderColorPicker(state.spacingColor, color => saveSpacingColor(color));
  spRow.appendChild(cp);
  card.appendChild(spRow);

  state.on('overlayMode', () => {
    spRow.style.display = state.overlayMode === 'ENABLED' ? 'none' : '';
  });

  return card;
}

function createMiniSplitPreviewSvg(rows: number, cols: number): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const width = cols > rows ? 48 : rows > cols ? 32 : 40;
  const height = cols > rows ? 32 : rows > cols ? 48 : 40;
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('split-mini-preview');

  const rect = document.createElementNS(ns, 'rect');
  rect.setAttribute('x', '1');
  rect.setAttribute('y', '1');
  rect.setAttribute('width', String(width - 2));
  rect.setAttribute('height', String(height - 2));
  rect.setAttribute('rx', '4');
  rect.classList.add('split-mini-rect');
  svg.appendChild(rect);

  const innerW = width - 2;
  const innerH = height - 2;
  for (let c = 1; c < cols; c++) {
    const line = document.createElementNS(ns, 'line');
    const x = 1 + (innerW * c) / cols;
    line.setAttribute('x1', x.toFixed(2));
    line.setAttribute('y1', '1');
    line.setAttribute('x2', x.toFixed(2));
    line.setAttribute('y2', String(height - 1));
    line.classList.add('split-mini-line');
    svg.appendChild(line);
  }
  for (let r = 1; r < rows; r++) {
    const line = document.createElementNS(ns, 'line');
    const y = 1 + (innerH * r) / rows;
    line.setAttribute('x1', '1');
    line.setAttribute('y1', y.toFixed(2));
    line.setAttribute('x2', String(width - 1));
    line.setAttribute('y2', y.toFixed(2));
    line.classList.add('split-mini-line');
    svg.appendChild(line);
  }
  return svg;
}

function renderCutParams(): HTMLElement {
  const card = document.createElement('div');
  card.className = 'params-card';
  card.id = 'cut-params';

  // Summary row with mini grid preview
  const summaryRow = document.createElement('div');
  summaryRow.className = 'split-summary-row';
  const previewSlot = document.createElement('div');
  previewSlot.className = 'split-mini-slot';
  const summaryTextWrap = document.createElement('div');
  summaryTextWrap.className = 'split-summary-text-wrap';
  const summaryText = document.createElement('div');
  summaryText.className = 'split-summary-text';
  const batchHint = document.createElement('div');
  batchHint.className = 'split-batch-hint hidden';
  batchHint.textContent = t('split_large_batch_hint');
  summaryTextWrap.appendChild(summaryText);
  summaryTextWrap.appendChild(batchHint);
  summaryRow.appendChild(previewSlot);
  summaryRow.appendChild(summaryTextWrap);
  card.appendChild(summaryRow);

  // Quick preset chips
  const presetRow = document.createElement('div');
  presetRow.className = 'split-preset-row';
  const quickPresets = [
    { label: '2×2', rows: 2, cols: 2 },
    { label: '3×3', rows: 3, cols: 3 },
    { label: '1×3', rows: 1, cols: 3 },
    { label: '1×4', rows: 1, cols: 4 },
  ];
  const presetButtons = quickPresets.map(preset => {
    const btn = document.createElement('button');
    btn.className = 'split-preset-chip';
    btn.textContent = preset.label;
    btn.type = 'button';
    btn.addEventListener('click', () => {
      saveCutConfig({ rows: preset.rows, cols: preset.cols });
    });
    presetRow.appendChild(btn);
    return { btn, preset };
  });
  card.appendChild(presetRow);

  const createAxisControl = (
    labelText: string,
    getVal: () => number,
    setVal: (next: number) => void
  ): { el: HTMLElement; sync: () => void } => {
    const wrap = document.createElement('div');
    wrap.className = 'split-axis-group';

    const head = document.createElement('div');
    head.className = 'split-axis-head';
    head.appendChild(createLabel(labelText));
    const valueBadge = document.createElement('span');
    valueBadge.className = 'split-axis-value';
    head.appendChild(valueBadge);
    wrap.appendChild(head);

    const ctrlRow = document.createElement('div');
    ctrlRow.className = 'split-axis-row';

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.className = 'split-slider';
    slider.min = String(SPLIT_MIN_DIMENSION);
    slider.max = String(SPLIT_MAX_DIMENSION);
    slider.step = '1';
    slider.setAttribute('aria-label', labelText);
    slider.addEventListener('input', () => setVal(Number(slider.value)));

    const decBtn = document.createElement('button');
    decBtn.type = 'button';
    decBtn.className = 'split-step-btn';
    decBtn.textContent = '‹';
    decBtn.title = t('split_decrease');
    decBtn.setAttribute('aria-label', `${labelText} -1`);
    decBtn.addEventListener('click', () => {
      const cur = getVal();
      if (cur > SPLIT_MIN_DIMENSION) setVal(cur - 1);
    });

    const incBtn = document.createElement('button');
    incBtn.type = 'button';
    incBtn.className = 'split-step-btn';
    incBtn.textContent = '›';
    incBtn.title = t('split_increase');
    incBtn.setAttribute('aria-label', `${labelText} +1`);
    incBtn.addEventListener('click', () => {
      const cur = getVal();
      if (cur < SPLIT_MAX_DIMENSION) setVal(cur + 1);
    });

    ctrlRow.appendChild(slider);
    ctrlRow.appendChild(decBtn);
    ctrlRow.appendChild(incBtn);
    wrap.appendChild(ctrlRow);

    const sync = (): void => {
      const val = getVal();
      slider.value = String(val);
      valueBadge.textContent = String(val);
      decBtn.disabled = val <= SPLIT_MIN_DIMENSION;
      incBtn.disabled = val >= SPLIT_MAX_DIMENSION;
    };
    return { el: wrap, sync };
  };

  const colsCtrl = createAxisControl(
    t('split_cols'),
    () => state.cutCols,
    next => saveCutConfig({ rows: state.cutRows, cols: next })
  );
  const rowsCtrl = createAxisControl(
    t('split_rows'),
    () => state.cutRows,
    next => saveCutConfig({ rows: next, cols: state.cutCols })
  );
  card.appendChild(colsCtrl.el);
  card.appendChild(rowsCtrl.el);

  const hint = document.createElement('div');
  hint.className = 'param-hint';
  hint.style.cssText = 'font-size: 12px; color: var(--text-secondary); line-height: 1.4;';
  card.appendChild(hint);

  const syncAll = (): void => {
    const config = { rows: state.cutRows, cols: state.cutCols };
    const valid = isSplitConfigValid(config);
    const largeBatch = isSplitLargeBatch(config);
    previewSlot.innerHTML = '';
    previewSlot.appendChild(createMiniSplitPreviewSvg(config.rows, config.cols));
    summaryText.textContent = valid
      ? t('split_summary', {
          total: getSplitTotalSlices(config),
          rows: config.rows,
          cols: config.cols,
        })
      : t('split_invalid_one_by_one');
    summaryText.classList.toggle('is-warning', !valid || largeBatch);
    batchHint.classList.toggle('hidden', !largeBatch);
    hint.textContent = isSeamlessHorizontalSplit(config)
      ? t('cut_hint_x')
      : t('cut_hint_grid');
    colsCtrl.sync();
    rowsCtrl.sync();
    presetButtons.forEach(({ btn, preset }) => {
      btn.classList.toggle(
        'active',
        preset.rows === config.rows && preset.cols === config.cols
      );
    });
  };

  state.on('cutConfig', syncAll);
  syncAll();

  return card;
}

function renderOutputParams(): HTMLElement {
  const card = document.createElement('div');
  card.className = 'params-card';
  card.id = 'output-params';

  const fmtRow = document.createElement('div');
  fmtRow.className = 'param-row';
  fmtRow.appendChild(createLabel(t('output_format')));

  const fmtSelect = document.createElement('select');
  fmtSelect.className = 'fmt-select';
  ['png', 'jpeg', 'webp'].forEach(f => {
    const opt = document.createElement('option');
    opt.value = f; opt.textContent = f.toUpperCase();
    if (f === state.outputFormat) opt.selected = true;
    fmtSelect.appendChild(opt);
  });

  const qlRow = document.createElement('div');
  qlRow.className = 'param-row';
  qlRow.id = 'quality-row';
  qlRow.style.display = state.outputFormat === 'jpeg' || state.outputFormat === 'webp' ? '' : 'none';
  qlRow.appendChild(createLabel(t('output_quality')));
  const qlInput = createNumberInput('quality-input', state.outputQuality, 1, 100);
  qlInput.addEventListener('change', () => saveOutputQuality(Number(qlInput.value)));
  qlRow.appendChild(qlInput);
  qlRow.appendChild(createLabel('%'));

  fmtSelect.addEventListener('change', () => {
    const fmt = fmtSelect.value as 'png' | 'jpeg' | 'webp';
    saveOutputFormat(fmt);
    qlRow.style.display = fmt === 'jpeg' || fmt === 'webp' ? '' : 'none';
  });

  fmtRow.appendChild(fmtSelect);
  card.appendChild(fmtRow);
  card.appendChild(qlRow);

  return card;
}

function renderOutputEstimate(): HTMLElement {
  const card = document.createElement('div');
  card.className = 'params-card output-estimate';
  card.setAttribute('role', 'status');

  const label = document.createElement('span');
  label.className = 'param-label';
  label.textContent = t('estimated_output');

  const value = document.createElement('strong');
  value.className = 'output-estimate-value';

  const riskHint = document.createElement('span');
  riskHint.className = 'output-estimate-risk hidden';
  riskHint.textContent = t('high_memory_risk');

  card.appendChild(label);
  card.appendChild(value);
  card.appendChild(riskHint);

  const update = (): void => {
    const estimate = estimateStitchDimensions(state.images, {
      direction: state.stitchMode === 'DIRECT_HORIZONTAL' ? 'HORIZONTAL' : 'VERTICAL',
      spacing: state.imageSpacing,
      spacingColor: state.spacingColor,
      overlayEnabled: state.overlayMode === 'ENABLED',
      overlayRatio: state.overlayArea,
      widthScale: state.widthScale
    });
    card.classList.toggle('hidden', state.mode !== 'stitch' || estimate === null);
    if (estimate) {
      const risky = isHighMemoryRisk(estimate.width, estimate.height);
      const dimsText = `${estimate.width.toLocaleString()} × ${estimate.height.toLocaleString()} · ${t('total_pixels', { pixels: estimate.pixels.toLocaleString() })}`;
      value.textContent = dimsText;
      card.classList.toggle('is-risky', risky);
      riskHint.classList.toggle('hidden', !risky);
      card.setAttribute(
        'aria-label',
        risky ? `${t('estimated_output')}: ${dimsText}, ${t('high_memory_risk')}` : `${t('estimated_output')}: ${dimsText}`
      );
    } else {
      card.classList.remove('is-risky');
      riskHint.classList.add('hidden');
      card.removeAttribute('aria-label');
    }
  };

  ['mode', 'images', 'stitchMode', 'widthScale', 'overlayMode', 'overlayArea', 'imageSpacing']
    .forEach(key => state.on(key, update));
  update();
  return card;
}

function createLabel(text: string): HTMLElement {
  const el = document.createElement('span');
  el.className = 'param-label';
  el.textContent = text;
  return el;
}

function createNumberInput(id: string, value: number, min: number, max: number): HTMLInputElement {
  const el = document.createElement('input');
  el.type = 'number';
  el.id = id;
  el.className = 'num-input';
  el.value = String(value);
  el.min = String(min);
  el.max = String(max);
  return el;
}

function renderActionBar(onStart: () => void): HTMLElement {
  const bar = document.createElement('div');
  bar.className = 'action-bar';

  const clearBtn = document.createElement('button');
  clearBtn.className = 'clear-btn';
  clearBtn.textContent = t('clear');
  clearBtn.addEventListener('click', () => {
    state.images.forEach(img => URL.revokeObjectURL(img.src));
    state.images = [];
    state.currentImageIndex = 0;
    state.notify('images');
  });

  const startBtn = document.createElement('button');
  startBtn.className = 'action-btn';

  function updateStartBtn(): void {
    const invalidCut = !isSplitConfigValid({ rows: state.cutRows, cols: state.cutCols });
    const disabled = state.isCutMode
      ? state.images.length === 0 || invalidCut
      : state.images.length <= 1;
    startBtn.textContent = state.isCutMode ? t('start_cut') : t('start_stitch');
    startBtn.classList.toggle('disabled', disabled);
    (startBtn as HTMLButtonElement).disabled = disabled;
  }
  state.on('mode', updateStartBtn);
  state.on('images', updateStartBtn);
  state.on('cutConfig', updateStartBtn);
  updateStartBtn();

  startBtn.addEventListener('click', onStart);

  bar.appendChild(clearBtn);
  bar.appendChild(startBtn);
  return bar;
}

function showLoading(): () => void {
  const overlay = document.createElement('div');
  overlay.className = 'loading-overlay';
  overlay.innerHTML = '<div class="spinner"></div>';
  document.body.appendChild(overlay);
  return () => overlay.remove();
}

let _systemThemeListenerInstalled = false;

function installSystemThemeListener(): void {
  if (_systemThemeListenerInstalled) return;
  _systemThemeListenerInstalled = true;
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (getTheme() === 'auto') {
      applyThemeDOM('auto');
    }
  });
}

export function renderMainView(container: HTMLElement): void {
  try {
    destroyActiveMosaicWorkspace();
    state.cleanup();
    container.innerHTML = '';
    loadSettings();
    applyThemeDOM(getTheme());
    installSystemThemeListener();

    // Top bar
    container.appendChild(renderTopBar());

    // Main content: 55/45 split (or wide canvas + 340px sidebar in mosaic mode)
    const mainContent = document.createElement('div');
    mainContent.className = 'main-content';

    // ─── Left Panel ───
    const leftPanel = document.createElement('div');
    leftPanel.className = 'left-panel';

    const dropContainer = document.createElement('div');
    dropContainer.id = 'drop-container';
    dropContainer.className = 'drop-area';
    leftPanel.appendChild(dropContainer);

    const stripContainer = document.createElement('div');
    stripContainer.id = 'strip-container';
    stripContainer.className = 'strip-wrapper';
    stripContainer.style.display = 'none';
    leftPanel.appendChild(stripContainer);

    const mosaicLeftSlot = document.createElement('div');
    mosaicLeftSlot.id = 'mosaic-left-slot';
    mosaicLeftSlot.className = 'mosaic-left-slot hidden';
    leftPanel.appendChild(mosaicLeftSlot);

    // ─── Right Panel ───
    const rightPanel = document.createElement('div');
    rightPanel.className = 'right-panel';

    const paramsScroll = document.createElement('div');
    paramsScroll.className = 'params-scroll';

    paramsScroll.appendChild(renderModeSection());

    const stitchParams = renderStitchParams();
    stitchParams.id = 'stitch-params';
    paramsScroll.appendChild(stitchParams);

    const cutParams = renderCutParams();
    cutParams.id = 'cut-params';
    paramsScroll.appendChild(cutParams);

    const outputParams = renderOutputParams();
    paramsScroll.appendChild(outputParams);

    const outputEstimate = renderOutputEstimate();
    paramsScroll.appendChild(outputEstimate);

    const mosaicRightSlot = document.createElement('div');
    mosaicRightSlot.id = 'mosaic-right-slot';
    mosaicRightSlot.className = 'mosaic-right-slot hidden';
    paramsScroll.appendChild(mosaicRightSlot);

    rightPanel.appendChild(paramsScroll);

    mainContent.appendChild(leftPanel);
    mainContent.appendChild(rightPanel);

    const actionBar = renderActionBar(async () => {
      if (state.images.length === 0) return;
      if (state.isCutMode) {
        if (!isSplitConfigValid({ rows: state.cutRows, cols: state.cutCols })) return;
      } else if (state.images.length <= 1) {
        return;
      }

      const hide = showLoading();
      try {
        if (state.isCutMode) {
          const splitConfig = { rows: state.cutRows, cols: state.cutCols };
          const results: SplitImageResult[] = [];
          for (const info of state.images) {
            const blob = await (await fetch(info.src)).blob();
            const bitmap = await createImageBitmap(blob);
            try {
              const { rows, cols, cells } = await splitGrid(
                bitmap,
                splitConfig,
                state.outputFormat,
                state.outputQuality
              );
              results.push({
                imageName: info.name,
                format: state.outputFormat,
                rows,
                cols,
                cells
              });
            } finally {
              bitmap.close();
            }
          }
          state.splitResults = results;
          state.currentSplitImageIndex = 0;
          state.resultType = 'split';
          state.view = 'result';
          state.notify('view');
        } else {
          const created: ImageBitmap[] = [];
          try {
            const decoded = await Promise.allSettled(state.images.map(async info => {
              const blob = await (await fetch(info.src)).blob();
              return createImageBitmap(blob);
            }));
            for (const result of decoded) {
              if (result.status === 'fulfilled') created.push(result.value);
            }
            const failure = decoded.find(result => result.status === 'rejected');
            if (failure?.status === 'rejected') throw failure.reason;

            const result = await stitchImages(created, {
              direction: state.stitchMode === 'DIRECT_HORIZONTAL' ? 'HORIZONTAL' : 'VERTICAL',
              spacing: state.imageSpacing,
              spacingColor: state.spacingColor,
              overlayEnabled: state.overlayMode === 'ENABLED',
              overlayRatio: state.overlayArea,
              widthScale: state.widthScale
            });

            const blob = await result.canvas.convertToBlob(
              getEncodingOptions(state.outputFormat, state.outputQuality)
            );

            state.resultType = 'stitch';
            state.resultBlob = blob;
            state.resultFormat = state.outputFormat;
            state.view = 'result';
            state.notify('view');
          } finally {
            closeImageBitmaps(created);
          }
        }
      } catch (e) {
        alert(t('fail') + ': ' + (e instanceof Error ? e.message : String(e)));
      } finally {
        hide();
      }
    });
    mainContent.appendChild(actionBar);
    container.appendChild(mainContent);

    function syncModeLayout(): void {
      const isMosaic = state.mode === 'mosaic';
      container.classList.toggle('is-mosaic-mode', isMosaic);
      dropContainer.classList.toggle('hidden', isMosaic);
      stripContainer.classList.toggle('hidden', isMosaic);
      stitchParams.classList.toggle('hidden', state.mode !== 'stitch');
      cutParams.classList.toggle('hidden', state.mode !== 'cut');
      outputParams.classList.toggle('hidden', isMosaic);
      actionBar.classList.toggle('hidden', isMosaic);

      if (isMosaic) {
        mosaicLeftSlot.classList.remove('hidden');
        mosaicRightSlot.classList.remove('hidden');
        if (!_activeMosaicWorkspace) {
          _activeMosaicWorkspace = new MosaicWorkspace(_mosaicSession);
          mosaicLeftSlot.innerHTML = '';
          mosaicRightSlot.innerHTML = '';
          mosaicLeftSlot.appendChild(_activeMosaicWorkspace.leftEl);
          mosaicRightSlot.appendChild(_activeMosaicWorkspace.rightEl);
        }
      } else {
        destroyActiveMosaicWorkspace();
        mosaicLeftSlot.innerHTML = '';
        mosaicRightSlot.innerHTML = '';
        mosaicLeftSlot.classList.add('hidden');
        mosaicRightSlot.classList.add('hidden');
      }
    }

    function updateUI(): void {
      dropContainer.innerHTML = '';
      const hasImages = state.images.length > 0;
      const dz = renderDropZoneCard(files => loadImages(files));
      dropContainer.appendChild(dz);
      dropContainer.style.flex = hasImages ? '0 0 auto' : '1';

      stripContainer.style.display = hasImages ? '' : 'none';
      stripContainer.innerHTML = '';
      if (hasImages) {
        const strip = renderImageStrip();
        stripContainer.appendChild(strip);
      }
    }

    state.on('mode', syncModeLayout);
    state.on('images', updateUI);
    state.on('currentImage', () => {
      stripContainer.querySelectorAll('.thumb').forEach(el => {
        const thumb = el as HTMLElement;
        thumb.classList.toggle('active', thumb.dataset.id === state.images[state.currentImageIndex]?.id);
      });
    });

    updateUI();
    syncModeLayout();
  } catch (e) {
    console.error('[MainView] ERROR:', e);
  }
}

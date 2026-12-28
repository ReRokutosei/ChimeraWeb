import { renderColorPicker } from '../components/ColorPicker';
import { t } from '../i18n';
import { MosaicController } from '../mosaic/controller';
import {
  MAX_BLUR_RADIUS,
  MAX_BRUSH_WIDTH_RATIO,
  MAX_CORNER_RADIUS_RATIO,
  MAX_HIGHLIGHT_DIM_ALPHA,
  MAX_LOW_POLY_COUNT,
  MAX_MOSAIC_BLOCK,
  MIN_BLUR_RADIUS,
  MIN_BRUSH_WIDTH_RATIO,
  MIN_HIGHLIGHT_DIM_ALPHA,
  MIN_LOW_POLY_COUNT,
  MIN_MOSAIC_BLOCK,
  clamp,
  type EraseTarget,
  type HighlightMode,
  type MosaicShape,
  type MosaicTool,
} from '../mosaic/models';
import {
  renderMosaic,
  validateExportDimensions,
  type CanvasLike,
} from '../mosaic/renderer';
import { getEncodingOptions, getFormatDetails } from '../output';
import { state, type OutputFormat } from '../state';
import { MosaicCanvas } from './MosaicCanvas';

export interface MosaicSession {
  blob: Blob | null;
  name: string;
  readonly controller: MosaicController;
}

export function createMosaicSession(): MosaicSession {
  return {
    blob: null,
    name: '',
    controller: new MosaicController(),
  };
}

const TOOL_ICONS: Record<MosaicTool, string> = {
  mosaic:
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="6" height="6" fill="currentColor" fill-opacity="0.35"/><rect x="9" y="3" width="6" height="6"/><rect x="15" y="3" width="6" height="6" fill="currentColor" fill-opacity="0.7"/><rect x="3" y="9" width="6" height="6"/><rect x="9" y="9" width="6" height="6" fill="currentColor" fill-opacity="0.7"/><rect x="15" y="9" width="6" height="6"/><rect x="3" y="15" width="6" height="6" fill="currentColor" fill-opacity="0.7"/><rect x="9" y="15" width="6" height="6"/><rect x="15" y="15" width="6" height="6" fill="currentColor" fill-opacity="0.35"/></svg>',
  blur:
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity="0.5"/><circle cx="12" cy="12" r="6.5" stroke-dasharray="2.5 2.5"/><circle cx="12" cy="12" r="9.5" stroke-opacity="0.45" stroke-dasharray="2 3"/></svg>',
  low_poly:
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><polygon points="12,3 21,9 17,20 7,20 3,9"/><polyline points="12,3 9,12 17,20"/><polyline points="3,9 9,12 21,9"/><line x1="9" y1="12" x2="7" y2="20"/></svg>',
  highlight:
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="3" fill="currentColor" fill-opacity="0.18"/><rect x="7" y="7" width="10" height="10" rx="2" fill="var(--bg)" stroke="currentColor"/></svg>',
  solid:
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="4" width="16" height="16" rx="3" fill="currentColor" fill-opacity="0.75"/></svg>',
  eraser:
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20H7L3 16c-.6-.6-.6-1.5 0-2.1l9.9-9.9c.6-.6 1.5-.6 2.1 0l6 6c.6.6.6 1.5 0 2.1L13 20"/><line x1="8.5" y1="8.5" x2="15.5" y2="15.5"/></svg>',
};

const TOOLBAR_ICONS = {
  undo: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>',
  redo: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13"/></svg>',
  compare:
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="12" y1="2" x2="12" y2="22"/></svg>',
  resetZoom:
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/></svg>',
  changeImage:
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>',
  clear:
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>',
};

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function createExportCanvas(width: number, height: number): CanvasLike {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(safeW, safeH);
  }
  const canvas = document.createElement('canvas');
  canvas.width = safeW;
  canvas.height = safeH;
  return canvas;
}

async function canvasToBlob(
  canvas: CanvasLike,
  format: OutputFormat,
  quality: number,
): Promise<Blob> {
  const options = getEncodingOptions(format, quality);
  if (typeof OffscreenCanvas !== 'undefined' && canvas instanceof OffscreenCanvas) {
    return canvas.convertToBlob(options);
  }
  return new Promise<Blob>((resolve, reject) => {
    (canvas as HTMLCanvasElement).toBlob(
      blob => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Failed to encode exported image'));
        }
      },
      options.type,
      options.quality,
    );
  });
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

interface SyncableSegmented<T extends string> {
  readonly el: HTMLDivElement;
  sync(active: T, disabledValues?: ReadonlySet<T>): void;
}

function createSyncableSegmented<T extends string>(
  options: readonly { label: string; value: T }[],
  onChange: (value: T) => void,
): SyncableSegmented<T> {
  const el = document.createElement('div');
  el.className = 'segmented-control';
  const buttons = new Map<T, HTMLButtonElement>();

  for (const opt of options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'segmented-btn';
    btn.textContent = opt.label;
    btn.addEventListener('click', () => {
      if (btn.disabled || btn.classList.contains('disabled')) return;
      onChange(opt.value);
    });
    el.appendChild(btn);
    buttons.set(opt.value, btn);
  }

  return {
    el,
    sync(active: T, disabledValues?: ReadonlySet<T>) {
      for (const [val, btn] of buttons) {
        const isDisabled = disabledValues?.has(val) ?? false;
        btn.disabled = isDisabled;
        btn.classList.toggle('disabled', isDisabled);
        btn.classList.toggle('active', val === active && !isDisabled);
      }
    },
  };
}

interface SliderControl {
  readonly el: HTMLDivElement;
  readonly input: HTMLInputElement;
  readonly badge: HTMLSpanElement;
}

function createSliderControl(
  labelText: string,
  min: number,
  max: number,
  step: number,
  onInput: (val: number) => void,
): SliderControl {
  const el = document.createElement('div');
  el.className = 'mosaic-slider-group';

  const head = document.createElement('div');
  head.className = 'mosaic-slider-head';

  const label = document.createElement('span');
  label.className = 'param-label';
  label.textContent = labelText;

  const badge = document.createElement('span');
  badge.className = 'mosaic-slider-value';

  head.appendChild(label);
  head.appendChild(badge);
  el.appendChild(head);

  const input = document.createElement('input');
  input.type = 'range';
  input.className = 'split-slider';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.setAttribute('aria-label', labelText);
  input.addEventListener('input', () => onInput(Number(input.value)));
  el.appendChild(input);

  return { el, input, badge };
}

export class MosaicWorkspace {
  readonly leftEl: HTMLDivElement;
  readonly rightEl: HTMLDivElement;

  private readonly session: MosaicSession;
  private readonly controller: MosaicController;
  private readonly canvas: MosaicCanvas;

  private exportFormat: OutputFormat;
  private exportQuality: number;
  private isExporting = false;
  private hasImage = false;
  private destroyed = false;

  // Left workspace refs
  private readonly dropWrap: HTMLDivElement;
  private readonly importListBtn: HTMLButtonElement;
  private readonly editorShell: HTMLDivElement;
  private readonly undoBtn: HTMLButtonElement;
  private readonly redoBtn: HTMLButtonElement;
  private readonly compareBtn: HTMLButtonElement;
  private readonly resetZoomBtn: HTMLButtonElement;
  private readonly zoomLabelSpan: HTMLSpanElement;
  private readonly clearAllBtn: HTMLButtonElement;
  private readonly imageInfoSpan: HTMLSpanElement;

  // Right controls refs
  private readonly toolButtons = new Map<MosaicTool, HTMLButtonElement>();
  private readonly shapeRow: HTMLDivElement;
  private readonly shapeSeg: SyncableSegmented<MosaicShape>;

  private readonly blockSlider: SliderControl;
  private readonly blurSlider: SliderControl;
  private readonly lowPolySection: HTMLDivElement;
  private readonly lowPolySlider: SliderControl;
  private readonly fullLowPolyBtn: HTMLButtonElement;
  private readonly shuffleSeedBtn: HTMLButtonElement;

  private readonly highlightSection: HTMLDivElement;
  private readonly highlightModeSeg: SyncableSegmented<HighlightMode>;
  private readonly highlightStrengthSlider: SliderControl;

  private readonly solidSection: HTMLDivElement;
  private readonly autoSampleCheckbox: HTMLInputElement;
  private readonly solidColorInput: HTMLInputElement;
  private readonly solidColorHex: HTMLSpanElement;

  private readonly eraserSection: HTMLDivElement;
  private readonly eraseTargetSeg: SyncableSegmented<EraseTarget>;

  private readonly cornerSlider: SliderControl;
  private readonly brushSlider: SliderControl;

  private readonly selectedBar: HTMLDivElement;
  private readonly exportBtn: HTMLButtonElement;

  private unsubscribeController: (() => void) | null = null;
  private readonly handleStateImagesChange: () => void;
  private readonly handleWindowKeyDown: (e: KeyboardEvent) => void;

  constructor(session?: MosaicSession) {
    this.session = session ?? createMosaicSession();
    this.controller = this.session.controller;
    this.exportFormat = state.outputFormat;
    this.exportQuality = state.outputQuality;

    this.leftEl = document.createElement('div');
    this.leftEl.className = 'mosaic-left-root';

    this.rightEl = document.createElement('div');
    this.rightEl.className = 'mosaic-right-panel';

    // ─── Canvas ───
    this.zoomLabelSpan = document.createElement('span');
    this.zoomLabelSpan.className = 'mosaic-zoom-text';
    this.zoomLabelSpan.textContent = '100%';

    this.canvas = new MosaicCanvas(this.controller, {
      onZoomChange: zoom => {
        this.zoomLabelSpan.textContent = `${Math.round(zoom * 100)}%`;
      },
    });

    // ─── Left: Empty Drop Zone ───
    this.dropWrap = document.createElement('div');
    this.dropWrap.className = 'mosaic-drop-wrap';

    const dropZone = document.createElement('div');
    dropZone.className = 'drop-zone mosaic-drop-zone';
    dropZone.innerHTML = `
      <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
        <polyline points="17 8 12 3 7 8"/>
        <line x1="12" y1="3" x2="12" y2="15"/>
      </svg>
      <div class="hint">${t('mosaic_drop_hint')}<br><small>${t('mosaic_drop_hint_small')}</small></div>
      <div class="hint-mobile">${t('mosaic_tap_to_select')}</div>
    `;
    this.attachDropHandlers(dropZone);
    dropZone.addEventListener('click', () => this.openSingleFilePicker());
    this.dropWrap.appendChild(dropZone);

    this.importListBtn = document.createElement('button');
    this.importListBtn.type = 'button';
    this.importListBtn.className = 'mosaic-import-btn hidden';
    this.importListBtn.addEventListener('click', () => {
      void this.importFirstListImage();
    });
    this.dropWrap.appendChild(this.importListBtn);
    this.leftEl.appendChild(this.dropWrap);

    // ─── Left: Loaded Editor Shell ───
    this.editorShell = document.createElement('div');
    this.editorShell.className = 'mosaic-editor-shell hidden';

    const toolbar = document.createElement('div');
    toolbar.className = 'mosaic-toolbar';

    this.undoBtn = this.createToolbarBtn(TOOLBAR_ICONS.undo, t('mosaic_undo'), () => {
      this.controller.undo();
    });
    this.redoBtn = this.createToolbarBtn(TOOLBAR_ICONS.redo, t('mosaic_redo'), () => {
      this.controller.redo();
    });

    this.compareBtn = document.createElement('button');
    this.compareBtn.type = 'button';
    this.compareBtn.className = 'mosaic-toolbar-btn mosaic-compare-btn';
    this.compareBtn.title = t('mosaic_compare_title');
    this.compareBtn.innerHTML = `${TOOLBAR_ICONS.compare}<span>${t('mosaic_compare')}</span>`;
    this.setupCompareButton(this.compareBtn);

    this.resetZoomBtn = document.createElement('button');
    this.resetZoomBtn.type = 'button';
    this.resetZoomBtn.className = 'mosaic-toolbar-btn';
    this.resetZoomBtn.title = t('mosaic_reset_zoom');
    this.resetZoomBtn.innerHTML = TOOLBAR_ICONS.resetZoom;
    this.resetZoomBtn.appendChild(this.zoomLabelSpan);
    this.resetZoomBtn.addEventListener('click', () => this.canvas.resetView());

    const changeImgBtn = this.createToolbarBtn(
      TOOLBAR_ICONS.changeImage,
      t('mosaic_change_image'),
      () => this.openSingleFilePicker(),
      true,
    );

    this.clearAllBtn = this.createToolbarBtn(
      TOOLBAR_ICONS.clear,
      t('mosaic_clear_all'),
      () => this.controller.clearAll(),
      false,
    );
    this.clearAllBtn.classList.add('is-danger');

    toolbar.appendChild(this.undoBtn);
    toolbar.appendChild(this.redoBtn);
    toolbar.appendChild(this.createToolbarDivider());
    toolbar.appendChild(this.compareBtn);
    toolbar.appendChild(this.resetZoomBtn);
    toolbar.appendChild(this.createToolbarDivider());
    toolbar.appendChild(changeImgBtn);
    toolbar.appendChild(this.clearAllBtn);
    this.editorShell.appendChild(toolbar);

    const stage = document.createElement('div');
    stage.className = 'mosaic-canvas-stage';
    this.attachDropHandlers(stage);
    stage.appendChild(this.canvas.element);
    this.editorShell.appendChild(stage);

    const statusBar = document.createElement('div');
    statusBar.className = 'mosaic-status-bar';
    this.imageInfoSpan = document.createElement('span');
    this.imageInfoSpan.className = 'mosaic-status-info';
    const zoomHintSpan = document.createElement('span');
    zoomHintSpan.className = 'mosaic-status-hint';
    zoomHintSpan.textContent = t('mosaic_zoom_hint');
    statusBar.appendChild(this.imageInfoSpan);
    statusBar.appendChild(zoomHintSpan);
    this.editorShell.appendChild(statusBar);

    this.leftEl.appendChild(this.editorShell);

    // ─── Right: Card 1 (Tools 3×2 + Shape) ───
    const toolsCard = document.createElement('div');
    toolsCard.className = 'params-card mosaic-card';

    const toolsTitle = document.createElement('div');
    toolsTitle.className = 'mosaic-section-title';
    toolsTitle.textContent = t('mosaic_tools');
    toolsCard.appendChild(toolsTitle);

    const toolGrid = document.createElement('div');
    toolGrid.className = 'mosaic-tool-grid';
    const toolDefs: readonly { tool: MosaicTool; labelKey: string }[] = [
      { tool: 'mosaic', labelKey: 'mosaic_tool_mosaic' },
      { tool: 'blur', labelKey: 'mosaic_tool_blur' },
      { tool: 'low_poly', labelKey: 'mosaic_tool_low_poly' },
      { tool: 'highlight', labelKey: 'mosaic_tool_highlight' },
      { tool: 'solid', labelKey: 'mosaic_tool_solid' },
      { tool: 'eraser', labelKey: 'mosaic_tool_eraser' },
    ];
    for (const def of toolDefs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mosaic-tool-btn';
      btn.innerHTML = `<span class="mosaic-tool-icon">${TOOL_ICONS[def.tool]}</span><span class="mosaic-tool-label">${t(def.labelKey)}</span>`;
      btn.addEventListener('click', () => {
        this.controller.setTool(def.tool, this.canvas.autoSampleFn);
      });
      toolGrid.appendChild(btn);
      this.toolButtons.set(def.tool, btn);
    }
    toolsCard.appendChild(toolGrid);

    this.shapeRow = document.createElement('div');
    this.shapeRow.className = 'param-row mosaic-row-between';
    const shapeLabel = document.createElement('span');
    shapeLabel.className = 'param-label';
    shapeLabel.textContent = t('mosaic_shape');
    this.shapeSeg = createSyncableSegmented<MosaicShape>(
      [
        { label: t('mosaic_shape_rect'), value: 'rect' },
        { label: t('mosaic_shape_brush'), value: 'brush' },
      ],
      shape => this.controller.setShape(shape),
    );
    this.shapeRow.appendChild(shapeLabel);
    this.shapeRow.appendChild(this.shapeSeg.el);
    toolsCard.appendChild(this.shapeRow);

    this.rightEl.appendChild(toolsCard);

    // ─── Right: Card 2 (Tool Parameters + Geometry + Selection) ───
    const paramsCard = document.createElement('div');
    paramsCard.className = 'params-card mosaic-card';

    // Mosaic block size
    this.blockSlider = createSliderControl(
      t('mosaic_block_size'),
      MIN_MOSAIC_BLOCK,
      MAX_MOSAIC_BLOCK,
      1,
      val => this.controller.setBlockSize(val),
    );
    paramsCard.appendChild(this.blockSlider.el);

    // Blur radius
    this.blurSlider = createSliderControl(
      t('mosaic_blur_radius'),
      MIN_BLUR_RADIUS,
      MAX_BLUR_RADIUS,
      1,
      val => this.controller.setBlurRadius(val),
    );
    paramsCard.appendChild(this.blurSlider.el);

    // Low-poly section
    this.lowPolySection = document.createElement('div');
    this.lowPolySection.className = 'mosaic-sub-section';
    this.lowPolySlider = createSliderControl(
      t('mosaic_low_poly_detail'),
      MIN_LOW_POLY_COUNT,
      MAX_LOW_POLY_COUNT,
      10,
      val => this.controller.setLowPolyCount(val),
    );
    this.lowPolySection.appendChild(this.lowPolySlider.el);

    const lowPolyBtns = document.createElement('div');
    lowPolyBtns.className = 'mosaic-btn-row';
    this.fullLowPolyBtn = document.createElement('button');
    this.fullLowPolyBtn.type = 'button';
    this.fullLowPolyBtn.className = 'mosaic-secondary-btn';
    this.fullLowPolyBtn.textContent = t('mosaic_full_low_poly');
    this.fullLowPolyBtn.addEventListener('click', () => {
      if (!this.hasImage) return;
      this.controller.applyFullLowPoly();
    });

    this.shuffleSeedBtn = document.createElement('button');
    this.shuffleSeedBtn.type = 'button';
    this.shuffleSeedBtn.className = 'mosaic-secondary-btn';
    this.shuffleSeedBtn.textContent = t('mosaic_randomize_seed');
    this.shuffleSeedBtn.addEventListener('click', () => {
      if (!this.hasImage) return;
      this.controller.randomizeLowPolySeed();
    });

    lowPolyBtns.appendChild(this.fullLowPolyBtn);
    lowPolyBtns.appendChild(this.shuffleSeedBtn);
    this.lowPolySection.appendChild(lowPolyBtns);
    paramsCard.appendChild(this.lowPolySection);

    // Highlight section
    this.highlightSection = document.createElement('div');
    this.highlightSection.className = 'mosaic-sub-section';

    const hlModeRow = document.createElement('div');
    hlModeRow.className = 'param-row mosaic-row-between';
    const hlModeLabel = document.createElement('span');
    hlModeLabel.className = 'param-label';
    hlModeLabel.textContent = t('mosaic_highlight_mode');
    this.highlightModeSeg = createSyncableSegmented<HighlightMode>(
      [
        { label: t('mosaic_highlight_dim'), value: 'dim' },
        { label: t('mosaic_highlight_blur'), value: 'blur' },
      ],
      mode => this.controller.setHighlightMode(mode),
    );
    hlModeRow.appendChild(hlModeLabel);
    hlModeRow.appendChild(this.highlightModeSeg.el);
    this.highlightSection.appendChild(hlModeRow);

    this.highlightStrengthSlider = createSliderControl(
      t('mosaic_highlight_strength'),
      MIN_HIGHLIGHT_DIM_ALPHA,
      MAX_HIGHLIGHT_DIM_ALPHA,
      1,
      val => this.controller.setHighlightDimAlpha(val),
    );
    this.highlightSection.appendChild(this.highlightStrengthSlider.el);
    paramsCard.appendChild(this.highlightSection);

    // Solid color section
    this.solidSection = document.createElement('div');
    this.solidSection.className = 'mosaic-sub-section';

    const autoSampleRow = document.createElement('label');
    autoSampleRow.className = 'mosaic-toggle-row';
    const autoSampleLabel = document.createElement('span');
    autoSampleLabel.className = 'param-label';
    autoSampleLabel.textContent = t('mosaic_auto_sample');
    this.autoSampleCheckbox = document.createElement('input');
    this.autoSampleCheckbox.type = 'checkbox';
    this.autoSampleCheckbox.className = 'mosaic-checkbox';
    this.autoSampleCheckbox.addEventListener('change', () => {
      this.controller.setAutoSample(this.autoSampleCheckbox.checked, this.canvas.autoSampleFn);
    });
    autoSampleRow.appendChild(autoSampleLabel);
    autoSampleRow.appendChild(this.autoSampleCheckbox);
    this.solidSection.appendChild(autoSampleRow);

    const solidColorRow = document.createElement('div');
    solidColorRow.className = 'param-row mosaic-row-between';
    const solidColorLabel = document.createElement('span');
    solidColorLabel.className = 'param-label';
    solidColorLabel.textContent = t('mosaic_solid_color');

    const colorControlWrap = document.createElement('div');
    colorControlWrap.className = 'mosaic-color-control';
    const pickerEl = renderColorPicker(this.controller.toolSettings.solidColor, color => {
      if (this.controller.toolSettings.autoSampleColor) {
        this.controller.setAutoSample(false);
      }
      this.controller.setSolidColor(color);
    });
    this.solidColorInput = pickerEl.querySelector('input[type="color"]') as HTMLInputElement;
    this.solidColorHex = document.createElement('span');
    this.solidColorHex.className = 'mosaic-color-hex';
    colorControlWrap.appendChild(pickerEl);
    colorControlWrap.appendChild(this.solidColorHex);

    solidColorRow.appendChild(solidColorLabel);
    solidColorRow.appendChild(colorControlWrap);
    this.solidSection.appendChild(solidColorRow);
    paramsCard.appendChild(this.solidSection);

    // Eraser section
    this.eraserSection = document.createElement('div');
    this.eraserSection.className = 'mosaic-sub-section';

    const eraseRow = document.createElement('div');
    eraseRow.className = 'param-row mosaic-row-between';
    const eraseLabel = document.createElement('span');
    eraseLabel.className = 'param-label';
    eraseLabel.textContent = t('mosaic_erase_target');
    this.eraseTargetSeg = createSyncableSegmented<EraseTarget>(
      [
        { label: t('mosaic_erase_redaction'), value: 'redaction' },
        { label: t('mosaic_erase_highlight'), value: 'highlight' },
      ],
      target => this.controller.setEraseTarget(target),
    );
    eraseRow.appendChild(eraseLabel);
    eraseRow.appendChild(this.eraseTargetSeg.el);
    this.eraserSection.appendChild(eraseRow);

    const eraseHint = document.createElement('div');
    eraseHint.className = 'mosaic-hint-text';
    eraseHint.textContent = t('mosaic_erase_hint');
    this.eraserSection.appendChild(eraseHint);
    paramsCard.appendChild(this.eraserSection);

    // Geometry: Corner Radius (rect) / Brush Width (brush or eraser)
    this.cornerSlider = createSliderControl(
      t('mosaic_corner_radius'),
      0,
      MAX_CORNER_RADIUS_RATIO,
      0.01,
      val => this.controller.setCornerRadius(val),
    );
    paramsCard.appendChild(this.cornerSlider.el);

    this.brushSlider = createSliderControl(
      t('mosaic_brush_width'),
      MIN_BRUSH_WIDTH_RATIO,
      MAX_BRUSH_WIDTH_RATIO,
      0.002,
      val => this.controller.setBrushWidth(val),
    );
    paramsCard.appendChild(this.brushSlider.el);

    // Selected Rect Bar
    this.selectedBar = document.createElement('div');
    this.selectedBar.className = 'mosaic-selected-bar hidden';
    const selectedText = document.createElement('span');
    selectedText.className = 'mosaic-selected-label';
    selectedText.textContent = t('mosaic_selected_rect');
    const deleteSelectedBtn = document.createElement('button');
    deleteSelectedBtn.type = 'button';
    deleteSelectedBtn.className = 'mosaic-delete-btn';
    deleteSelectedBtn.textContent = t('mosaic_delete_selected');
    deleteSelectedBtn.addEventListener('click', () => {
      this.controller.deleteSelected();
    });
    this.selectedBar.appendChild(selectedText);
    this.selectedBar.appendChild(deleteSelectedBtn);
    paramsCard.appendChild(this.selectedBar);

    this.rightEl.appendChild(paramsCard);

    // ─── Right: Card 3 (Temporary Export Override & Download) ───
    const exportCard = document.createElement('div');
    exportCard.className = 'params-card mosaic-card';

    const exportTitle = document.createElement('div');
    exportTitle.className = 'mosaic-section-title';
    exportTitle.textContent = t('mosaic_export_override');
    exportCard.appendChild(exportTitle);

    const fmtRow = document.createElement('div');
    fmtRow.className = 'param-row mosaic-row-between';
    const fmtLabel = document.createElement('span');
    fmtLabel.className = 'param-label';
    fmtLabel.textContent = t('output_format');

    const fmtSelect = document.createElement('select');
    fmtSelect.className = 'fmt-select';
    (['png', 'jpeg', 'webp'] as const).forEach(fmt => {
      const opt = document.createElement('option');
      opt.value = fmt;
      opt.textContent = fmt.toUpperCase();
      if (fmt === this.exportFormat) opt.selected = true;
      fmtSelect.appendChild(opt);
    });
    fmtRow.appendChild(fmtLabel);
    fmtRow.appendChild(fmtSelect);
    exportCard.appendChild(fmtRow);

    const qlRow = document.createElement('div');
    qlRow.className = 'param-row mosaic-row-between';
    qlRow.classList.toggle('hidden', this.exportFormat === 'png');
    const qlLabel = document.createElement('span');
    qlLabel.className = 'param-label';
    qlLabel.textContent = t('output_quality');

    const qlControlWrap = document.createElement('div');
    qlControlWrap.className = 'mosaic-quality-wrap';
    const qlInput = document.createElement('input');
    qlInput.type = 'number';
    qlInput.className = 'num-input';
    qlInput.min = '1';
    qlInput.max = '100';
    qlInput.value = String(this.exportQuality);
    qlInput.addEventListener('change', () => {
      const clamped = Math.round(clamp(Number(qlInput.value) || 90, 1, 100));
      this.exportQuality = clamped;
      qlInput.value = String(clamped);
    });
    const pctLabel = document.createElement('span');
    pctLabel.className = 'param-label';
    pctLabel.textContent = '%';
    qlControlWrap.appendChild(qlInput);
    qlControlWrap.appendChild(pctLabel);
    qlRow.appendChild(qlLabel);
    qlRow.appendChild(qlControlWrap);
    exportCard.appendChild(qlRow);

    fmtSelect.addEventListener('change', () => {
      this.exportFormat = fmtSelect.value as OutputFormat;
      qlRow.classList.toggle('hidden', this.exportFormat === 'png');
    });

    this.exportBtn = document.createElement('button');
    this.exportBtn.type = 'button';
    this.exportBtn.className = 'mosaic-export-btn';
    this.exportBtn.textContent = t('mosaic_export_btn');
    this.exportBtn.addEventListener('click', () => {
      void this.handleExport();
    });
    exportCard.appendChild(this.exportBtn);

    this.rightEl.appendChild(exportCard);

    // ─── Subscriptions & Shortcuts ───
    this.unsubscribeController = this.controller.subscribe(() => this.syncControls());

    this.handleStateImagesChange = () => this.syncImportButton();
    state.on('images', this.handleStateImagesChange);

    this.handleWindowKeyDown = (e: KeyboardEvent) => this.onKeyDown(e);
    window.addEventListener('keydown', this.handleWindowKeyDown);

    this.syncImportButton();
    this.syncControls();

    // Restore previously loaded session image if returning from Stitch/Cut mode
    if (this.session.blob) {
      void this.loadSourceBlob(this.session.blob, this.session.name, false);
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    window.removeEventListener('keydown', this.handleWindowKeyDown);
    state.off('images', this.handleStateImagesChange);

    this.unsubscribeController?.();
    this.unsubscribeController = null;

    this.canvas.destroy();
    this.leftEl.remove();
    this.rightEl.remove();
  }

  private createToolbarBtn(
    iconSvg: string,
    label: string,
    onClick: () => void,
    showText = false,
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mosaic-toolbar-btn';
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.innerHTML = showText ? `${iconSvg}<span>${label}</span>` : iconSvg;
    btn.addEventListener('click', onClick);
    return btn;
  }

  private createToolbarDivider(): HTMLSpanElement {
    const div = document.createElement('span');
    div.className = 'mosaic-toolbar-divider';
    div.setAttribute('aria-hidden', 'true');
    return div;
  }

  private setupCompareButton(btn: HTMLButtonElement): void {
    const activate = () => {
      this.canvas.setComparing(true);
      btn.classList.add('active');
    };
    const deactivate = () => {
      this.canvas.setComparing(false);
      btn.classList.remove('active');
    };

    btn.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      try {
        btn.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      activate();
    });
    btn.addEventListener('pointerup', deactivate);
    btn.addEventListener('pointercancel', deactivate);
    btn.addEventListener('lostpointercapture', deactivate);
    btn.addEventListener('keydown', e => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        activate();
      }
    });
    btn.addEventListener('keyup', e => {
      if (e.key === ' ' || e.key === 'Enter') {
        deactivate();
      }
    });
    btn.addEventListener('blur', deactivate);
  }

  private attachDropHandlers(el: HTMLElement): void {
    el.addEventListener('dragover', e => {
      e.preventDefault();
      el.classList.add('dragover');
    });
    el.addEventListener('dragleave', () => {
      el.classList.remove('dragover');
    });
    el.addEventListener('drop', e => {
      e.preventDefault();
      el.classList.remove('dragover');
      const files = e.dataTransfer?.files;
      if (!files || files.length === 0) return;
      const imageFile = Array.from(files).find(f => f.type.startsWith('image/')) ?? files[0];
      if (imageFile) {
        void this.loadSourceBlob(imageFile, imageFile.name, true);
      }
    });
  }

  private openSingleFilePicker(): void {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (file) {
        void this.loadSourceBlob(file, file.name, true);
      }
    });
    input.click();
  }

  private async importFirstListImage(): Promise<void> {
    const first = state.images[0];
    if (!first) return;
    try {
      const resp = await fetch(first.src);
      const blob = await resp.blob();
      await this.loadSourceBlob(blob, first.name, true);
    } catch (err) {
      alert(t('load_fail') + ': ' + (err instanceof Error ? err.message : String(err)));
    }
  }

  private async loadSourceBlob(blob: Blob, name: string, resetOps: boolean): Promise<void> {
    try {
      const info = await this.canvas.loadImage(blob, name);
      if (this.destroyed) return;

      this.session.blob = blob;
      this.session.name = name;
      this.hasImage = true;

      if (resetOps) {
        this.controller.reset();
      }

      this.dropWrap.classList.add('hidden');
      this.editorShell.classList.remove('hidden');
      this.zoomLabelSpan.textContent = `${Math.round(this.canvas.getZoom() * 100)}%`;
      this.syncImageInfo(info.width, info.height);
      this.syncControls();
    } catch (err) {
      alert(t('load_fail') + ': ' + (err instanceof Error ? err.message : String(err)));
    }
  }

  private syncImportButton(): void {
    const first = state.images[0];
    if (first) {
      this.importListBtn.textContent = t('mosaic_import_from_list', { name: first.name });
      this.importListBtn.classList.remove('hidden');
    } else {
      this.importListBtn.classList.add('hidden');
    }
  }

  private syncImageInfo(width?: number, height?: number): void {
    const source = this.canvas.getSource();
    const w = width ?? source?.width ?? 0;
    const h = height ?? source?.height ?? 0;
    if (w > 0 && h > 0) {
      this.imageInfoSpan.textContent = t('mosaic_image_info', {
        w: w.toLocaleString(),
        h: h.toLocaleString(),
        ops: this.controller.operations.length,
      });
    } else {
      this.imageInfoSpan.textContent = '';
    }
  }

  private syncControls(): void {
    const s = this.controller.toolSettings;
    const isEraser = s.tool === 'eraser';
    const isRectShape = !isEraser && s.shape === 'rect';

    // Toolbar buttons
    this.undoBtn.disabled = !this.controller.canUndo;
    this.redoBtn.disabled = !this.controller.canRedo;
    this.clearAllBtn.disabled = this.controller.operations.length === 0;
    this.syncImageInfo();

    // 3×2 tool buttons
    for (const [tool, btn] of this.toolButtons) {
      btn.classList.toggle('active', tool === s.tool);
    }

    // Shape toggle
    this.shapeRow.classList.toggle('hidden', isEraser);
    this.shapeSeg.sync(s.shape);

    // Tool-specific parameter sections
    this.blockSlider.el.classList.toggle('hidden', s.tool !== 'mosaic');
    this.blockSlider.input.value = String(s.mosaicBlockSize);
    this.blockSlider.badge.textContent = `${s.mosaicBlockSize}px`;

    this.blurSlider.el.classList.toggle('hidden', s.tool !== 'blur');
    this.blurSlider.input.value = String(s.blurRadius);
    this.blurSlider.badge.textContent = `${s.blurRadius}px`;

    this.lowPolySection.classList.toggle('hidden', s.tool !== 'low_poly');
    this.lowPolySlider.input.value = String(s.lowPolyCount);
    this.lowPolySlider.badge.textContent = String(s.lowPolyCount);
    this.fullLowPolyBtn.disabled = !this.hasImage;
    this.shuffleSeedBtn.disabled = !this.hasImage;

    this.highlightSection.classList.toggle('hidden', s.tool !== 'highlight');
    this.highlightModeSeg.sync(s.highlightMode);
    this.highlightStrengthSlider.input.value = String(s.highlightDimAlpha);
    this.highlightStrengthSlider.badge.textContent = `${Math.round((s.highlightDimAlpha / 255) * 100)}%`;

    this.solidSection.classList.toggle('hidden', s.tool !== 'solid');
    this.autoSampleCheckbox.checked = s.autoSampleColor;
    this.solidColorInput.value = s.solidColor;
    this.solidColorHex.textContent = s.solidColor.toUpperCase();

    this.eraserSection.classList.toggle('hidden', !isEraser);
    const disabledEraseTargets = this.controller.hasHighlightOps
      ? undefined
      : new Set<EraseTarget>(['highlight']);
    this.eraseTargetSeg.sync(s.eraseTarget, disabledEraseTargets);

    // Geometry sliders
    this.cornerSlider.el.classList.toggle('hidden', !isRectShape);
    this.cornerSlider.input.value = String(s.cornerRadiusRatio);
    this.cornerSlider.badge.textContent = `${Math.round((s.cornerRadiusRatio / MAX_CORNER_RADIUS_RATIO) * 100)}%`;

    this.brushSlider.el.classList.toggle('hidden', isRectShape);
    this.brushSlider.input.value = String(s.brushWidthRatio);
    this.brushSlider.badge.textContent = `${(s.brushWidthRatio * 100).toFixed(1)}%`;

    // Selection bar
    this.selectedBar.classList.toggle('hidden', this.controller.selectedRectOp === null);

    // Export button
    this.exportBtn.disabled = !this.hasImage || this.isExporting;
    this.exportBtn.classList.toggle('disabled', !this.hasImage || this.isExporting);
    this.exportBtn.textContent = this.isExporting ? t('mosaic_exporting') : t('mosaic_export_btn');
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (this.destroyed || !this.hasImage) return;

    const key = e.key;
    const mod = e.ctrlKey || e.metaKey;

    if (mod && !e.altKey) {
      const lower = key.toLowerCase();
      if (lower === 'z') {
        if (isTypingTarget(e.target)) return;
        e.preventDefault();
        if (e.shiftKey) {
          this.controller.redo();
        } else {
          this.controller.undo();
        }
        return;
      }
      if (lower === 'y') {
        if (isTypingTarget(e.target)) return;
        e.preventDefault();
        this.controller.redo();
        return;
      }
    }

    if (key === 'Delete' || key === 'Backspace') {
      if (isTypingTarget(e.target)) return;
      if (this.controller.selectedRectOp) {
        e.preventDefault();
        this.controller.deleteSelected();
      }
      return;
    }

    if (key === 'Escape') {
      if (this.controller.selectedRectOp) {
        e.preventDefault();
        this.controller.selectOp(null);
      }
    }
  }

  private async handleExport(): Promise<void> {
    if (this.isExporting) return;
    const source = this.canvas.getSource();
    if (!source) return;

    const validation = validateExportDimensions(source.width, source.height, this.exportFormat);
    if (!validation.valid) {
      alert(
        t('mosaic_export_dim_exceeded', {
          w: source.width,
          h: source.height,
          fmt: this.exportFormat.toUpperCase(),
          limit: validation.limit,
        }),
      );
      return;
    }

    this.isExporting = true;
    this.syncControls();

    try {
      const bitmap = await createImageBitmap(source.blob);
      try {
        const rendered = renderMosaic(bitmap, this.controller.operations, {
          createCanvas: createExportCanvas,
        });
        const outBlob = await canvasToBlob(rendered, this.exportFormat, this.exportQuality);
        const baseName = source.name.replace(/\.[^.]+$/, '') || 'image';
        const { extension } = getFormatDetails(this.exportFormat);
        triggerDownload(outBlob, `${baseName}_mosaic.${extension}`);
      } finally {
        bitmap.close();
      }
    } catch (err) {
      alert(t('mosaic_export_fail') + ': ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      this.isExporting = false;
      if (!this.destroyed) {
        this.syncControls();
      }
    }
  }
}

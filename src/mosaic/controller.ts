import {
  MAX_BLUR_RADIUS,
  MAX_BRUSH_WIDTH_RATIO,
  MAX_CORNER_RADIUS_RATIO,
  MAX_HIGHLIGHT_DIM_ALPHA,
  MAX_HISTORY,
  MAX_LOW_POLY_COUNT,
  MAX_MOSAIC_BLOCK,
  MIN_BLUR_RADIUS,
  MIN_BRUSH_WIDTH_RATIO,
  MIN_HIGHLIGHT_DIM_ALPHA,
  MIN_LOW_POLY_COUNT,
  MIN_MOSAIC_BLOCK,
  clamp,
  clampPoint,
  createDefaultToolSettings,
  generateOpId,
  getCurrentIntensity,
  isHighlightOperation,
  isRectValid,
  normalizeHexColor,
  normalizeRect,
  toolToEffect,
  type BrushOp,
  type EraseBrushOp,
  type EraseTarget,
  type FullLowPolyOp,
  type HighlightMode,
  type MosaicEffect,
  type MosaicOperation,
  type MosaicShape,
  type MosaicTool,
  type MosaicToolSettings,
  type NormalizedPoint,
  type NormalizedRect,
  type RectOp,
} from './models';

export type AutoSampleColorFn = (rect: NormalizedRect) => string;
export type MosaicControllerListener = () => void;

export interface CommitRectOptions {
  readonly autoSelect?: boolean;
}

export interface ResetOptions {
  readonly resetSettings?: boolean;
}

function intensityForEffect(effect: MosaicEffect, settings: MosaicToolSettings): number {
  switch (effect) {
    case 'mosaic':
      return settings.mosaicBlockSize;
    case 'blur':
      return settings.blurRadius;
    case 'low_poly':
      return settings.lowPolyCount;
    case 'highlight':
      return settings.highlightDimAlpha;
    case 'solid':
      return settings.mosaicBlockSize;
  }
}

function syncSettingsToRect(
  settings: MosaicToolSettings,
  rect: RectOp,
): MosaicToolSettings {
  return {
    ...settings,
    tool: rect.effect,
    shape: 'rect',
    cornerRadiusRatio: rect.cornerRadiusRatio,
    highlightMode: rect.highlightMode,
    solidColor: rect.solidColor,
    mosaicBlockSize: rect.effect === 'mosaic' ? rect.intensity : settings.mosaicBlockSize,
    blurRadius: rect.effect === 'blur' ? rect.intensity : settings.blurRadius,
    lowPolyCount: rect.effect === 'low_poly' ? rect.intensity : settings.lowPolyCount,
    highlightDimAlpha: rect.effect === 'highlight' ? rect.intensity : settings.highlightDimAlpha,
    lowPolySeed: rect.effect === 'low_poly' ? rect.seed : settings.lowPolySeed,
  };
}

function applySettingsToSelectedRect(
  rect: RectOp,
  settings: MosaicToolSettings,
  autoSampleFn?: AutoSampleColorFn,
): RectOp {
  const solidColor =
    rect.effect === 'solid' && settings.autoSampleColor && autoSampleFn
      ? normalizeHexColor(autoSampleFn(rect.rect), settings.solidColor)
      : settings.solidColor;

  const intensity =
    rect.effect === 'solid' ? rect.intensity : intensityForEffect(rect.effect, settings);

  return {
    ...rect,
    intensity,
    cornerRadiusRatio: settings.cornerRadiusRatio,
    highlightMode: settings.highlightMode,
    solidColor,
    seed: rect.effect === 'low_poly' ? settings.lowPolySeed : rect.seed,
  };
}

function buildUpdatedEffectRect(
  rect: RectOp,
  newEffect: MosaicEffect,
  settings: MosaicToolSettings,
  autoSampleFn?: AutoSampleColorFn,
): RectOp {
  const solidColor =
    newEffect === 'solid' && settings.autoSampleColor && autoSampleFn
      ? normalizeHexColor(autoSampleFn(rect.rect), settings.solidColor)
      : settings.solidColor;

  return {
    ...rect,
    effect: newEffect,
    intensity: intensityForEffect(newEffect, settings),
    solidColor,
    highlightMode: settings.highlightMode,
    seed: settings.lowPolySeed,
  };
}

function rectOpsEqual(a: RectOp, b: RectOp): boolean {
  return (
    a.id === b.id &&
    a.effect === b.effect &&
    a.rect.left === b.rect.left &&
    a.rect.top === b.rect.top &&
    a.rect.right === b.rect.right &&
    a.rect.bottom === b.rect.bottom &&
    a.intensity === b.intensity &&
    a.cornerRadiusRatio === b.cornerRadiusRatio &&
    a.highlightMode === b.highlightMode &&
    a.solidColor === b.solidColor &&
    a.seed === b.seed
  );
}

/**
 * Framework-agnostic Mosaic editor state machine aligned with Android MosaicViewModel.
 */
export class MosaicController {
  private _operations: MosaicOperation[] = [];
  private _undoStack: MosaicOperation[][] = [];
  private _redoStack: MosaicOperation[][] = [];
  private _selectedOpId: string | null = null;
  private _toolSettings: MosaicToolSettings;
  private readonly _listeners = new Set<MosaicControllerListener>();

  constructor(initialSettings?: Partial<MosaicToolSettings>) {
    this._toolSettings = createDefaultToolSettings(initialSettings);
  }

  get operations(): readonly MosaicOperation[] {
    return this._operations;
  }

  get undoStack(): readonly (readonly MosaicOperation[])[] {
    return this._undoStack;
  }

  get redoStack(): readonly (readonly MosaicOperation[])[] {
    return this._redoStack;
  }

  get selectedOpId(): string | null {
    return this._selectedOpId;
  }

  get toolSettings(): MosaicToolSettings {
    return this._toolSettings;
  }

  get canUndo(): boolean {
    return this._undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this._redoStack.length > 0;
  }

  get hasHighlightOps(): boolean {
    return this._operations.some(isHighlightOperation);
  }

  get hasFullLowPoly(): boolean {
    return this._operations.some(op => op.kind === 'full_low_poly');
  }

  get selectedRectOp(): RectOp | null {
    if (!this._selectedOpId) return null;
    const found = this._operations.find(op => op.id === this._selectedOpId);
    return found && found.kind === 'rect' ? found : null;
  }

  subscribe(fn: MosaicControllerListener): () => void {
    this._listeners.add(fn);
    return () => {
      this._listeners.delete(fn);
    };
  }

  commitRect(
    rect: NormalizedRect,
    autoSampleFn?: AutoSampleColorFn,
    options?: CommitRectOptions,
  ): RectOp | null {
    const norm = normalizeRect(rect);
    if (!isRectValid(norm)) return null;

    const settings = this._toolSettings;
    const effect = toolToEffect(settings.tool);
    if (!effect) return null;

    const solidColor =
      effect === 'solid' && settings.autoSampleColor && autoSampleFn
        ? normalizeHexColor(autoSampleFn(norm), settings.solidColor)
        : settings.solidColor;

    const op: RectOp = {
      kind: 'rect',
      id: generateOpId(),
      effect,
      rect: norm,
      intensity: getCurrentIntensity(settings),
      cornerRadiusRatio: settings.cornerRadiusRatio,
      highlightMode: settings.highlightMode,
      solidColor,
      seed: settings.lowPolySeed,
    };

    const nextSelected = options?.autoSelect ? op.id : null;
    this.commitOperations([...this._operations, op], nextSelected);
    return op;
  }

  commitBrush(
    points: readonly NormalizedPoint[],
    autoSampleFn?: AutoSampleColorFn,
  ): BrushOp | EraseBrushOp | null {
    if (points.length === 0) return null;
    const clampedPoints = points.map(clampPoint);
    const settings = this._toolSettings;

    if (settings.tool === 'eraser') {
      const target: EraseTarget = this.hasHighlightOps ? settings.eraseTarget : 'redaction';
      const op: EraseBrushOp = {
        kind: 'erase',
        id: generateOpId(),
        points: clampedPoints,
        brushWidthRatio: settings.brushWidthRatio,
        target,
      };
      this.commitOperations([...this._operations, op], null);
      return op;
    }

    const effect = toolToEffect(settings.tool);
    if (!effect) return null;

    let solidColor = settings.solidColor;
    if (effect === 'solid' && settings.autoSampleColor && autoSampleFn) {
      const first = clampedPoints[0];
      const pad = settings.brushWidthRatio * 0.6;
      const sampleRect = normalizeRect({
        left: first.x - pad,
        top: first.y - pad,
        right: first.x + pad,
        bottom: first.y + pad,
      });
      solidColor = normalizeHexColor(autoSampleFn(sampleRect), settings.solidColor);
    }

    const op: BrushOp = {
      kind: 'brush',
      id: generateOpId(),
      effect,
      points: clampedPoints,
      brushWidthRatio: settings.brushWidthRatio,
      intensity: getCurrentIntensity(settings),
      highlightMode: settings.highlightMode,
      solidColor,
      seed: settings.lowPolySeed,
    };
    this.commitOperations([...this._operations, op], null);
    return op;
  }

  applyFullLowPoly(): FullLowPolyOp {
    const op: FullLowPolyOp = {
      kind: 'full_low_poly',
      id: generateOpId(),
      pointCount: this._toolSettings.lowPolyCount,
      seed: this._toolSettings.lowPolySeed,
    };
    this.commitOperations([...this._operations, op], null);
    return op;
  }

  randomizeLowPolySeed(): number {
    const nextSeed = this._toolSettings.lowPolySeed + 1;
    const selectedRect = this.selectedRectOp;

    if (selectedRect && selectedRect.effect === 'low_poly') {
      const previousSnapshot = this._operations;
      this._toolSettings = { ...this._toolSettings, lowPolySeed: nextSeed };
      const updatedOp: RectOp = { ...selectedRect, seed: nextSeed };
      this.updateSelectedRect(updatedOp, true, previousSnapshot);
      return nextSeed;
    }

    this._toolSettings = { ...this._toolSettings, lowPolySeed: nextSeed };

    let lastFullIndex = -1;
    for (let i = this._operations.length - 1; i >= 0; i--) {
      if (this._operations[i].kind === 'full_low_poly') {
        lastFullIndex = i;
        break;
      }
    }

    if (lastFullIndex >= 0) {
      const existing = this._operations[lastFullIndex] as FullLowPolyOp;
      const updated = this._operations.slice();
      updated[lastFullIndex] = { ...existing, seed: nextSeed };
      this.commitOperations(updated, this._selectedOpId);
      return nextSeed;
    }

    this.notify();
    return nextSeed;
  }

  selectOp(id: string | null): void {
    if (id === null) {
      if (this._selectedOpId !== null) {
        this._selectedOpId = null;
        this.notify();
      }
      return;
    }

    const found = this._operations.find(op => op.id === id);
    if (!found || found.kind !== 'rect') return;

    this._selectedOpId = id;
    this._toolSettings = syncSettingsToRect(this._toolSettings, found);
    this.notify();
  }

  updateSelectedRect(
    op: RectOp,
    recordUndo: boolean,
    previousSnapshot?: readonly MosaicOperation[],
    autoSampleFn?: AutoSampleColorFn,
  ): void {
    const idx = this._operations.findIndex(existing => existing.id === op.id);
    if (idx < 0) return;

    const normalizedRect = normalizeRect(op.rect);
    let nextOp: RectOp = { ...op, rect: normalizedRect };
    if (
      recordUndo &&
      nextOp.effect === 'solid' &&
      this._toolSettings.autoSampleColor &&
      autoSampleFn
    ) {
      nextOp = {
        ...nextOp,
        solidColor: normalizeHexColor(autoSampleFn(normalizedRect), nextOp.solidColor),
      };
    }

    const updatedList = this._operations.slice();
    updatedList[idx] = nextOp;

    if (recordUndo) {
      const baseSnapshot = previousSnapshot ? previousSnapshot.slice() : this._operations;
      this.pushUndo(baseSnapshot);
      this._redoStack = [];
    }

    this._operations = updatedList;
    if (!this.hasHighlightOps && this._toolSettings.eraseTarget === 'highlight') {
      this._toolSettings = { ...this._toolSettings, eraseTarget: 'redaction' };
    }
    this.notify();
  }

  deleteSelected(): boolean {
    if (!this._selectedOpId) return false;
    const updated = this._operations.filter(op => op.id !== this._selectedOpId);
    if (updated.length === this._operations.length) return false;

    this.commitOperations(updated, null);
    return true;
  }

  undo(): boolean {
    if (this._undoStack.length === 0) return false;
    const previous = this._undoStack[this._undoStack.length - 1];
    this._undoStack = this._undoStack.slice(0, -1);
    this._redoStack = [...this._redoStack, this._operations];
    this._operations = previous;
    this._selectedOpId =
      this._selectedOpId && previous.some(op => op.id === this._selectedOpId)
        ? this._selectedOpId
        : null;
    if (!this.hasHighlightOps && this._toolSettings.eraseTarget === 'highlight') {
      this._toolSettings = { ...this._toolSettings, eraseTarget: 'redaction' };
    }
    this.notify();
    return true;
  }

  redo(): boolean {
    if (this._redoStack.length === 0) return false;
    const restored = this._redoStack[this._redoStack.length - 1];
    this.pushUndo(this._operations);
    this._redoStack = this._redoStack.slice(0, -1);
    this._operations = restored;
    this._selectedOpId =
      this._selectedOpId && restored.some(op => op.id === this._selectedOpId)
        ? this._selectedOpId
        : null;
    if (!this.hasHighlightOps && this._toolSettings.eraseTarget === 'highlight') {
      this._toolSettings = { ...this._toolSettings, eraseTarget: 'redaction' };
    }
    this.notify();
    return true;
  }

  clearAll(): void {
    if (this._operations.length === 0) return;
    this.commitOperations([], null);
  }

  reset(options?: ResetOptions): void {
    this._operations = [];
    this._undoStack = [];
    this._redoStack = [];
    this._selectedOpId = null;
    if (options?.resetSettings) {
      this._toolSettings = createDefaultToolSettings();
    } else if (this._toolSettings.eraseTarget === 'highlight') {
      this._toolSettings = { ...this._toolSettings, eraseTarget: 'redaction' };
    }
    this.notify();
  }

  setTool(tool: MosaicTool, autoSampleFn?: AutoSampleColorFn): void {
    const selectedRect = this.selectedRectOp;
    const newEffect = toolToEffect(tool);

    if (selectedRect && newEffect) {
      const updatedRect = buildUpdatedEffectRect(
        selectedRect,
        newEffect,
        this._toolSettings,
        autoSampleFn,
      );
      this._toolSettings = {
        ...this._toolSettings,
        tool,
        shape: 'rect',
      };
      this.updateSelectedRect(updatedRect, true);
      return;
    }

    if (tool === 'eraser') {
      const eraseTarget: EraseTarget = this.hasHighlightOps
        ? this._toolSettings.eraseTarget
        : 'redaction';
      this._selectedOpId = null;
      this._toolSettings = {
        ...this._toolSettings,
        tool,
        eraseTarget,
      };
      this.notify();
      return;
    }

    this._toolSettings = {
      ...this._toolSettings,
      tool,
    };
    this.notify();
  }

  setShape(shape: MosaicShape): void {
    this.updateToolSettings(s => ({ ...s, shape }));
  }

  setBlockSize(size: number): void {
    const clamped = Math.round(clamp(size, MIN_MOSAIC_BLOCK, MAX_MOSAIC_BLOCK));
    this.updateToolSettings(s => ({ ...s, mosaicBlockSize: clamped }));
  }

  setBlurRadius(radius: number): void {
    const clamped = Math.round(clamp(radius, MIN_BLUR_RADIUS, MAX_BLUR_RADIUS));
    this.updateToolSettings(s => ({ ...s, blurRadius: clamped }));
  }

  setLowPolyCount(count: number): void {
    const clamped = Math.round(clamp(count, MIN_LOW_POLY_COUNT, MAX_LOW_POLY_COUNT));
    this.updateToolSettings(s => ({ ...s, lowPolyCount: clamped }));
  }

  setCornerRadius(ratio: number): void {
    const clamped = clamp(ratio, 0, MAX_CORNER_RADIUS_RATIO);
    this.updateToolSettings(s => ({ ...s, cornerRadiusRatio: clamped }));
  }

  setBrushWidth(ratio: number): void {
    const clamped = clamp(ratio, MIN_BRUSH_WIDTH_RATIO, MAX_BRUSH_WIDTH_RATIO);
    this.updateToolSettings(s => ({ ...s, brushWidthRatio: clamped }));
  }

  setHighlightMode(mode: HighlightMode): void {
    this.updateToolSettings(s => ({ ...s, highlightMode: mode }));
  }

  setHighlightDimAlpha(alpha: number): void {
    const clamped = Math.round(clamp(alpha, MIN_HIGHLIGHT_DIM_ALPHA, MAX_HIGHLIGHT_DIM_ALPHA));
    this.updateToolSettings(s => ({ ...s, highlightDimAlpha: clamped }));
  }

  setSolidColor(color: string): void {
    const normalized = normalizeHexColor(color, this._toolSettings.solidColor);
    this.updateToolSettings(s => ({ ...s, solidColor: normalized }));
  }

  setAutoSample(enabled: boolean, autoSampleFn?: AutoSampleColorFn): void {
    this.updateToolSettings(s => ({ ...s, autoSampleColor: enabled }), autoSampleFn);
  }

  setEraseTarget(target: EraseTarget): void {
    const effectiveTarget: EraseTarget =
      target === 'highlight' && !this.hasHighlightOps ? 'redaction' : target;
    this.updateToolSettings(s => ({ ...s, eraseTarget: effectiveTarget }));
  }

  private updateToolSettings(
    transform: (current: MosaicToolSettings) => MosaicToolSettings,
    autoSampleFn?: AutoSampleColorFn,
  ): void {
    const previous = this._toolSettings;
    const updated = transform(previous);

    const highlightBackdropChanged =
      updated.highlightMode !== previous.highlightMode ||
      updated.highlightDimAlpha !== previous.highlightDimAlpha;

    let nextOperations = this._operations;

    // Android Plan B: sync all existing highlight ops globally whenever highlight mode/alpha changes.
    if (highlightBackdropChanged && this.hasHighlightOps) {
      let changed = false;
      const synced = nextOperations.map(op => {
        if (!isHighlightOperation(op)) return op;
        if (
          op.highlightMode === updated.highlightMode &&
          op.intensity === updated.highlightDimAlpha
        ) {
          return op;
        }
        changed = true;
        return {
          ...op,
          highlightMode: updated.highlightMode,
          intensity: updated.highlightDimAlpha,
        };
      });
      if (changed) {
        nextOperations = synced;
      }
    }

    const selectedRect = this.selectedRectOp;
    if (selectedRect) {
      const idx = nextOperations.findIndex(op => op.id === selectedRect.id);
      if (idx >= 0) {
        const currentSelected = nextOperations[idx] as RectOp;
        const syncedRect = applySettingsToSelectedRect(currentSelected, updated, autoSampleFn);
        if (!rectOpsEqual(syncedRect, currentSelected)) {
          const copy = nextOperations.slice();
          copy[idx] = syncedRect;
          nextOperations = copy;
        }
      }
    }

    this._toolSettings = updated;
    this._operations = nextOperations;
    this.notify();
  }

  private commitOperations(updated: MosaicOperation[], selectedOpId: string | null): void {
    this.pushUndo(this._operations);
    this._redoStack = [];
    this._operations = updated;
    this._selectedOpId = selectedOpId;
    if (!this.hasHighlightOps && this._toolSettings.eraseTarget === 'highlight') {
      this._toolSettings = { ...this._toolSettings, eraseTarget: 'redaction' };
    }
    this.notify();
  }

  private pushUndo(snapshot: MosaicOperation[]): void {
    const next = [...this._undoStack, snapshot];
    this._undoStack = next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
  }

  private notify(): void {
    for (const listener of this._listeners) {
      listener();
    }
  }
}

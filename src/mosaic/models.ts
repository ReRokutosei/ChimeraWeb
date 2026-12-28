export type MosaicEffect = 'mosaic' | 'blur' | 'low_poly' | 'highlight' | 'solid';

export type MosaicShape = 'rect' | 'brush';

export type MosaicTool = MosaicEffect | 'eraser';

export type HighlightMode = 'dim' | 'blur';

export type EraseTarget = 'redaction' | 'highlight';

export interface NormalizedPoint {
  readonly x: number;
  readonly y: number;
}

export interface NormalizedRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface RectOp {
  readonly kind: 'rect';
  readonly id: string;
  readonly effect: MosaicEffect;
  readonly rect: NormalizedRect;
  readonly intensity: number;
  readonly cornerRadiusRatio: number;
  readonly highlightMode: HighlightMode;
  readonly solidColor: string;
  readonly seed: number;
}

export interface BrushOp {
  readonly kind: 'brush';
  readonly id: string;
  readonly effect: MosaicEffect;
  readonly points: readonly NormalizedPoint[];
  readonly brushWidthRatio: number;
  readonly intensity: number;
  readonly highlightMode: HighlightMode;
  readonly solidColor: string;
  readonly seed: number;
}

export interface EraseBrushOp {
  readonly kind: 'erase';
  readonly id: string;
  readonly points: readonly NormalizedPoint[];
  readonly brushWidthRatio: number;
  readonly target: EraseTarget;
}

export interface FullLowPolyOp {
  readonly kind: 'full_low_poly';
  readonly id: string;
  readonly pointCount: number;
  readonly seed: number;
}

export type MosaicOperation = RectOp | BrushOp | EraseBrushOp | FullLowPolyOp;

export interface MosaicToolSettings {
  readonly tool: MosaicTool;
  readonly shape: MosaicShape;
  readonly mosaicBlockSize: number;
  readonly blurRadius: number;
  readonly lowPolyCount: number;
  readonly cornerRadiusRatio: number;
  readonly brushWidthRatio: number;
  readonly highlightMode: HighlightMode;
  readonly highlightDimAlpha: number;
  readonly solidColor: string;
  readonly autoSampleColor: boolean;
  readonly lowPolySeed: number;
  readonly eraseTarget: EraseTarget;
}

export const MIN_MOSAIC_BLOCK = 6;
export const MAX_MOSAIC_BLOCK = 64;
export const DEFAULT_MOSAIC_BLOCK = 20;

export const MIN_BLUR_RADIUS = 4;
export const MAX_BLUR_RADIUS = 60;
export const DEFAULT_BLUR_RADIUS = 24;

export const MIN_LOW_POLY_COUNT = 40;
export const MAX_LOW_POLY_COUNT = 1200;
export const DEFAULT_LOW_POLY_COUNT = 320;

export const MIN_HIGHLIGHT_DIM_ALPHA = 72;
export const MAX_HIGHLIGHT_DIM_ALPHA = 235;
export const DEFAULT_HIGHLIGHT_DIM_ALPHA = 165;

export const MIN_BRUSH_WIDTH_RATIO = 0.012;
export const MAX_BRUSH_WIDTH_RATIO = 0.14;
export const DEFAULT_BRUSH_WIDTH_RATIO = 0.045;

export const MAX_CORNER_RADIUS_RATIO = 0.45;
export const DEFAULT_SOLID_COLOR = '#000000';
export const DEFAULT_MIN_RECT_SIZE = 0.008;
export const MAX_HISTORY = 60;

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function clampPoint(point: NormalizedPoint): NormalizedPoint {
  return {
    x: clamp(point.x, 0, 1),
    y: clamp(point.y, 0, 1),
  };
}

export function normalizeRect(rect: NormalizedRect): NormalizedRect {
  return {
    left: clamp(Math.min(rect.left, rect.right), 0, 1),
    top: clamp(Math.min(rect.top, rect.bottom), 0, 1),
    right: clamp(Math.max(rect.left, rect.right), 0, 1),
    bottom: clamp(Math.max(rect.top, rect.bottom), 0, 1),
  };
}

export function isRectValid(rect: NormalizedRect, minSize = DEFAULT_MIN_RECT_SIZE): boolean {
  const norm = normalizeRect(rect);
  const width = Math.abs(norm.right - norm.left);
  const height = Math.abs(norm.bottom - norm.top);
  return width >= minSize && height >= minSize;
}

export function toolToEffect(tool: MosaicTool): MosaicEffect | null {
  switch (tool) {
    case 'mosaic':
    case 'blur':
    case 'low_poly':
    case 'highlight':
    case 'solid':
      return tool;
    case 'eraser':
      return null;
  }
}

export function getCurrentIntensity(settings: MosaicToolSettings): number {
  switch (settings.tool) {
    case 'mosaic':
      return settings.mosaicBlockSize;
    case 'blur':
      return settings.blurRadius;
    case 'low_poly':
      return settings.lowPolyCount;
    case 'highlight':
      return settings.highlightDimAlpha;
    case 'solid':
    case 'eraser':
      return settings.mosaicBlockSize;
  }
}

export function isHighlightOperation(op: MosaicOperation): op is RectOp | BrushOp {
  return (op.kind === 'rect' || op.kind === 'brush') && op.effect === 'highlight';
}

export function normalizeHexColor(color: string, fallback = DEFAULT_SOLID_COLOR): string {
  const trimmed = color.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(trimmed)) {
    return trimmed;
  }
  if (/^#[0-9a-f]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

export function createDefaultToolSettings(
  overrides?: Partial<MosaicToolSettings>,
): MosaicToolSettings {
  return {
    tool: 'mosaic',
    shape: 'rect',
    mosaicBlockSize: DEFAULT_MOSAIC_BLOCK,
    blurRadius: DEFAULT_BLUR_RADIUS,
    lowPolyCount: DEFAULT_LOW_POLY_COUNT,
    cornerRadiusRatio: 0,
    brushWidthRatio: DEFAULT_BRUSH_WIDTH_RATIO,
    highlightMode: 'dim',
    highlightDimAlpha: DEFAULT_HIGHLIGHT_DIM_ALPHA,
    solidColor: DEFAULT_SOLID_COLOR,
    autoSampleColor: true,
    lowPolySeed: 1,
    eraseTarget: 'redaction',
    ...overrides,
  };
}

let fallbackOpCounter = 0;

export function generateOpId(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  fallbackOpCounter += 1;
  return `op-${Date.now().toString(36)}-${fallbackOpCounter.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

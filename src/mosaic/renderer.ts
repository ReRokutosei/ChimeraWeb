import type { OutputFormat } from '../state';
import {
  applyPixelMosaic,
  generateLowPolyTriangles,
  mapHighlightBlurRadius,
  sampleBorderColorHex,
  stackBlur,
} from './algorithms';
import {
  MAX_CORNER_RADIUS_RATIO,
  clamp,
  isHighlightOperation,
  isRectValid,
  normalizeRect,
  type BrushOp,
  type EraseBrushOp,
  type FullLowPolyOp,
  type MosaicEffect,
  type MosaicOperation,
  type NormalizedPoint,
  type NormalizedRect,
  type RectOp,
} from './models';

export type CanvasLike = HTMLCanvasElement | OffscreenCanvas;
export type Canvas2DContextLike = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type CanvasFactory = (width: number, height: number) => CanvasLike;

export type MosaicRenderSource = CanvasImageSource & {
  readonly width: number;
  readonly height: number;
};

export interface RenderMosaicOptions {
  readonly cache?: MosaicRenderCache;
  readonly createCanvas?: CanvasFactory;
}

export type ExportDimensionValidation =
  | { readonly valid: true }
  | { readonly valid: false; readonly limit: number };

export const DEFAULT_RENDER_CACHE_MAX_BYTES = 48 * 1024 * 1024;
export const DEFAULT_RENDER_CACHE_MAX_ENTRIES = 10;
export const WEBP_MAX_DIMENSION = 16383;
export const JPEG_MAX_DIMENSION = 65535;

const REFERENCE_DIMENSION = 1080;
const MAX_LOW_POLY_WORKING_DIM = 900;
const MAX_BLUR_WORKING_DIM = 1440;
const MIN_LOW_POLY_REGION_PX = 24;
const SAMPLE_BORDER_MAX_DIM = 640;

interface CacheEntry {
  readonly canvas: CanvasLike;
  readonly bytes: number;
}

/**
 * Bounded LRU cache for precomputed Mosaic effect canvases.
 * Call clear() whenever the source image changes.
 */
export class MosaicRenderCache {
  private readonly maxEntries: number;
  private readonly maxBytes: number;
  private readonly entries = new Map<string, CacheEntry>();
  private currentBytes = 0;

  constructor(
    maxEntries = DEFAULT_RENDER_CACHE_MAX_ENTRIES,
    maxBytes = DEFAULT_RENDER_CACHE_MAX_BYTES,
  ) {
    this.maxEntries = Math.max(1, Math.trunc(maxEntries));
    this.maxBytes = Math.max(1, Math.trunc(maxBytes));
  }

  get size(): number {
    return this.entries.size;
  }

  get bytes(): number {
    return this.currentBytes;
  }

  get(key: string): CanvasLike | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    // Refresh LRU order.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.canvas;
  }

  put(key: string, canvas: CanvasLike): void {
    const bytes = Math.max(0, canvas.width * canvas.height * 4);
    const existing = this.entries.get(key);
    if (existing) {
      this.currentBytes = Math.max(0, this.currentBytes - existing.bytes);
      this.entries.delete(key);
    }
    this.entries.set(key, { canvas, bytes });
    this.currentBytes += bytes;
    this.trimToLimits(key);
  }

  clear(): void {
    this.entries.clear();
    this.currentBytes = 0;
  }

  private trimToLimits(protectedKey: string): void {
    for (const [key, entry] of this.entries) {
      if (this.entries.size <= this.maxEntries && this.currentBytes <= this.maxBytes) {
        break;
      }
      if (key === protectedKey) continue;
      this.entries.delete(key);
      this.currentBytes = Math.max(0, this.currentBytes - entry.bytes);
    }
  }
}

export function createDefaultCanvas(width: number, height: number): CanvasLike {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = safeW;
    canvas.height = safeH;
    return canvas;
  }
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(safeW, safeH);
  }
  throw new Error('No Canvas implementation available in this environment');
}

function get2DContext(canvas: CanvasLike): Canvas2DContextLike {
  const ctx = canvas.getContext('2d') as Canvas2DContextLike | null;
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas rendering context');
  }
  return ctx;
}

export function validateExportDimensions(
  width: number,
  height: number,
  format: OutputFormat,
): ExportDimensionValidation {
  if (format === 'webp' && (width > WEBP_MAX_DIMENSION || height > WEBP_MAX_DIMENSION)) {
    return { valid: false, limit: WEBP_MAX_DIMENSION };
  }
  if (format === 'jpeg' && (width > JPEG_MAX_DIMENSION || height > JPEG_MAX_DIMENSION)) {
    return { valid: false, limit: JPEG_MAX_DIMENSION };
  }
  return { valid: true };
}

/**
 * Samples the median outer border color around a normalized rect from a canvas/image source.
 */
export function sampleBorderColorFromSource(
  source: MosaicRenderSource,
  rect: NormalizedRect,
  createCanvas: CanvasFactory = createDefaultCanvas,
): string {
  const norm = normalizeRect(rect);
  const w = source.width;
  const h = source.height;
  if (w <= 0 || h <= 0) return '#000000';

  const l = clamp(Math.round(norm.left * w), 0, w - 1);
  const t = clamp(Math.round(norm.top * h), 0, h - 1);
  const r = clamp(Math.round(norm.right * w), l, w - 1);
  const b = clamp(Math.round(norm.bottom * h), t, h - 1);

  const sampleScale = Math.max(1, Math.trunc(Math.max(w, h) / SAMPLE_BORDER_MAX_DIM));
  const sw = Math.max(1, Math.trunc(w / sampleScale));
  const sh = Math.max(1, Math.trunc(h / sampleScale));

  const working = createCanvas(sw, sh);
  const ctx = get2DContext(working);
  ctx.drawImage(source, 0, 0, sw, sh);
  const imageData = ctx.getImageData(0, 0, sw, sh);

  return sampleBorderColorHex(
    imageData.data,
    sw,
    sh,
    Math.trunc(l / sampleScale),
    Math.trunc(t / sampleScale),
    Math.trunc(r / sampleScale),
    Math.trunc(b / sampleScale),
  );
}

/**
 * Renders a non-destructive MosaicOperation stack onto a source image/canvas using
 * Android-aligned two-layer separation:
 * - Redaction brush strokes + redaction erasers are composited on brushLayer.
 * - Highlight rects/strokes + highlight erasers are unioned on highlightMaskLayer, then a single
 *   global dim/blur backdrop is cut out once via destination-out to prevent compounding dim passes.
 */
export function renderMosaic(
  source: MosaicRenderSource,
  operations: readonly MosaicOperation[],
  options?: RenderMosaicOptions,
): CanvasLike {
  const factory = options?.createCanvas ?? createDefaultCanvas;
  const cache = options?.cache;
  const width = Math.max(1, Math.round(source.width));
  const height = Math.max(1, Math.round(source.height));

  const output = factory(width, height);
  const outputCtx = get2DContext(output);
  outputCtx.drawImage(source, 0, 0, width, height);

  if (operations.length === 0) {
    return output;
  }

  const scaleFactor = Math.min(width, height) / REFERENCE_DIMENSION;

  const hasRedactionBrushOps = operations.some(
    op => op.kind === 'brush' && op.effect !== 'highlight',
  );
  const highlightOps = operations.filter(isHighlightOperation);
  const hasHighlightOps = highlightOps.length > 0;

  const brushLayer = hasRedactionBrushOps ? factory(width, height) : null;
  const brushCtx = brushLayer ? get2DContext(brushLayer) : null;

  const highlightMaskLayer = hasHighlightOps ? factory(width, height) : null;
  const highlightMaskCtx = highlightMaskLayer ? get2DContext(highlightMaskLayer) : null;

  for (const op of operations) {
    switch (op.kind) {
      case 'full_low_poly':
        applyFullLowPolyOp(outputCtx, source, op, width, height, factory, cache);
        break;
      case 'rect':
        if (op.effect === 'highlight') {
          if (highlightMaskCtx) {
            drawRectHighlightMask(highlightMaskCtx, op, width, height);
          }
        } else {
          drawRectOp(outputCtx, source, op, width, height, scaleFactor, factory, cache);
        }
        break;
      case 'brush':
        if (op.effect === 'highlight') {
          if (highlightMaskCtx) {
            drawBrushHighlightMask(highlightMaskCtx, op, width, height);
          }
        } else if (brushCtx) {
          drawBrushOp(brushCtx, source, op, width, height, scaleFactor, factory, cache);
        }
        break;
      case 'erase': {
        const targetCtx = op.target === 'highlight' ? highlightMaskCtx : brushCtx;
        if (targetCtx) {
          eraseBrushOp(targetCtx, op, width, height);
        }
        break;
      }
    }
  }

  if (brushLayer) {
    outputCtx.drawImage(brushLayer, 0, 0);
  }

  if (highlightMaskLayer && highlightOps.length > 0) {
    drawUnifiedHighlightLayer(
      outputCtx,
      source,
      highlightOps,
      highlightMaskLayer,
      width,
      height,
      scaleFactor,
      factory,
      cache,
    );
  }

  return output;
}

function traceRoundedRectPath(
  ctx: Canvas2DContextLike,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = clamp(radius, 0, Math.min(width, height) / 2);
  ctx.beginPath();
  if (r <= 0) {
    ctx.rect(x, y, width, height);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function traceStrokePath(
  ctx: Canvas2DContextLike,
  points: readonly NormalizedPoint[],
  width: number,
  height: number,
): void {
  if (points.length === 0) return;
  const first = points[0];
  const fx = first.x * width;
  const fy = first.y * height;

  ctx.beginPath();
  if (points.length === 1) {
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + 0.1, fy + 0.1);
    return;
  }

  ctx.moveTo(fx, fy);
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const midX = (prev.x + curr.x) * 0.5 * width;
    const midY = (prev.y + curr.y) * 0.5 * height;
    ctx.quadraticCurveTo(prev.x * width, prev.y * height, midX, midY);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x * width, last.y * height);
}

function applyFullLowPolyOp(
  ctx: Canvas2DContextLike,
  source: MosaicRenderSource,
  op: FullLowPolyOp,
  width: number,
  height: number,
  factory: CanvasFactory,
  cache: MosaicRenderCache | undefined,
): void {
  const polyCanvas = getOrBuildLowPolyCanvas(
    source,
    op.pointCount,
    op.seed,
    `${width}x${height}:full_${op.pointCount}_${op.seed}`,
    factory,
    cache,
  );
  ctx.drawImage(polyCanvas, 0, 0, width, height);
}

function drawRectOp(
  ctx: Canvas2DContextLike,
  source: MosaicRenderSource,
  op: RectOp,
  width: number,
  height: number,
  scaleFactor: number,
  factory: CanvasFactory,
  cache: MosaicRenderCache | undefined,
): void {
  const norm = normalizeRect(op.rect);
  if (!isRectValid(norm, 0.002)) return;

  const x = norm.left * width;
  const y = norm.top * height;
  const rw = (norm.right - norm.left) * width;
  const rh = (norm.bottom - norm.top) * height;
  const cornerPx = Math.min(rw, rh) * clamp(op.cornerRadiusRatio, 0, MAX_CORNER_RADIUS_RATIO);

  if (op.effect === 'solid') {
    ctx.save();
    traceRoundedRectPath(ctx, x, y, rw, rh, cornerPx);
    ctx.fillStyle = op.solidColor;
    ctx.fill();
    ctx.restore();
    return;
  }

  const effectCanvas = getOrBuildEffectCanvas(
    source,
    op.effect,
    op.intensity,
    scaleFactor,
    op.seed,
    width,
    height,
    factory,
    cache,
  );
  if (!effectCanvas) return;

  ctx.save();
  traceRoundedRectPath(ctx, x, y, rw, rh, cornerPx);
  ctx.clip();
  ctx.drawImage(effectCanvas, 0, 0, width, height);
  ctx.restore();
}

function drawRectHighlightMask(
  maskCtx: Canvas2DContextLike,
  op: RectOp,
  width: number,
  height: number,
): void {
  const norm = normalizeRect(op.rect);
  if (!isRectValid(norm, 0.002)) return;

  const x = norm.left * width;
  const y = norm.top * height;
  const rw = (norm.right - norm.left) * width;
  const rh = (norm.bottom - norm.top) * height;
  const cornerPx = Math.min(rw, rh) * clamp(op.cornerRadiusRatio, 0, MAX_CORNER_RADIUS_RATIO);

  maskCtx.save();
  traceRoundedRectPath(maskCtx, x, y, rw, rh, cornerPx);
  maskCtx.fillStyle = '#ffffff';
  maskCtx.fill();
  maskCtx.restore();
}

function drawBrushHighlightMask(
  maskCtx: Canvas2DContextLike,
  op: BrushOp,
  width: number,
  height: number,
): void {
  if (op.points.length === 0) return;
  const strokePx = Math.max(6, Math.min(width, height) * op.brushWidthRatio);

  maskCtx.save();
  traceStrokePath(maskCtx, op.points, width, height);
  maskCtx.strokeStyle = '#ffffff';
  maskCtx.lineWidth = strokePx;
  maskCtx.lineCap = 'round';
  maskCtx.lineJoin = 'round';
  maskCtx.stroke();
  maskCtx.restore();
}

function drawBrushOp(
  brushCtx: Canvas2DContextLike,
  source: MosaicRenderSource,
  op: BrushOp,
  width: number,
  height: number,
  scaleFactor: number,
  factory: CanvasFactory,
  cache: MosaicRenderCache | undefined,
): void {
  if (op.points.length === 0) return;
  const strokePx = Math.max(6, Math.min(width, height) * op.brushWidthRatio);

  if (op.effect === 'solid') {
    brushCtx.save();
    traceStrokePath(brushCtx, op.points, width, height);
    brushCtx.strokeStyle = op.solidColor;
    brushCtx.lineWidth = strokePx;
    brushCtx.lineCap = 'round';
    brushCtx.lineJoin = 'round';
    brushCtx.stroke();
    brushCtx.restore();
    return;
  }

  const effectCanvas = getOrBuildEffectCanvas(
    source,
    op.effect,
    op.intensity,
    scaleFactor,
    op.seed,
    width,
    height,
    factory,
    cache,
  );
  if (!effectCanvas) return;

  const strokeLayer = factory(width, height);
  const strokeCtx = get2DContext(strokeLayer);
  traceStrokePath(strokeCtx, op.points, width, height);
  strokeCtx.strokeStyle = '#ffffff';
  strokeCtx.lineWidth = strokePx;
  strokeCtx.lineCap = 'round';
  strokeCtx.lineJoin = 'round';
  strokeCtx.stroke();

  strokeCtx.globalCompositeOperation = 'source-in';
  strokeCtx.drawImage(effectCanvas, 0, 0, width, height);
  strokeCtx.globalCompositeOperation = 'source-over';

  brushCtx.drawImage(strokeLayer, 0, 0);
}

function eraseBrushOp(
  targetCtx: Canvas2DContextLike,
  op: EraseBrushOp,
  width: number,
  height: number,
): void {
  if (op.points.length === 0) return;
  const strokePx = Math.max(6, Math.min(width, height) * op.brushWidthRatio);

  targetCtx.save();
  targetCtx.globalCompositeOperation = 'destination-out';
  traceStrokePath(targetCtx, op.points, width, height);
  targetCtx.strokeStyle = '#000000';
  targetCtx.lineWidth = strokePx;
  targetCtx.lineCap = 'round';
  targetCtx.lineJoin = 'round';
  targetCtx.stroke();
  targetCtx.restore();
}

function drawUnifiedHighlightLayer(
  outputCtx: Canvas2DContextLike,
  source: MosaicRenderSource,
  highlightOps: readonly (RectOp | BrushOp)[],
  maskLayer: CanvasLike,
  width: number,
  height: number,
  scaleFactor: number,
  factory: CanvasFactory,
  cache: MosaicRenderCache | undefined,
): void {
  const lastHighlight = highlightOps[highlightOps.length - 1];
  const backdropLayer = factory(width, height);
  const backdropCtx = get2DContext(backdropLayer);

  if (lastHighlight.highlightMode === 'dim') {
    const alpha = clamp(lastHighlight.intensity, 0, 255) / 255;
    backdropCtx.fillStyle = `rgba(0, 0, 0, ${alpha})`;
    backdropCtx.fillRect(0, 0, width, height);
  } else {
    const radius = mapHighlightBlurRadius(lastHighlight.intensity);
    const radiusPx = Math.max(3, Math.round(radius * scaleFactor));
    const blurred = getOrBuildBlurCanvas(
      source,
      radiusPx,
      `${width}x${height}:hl_blur_${radius}`,
      width,
      height,
      factory,
      cache,
    );
    backdropCtx.drawImage(blurred, 0, 0, width, height);
  }

  backdropCtx.save();
  backdropCtx.globalCompositeOperation = 'destination-out';
  backdropCtx.drawImage(maskLayer, 0, 0);
  backdropCtx.restore();

  outputCtx.drawImage(backdropLayer, 0, 0);
}

function getOrBuildEffectCanvas(
  source: MosaicRenderSource,
  effect: MosaicEffect,
  intensity: number,
  scaleFactor: number,
  seed: number,
  width: number,
  height: number,
  factory: CanvasFactory,
  cache: MosaicRenderCache | undefined,
): CanvasLike | null {
  switch (effect) {
    case 'mosaic': {
      const blockPx = Math.max(3, Math.round(intensity * scaleFactor));
      // Key intentionally omits seed for mosaic.
      return getOrBuildMosaicCanvas(
        source,
        blockPx,
        `${width}x${height}:mosaic_${intensity}`,
        width,
        height,
        factory,
        cache,
      );
    }
    case 'blur': {
      const radiusPx = Math.max(2, Math.round(intensity * scaleFactor));
      // Key intentionally omits seed for blur.
      return getOrBuildBlurCanvas(
        source,
        radiusPx,
        `${width}x${height}:blur_${intensity}`,
        width,
        height,
        factory,
        cache,
      );
    }
    case 'low_poly':
      return getOrBuildLowPolyCanvas(
        source,
        intensity,
        seed,
        `${width}x${height}:low_poly_${intensity}_${seed}`,
        factory,
        cache,
      );
    case 'highlight':
    case 'solid':
      return null;
  }
}

function getOrBuildMosaicCanvas(
  source: MosaicRenderSource,
  blockPx: number,
  cacheKey: string,
  width: number,
  height: number,
  factory: CanvasFactory,
  cache: MosaicRenderCache | undefined,
): CanvasLike {
  const cached = cache?.get(cacheKey);
  if (cached) return cached;

  const canvas = factory(width, height);
  const ctx = get2DContext(canvas);
  ctx.drawImage(source, 0, 0, width, height);
  const imageData = ctx.getImageData(0, 0, width, height);
  applyPixelMosaic(imageData.data, width, height, blockPx);
  ctx.putImageData(imageData, 0, 0);

  cache?.put(cacheKey, canvas);
  return canvas;
}

function getOrBuildBlurCanvas(
  source: MosaicRenderSource,
  radiusPx: number,
  cacheKey: string,
  width: number,
  height: number,
  factory: CanvasFactory,
  cache: MosaicRenderCache | undefined,
): CanvasLike {
  const cached = cache?.get(cacheKey);
  if (cached) return cached;

  const maxDim = Math.max(width, height);
  const downscale = maxDim > MAX_BLUR_WORKING_DIM ? maxDim / MAX_BLUR_WORKING_DIM : 1;
  const bw = Math.max(1, Math.round(width / downscale));
  const bh = Math.max(1, Math.round(height / downscale));
  const scaledRadius = clamp(Math.round(radiusPx / downscale), 1, 120);

  const canvas = factory(bw, bh);
  const ctx = get2DContext(canvas);
  ctx.drawImage(source, 0, 0, bw, bh);
  const imageData = ctx.getImageData(0, 0, bw, bh);
  stackBlur(imageData.data, bw, bh, scaledRadius);
  ctx.putImageData(imageData, 0, 0);

  cache?.put(cacheKey, canvas);
  return canvas;
}

function getOrBuildLowPolyCanvas(
  source: MosaicRenderSource,
  pointCount: number,
  seed: number,
  cacheKey: string,
  factory: CanvasFactory,
  cache: MosaicRenderCache | undefined,
): CanvasLike {
  const cached = cache?.get(cacheKey);
  if (cached) return cached;

  const w = Math.max(1, Math.round(source.width));
  const h = Math.max(1, Math.round(source.height));
  const maxDim = Math.max(w, h);
  const workingScale = maxDim > MAX_LOW_POLY_WORKING_DIM ? MAX_LOW_POLY_WORKING_DIM / maxDim : 1;
  const sw = Math.max(MIN_LOW_POLY_REGION_PX, Math.round(w * workingScale));
  const sh = Math.max(MIN_LOW_POLY_REGION_PX, Math.round(h * workingScale));

  const sampled = factory(sw, sh);
  const sampledCtx = get2DContext(sampled);
  sampledCtx.drawImage(source, 0, 0, sw, sh);
  const imageData = sampledCtx.getImageData(0, 0, sw, sh);
  const triangles = generateLowPolyTriangles(imageData.data, sw, sh, pointCount, seed);

  const output = factory(w, h);
  const outCtx = get2DContext(output);
  const scaleX = w / sw;
  const scaleY = h / sh;
  outCtx.lineWidth = 1;
  outCtx.lineJoin = 'round';

  for (const tri of triangles) {
    outCtx.beginPath();
    outCtx.moveTo(tri.x1 * scaleX, tri.y1 * scaleY);
    outCtx.lineTo(tri.x2 * scaleX, tri.y2 * scaleY);
    outCtx.lineTo(tri.x3 * scaleX, tri.y3 * scaleY);
    outCtx.closePath();
    outCtx.fillStyle = tri.fillStyle;
    outCtx.strokeStyle = tri.fillStyle;
    outCtx.fill();
    outCtx.stroke();
  }

  cache?.put(cacheKey, output);
  return output;
}

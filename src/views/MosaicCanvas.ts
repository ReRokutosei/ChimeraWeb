import { t } from '../i18n';
import type { AutoSampleColorFn, MosaicController } from '../mosaic/controller';
import {
  DEFAULT_MIN_RECT_SIZE,
  MAX_CORNER_RADIUS_RATIO,
  clamp,
  clampPoint,
  isRectValid,
  normalizeRect,
  type MosaicOperation,
  type NormalizedPoint,
  type NormalizedRect,
  type RectOp,
} from '../mosaic/models';
import {
  MosaicRenderCache,
  renderMosaic,
  sampleBorderColorFromSource,
  type CanvasLike,
} from '../mosaic/renderer';

const MAX_PREVIEW_DIM = 2048;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 5;
const VIEWPORT_PADDING = 16;
const HANDLE_RADIUS_PX = 6;
const HANDLE_HIT_RADIUS_PX = 14;
const BRUSH_MIN_STEP_NORM = 0.0025;
const MOVE_THRESHOLD_PX = 2;

type CornerHandle = 'nw' | 'ne' | 'sw' | 'se';

export interface MosaicSourceInfo {
  readonly blob: Blob;
  readonly name: string;
  readonly width: number;
  readonly height: number;
}

export interface MosaicCanvasOptions {
  readonly onZoomChange?: (zoom: number) => void;
}

interface ImageViewport {
  readonly viewW: number;
  readonly viewH: number;
  readonly baseScale: number;
  readonly drawW: number;
  readonly drawH: number;
  readonly left: number;
  readonly top: number;
}

type DragState =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'pan';
      readonly pointerId: number;
      readonly startClientX: number;
      readonly startClientY: number;
      readonly startPanX: number;
      readonly startPanY: number;
    }
  | {
      readonly kind: 'pinch';
      readonly startDist: number;
      readonly startZoom: number;
      readonly startMidX: number;
      readonly startMidY: number;
      readonly startPanX: number;
      readonly startPanY: number;
      readonly anchorNormX: number;
      readonly anchorNormY: number;
    }
  | {
      readonly kind: 'draw-rect';
      readonly pointerId: number;
      readonly startNorm: NormalizedPoint;
      draftRect: NormalizedRect | null;
    }
  | {
      readonly kind: 'move-rect';
      readonly pointerId: number;
      readonly opId: string;
      readonly startSnapshot: readonly MosaicOperation[];
      readonly origRect: NormalizedRect;
      readonly startNorm: NormalizedPoint;
      readonly startClientX: number;
      readonly startClientY: number;
      moved: boolean;
    }
  | {
      readonly kind: 'resize-rect';
      readonly pointerId: number;
      readonly opId: string;
      readonly handle: CornerHandle;
      readonly startSnapshot: readonly MosaicOperation[];
      readonly anchor: NormalizedPoint;
      resized: boolean;
    }
  | {
      readonly kind: 'draw-brush';
      readonly pointerId: number;
      readonly points: NormalizedPoint[];
    };

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    tag === 'BUTTON' ||
    target.isContentEditable
  );
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = clamp(r, 0, Math.min(w, h) / 2);
  ctx.beginPath();
  if (radius <= 0) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function traceSmoothPoints(
  ctx: CanvasRenderingContext2D,
  points: readonly NormalizedPoint[],
  vp: ImageViewport,
): void {
  if (points.length === 0) return;
  const firstX = vp.left + points[0].x * vp.drawW;
  const firstY = vp.top + points[0].y * vp.drawH;

  ctx.beginPath();
  if (points.length === 1) {
    ctx.moveTo(firstX, firstY);
    ctx.lineTo(firstX + 0.1, firstY + 0.1);
    return;
  }

  ctx.moveTo(firstX, firstY);
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const px = vp.left + prev.x * vp.drawW;
    const py = vp.top + prev.y * vp.drawH;
    const mx = vp.left + (prev.x + curr.x) * 0.5 * vp.drawW;
    const my = vp.top + (prev.y + curr.y) * 0.5 * vp.drawH;
    ctx.quadraticCurveTo(px, py, mx, my);
  }
  const last = points[points.length - 1];
  ctx.lineTo(vp.left + last.x * vp.drawW, vp.top + last.y * vp.drawH);
}

export class MosaicCanvas {
  readonly element: HTMLDivElement;

  private readonly controller: MosaicController;
  private readonly onZoomChange?: (zoom: number) => void;
  private readonly displayCanvas: HTMLCanvasElement;
  private readonly originalBadge: HTMLDivElement;
  private readonly renderCache = new MosaicRenderCache();

  private sourceBlob: Blob | null = null;
  private sourceName = '';
  private naturalWidth = 0;
  private naturalHeight = 0;

  private previewCanvas: HTMLCanvasElement | null = null;
  private renderedMosaic: CanvasLike | null = null;
  private lastRenderedOps: readonly MosaicOperation[] | null = null;
  private mosaicDirty = true;

  private zoom = 1;
  private panX = 0;
  private panY = 0;
  private isComparing = false;
  private spacePressed = false;
  private destroyed = false;

  private drag: DragState = { kind: 'none' };
  private readonly activePointers = new Map<number, { x: number; y: number }>();

  private rafId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private unsubscribeController: (() => void) | null = null;

  private readonly handleWindowKeyDown: (e: KeyboardEvent) => void;
  private readonly handleWindowKeyUp: (e: KeyboardEvent) => void;
  private readonly handleWindowBlur: () => void;
  private readonly handleWindowResize: () => void;

  readonly autoSampleFn: AutoSampleColorFn = (rect: NormalizedRect) => this.sampleBorderColor(rect);

  constructor(controller: MosaicController, options?: MosaicCanvasOptions) {
    this.controller = controller;
    this.onZoomChange = options?.onZoomChange;

    this.element = document.createElement('div');
    this.element.className = 'mosaic-canvas-viewport';

    this.displayCanvas = document.createElement('canvas');
    this.displayCanvas.className = 'mosaic-display-canvas';
    this.element.appendChild(this.displayCanvas);

    this.originalBadge = document.createElement('div');
    this.originalBadge.className = 'mosaic-original-badge hidden';
    this.originalBadge.textContent = t('mosaic_original_badge');
    this.element.appendChild(this.originalBadge);

    this.unsubscribeController = this.controller.subscribe(() => {
      if (this.controller.operations !== this.lastRenderedOps) {
        this.mosaicDirty = true;
      }
      this.scheduleDraw();
    });

    this.displayCanvas.addEventListener('pointerdown', this.onPointerDown);
    this.displayCanvas.addEventListener('pointermove', this.onPointerMove);
    this.displayCanvas.addEventListener('pointerup', this.onPointerUp);
    this.displayCanvas.addEventListener('pointercancel', this.onPointerCancel);
    this.displayCanvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.displayCanvas.addEventListener('contextmenu', this.onContextMenu);

    this.handleWindowKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isEditableElement(e.target)) {
        e.preventDefault();
        if (!this.spacePressed) {
          this.spacePressed = true;
          this.updateCursor(null);
        }
      }
    };
    this.handleWindowKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && this.spacePressed) {
        this.spacePressed = false;
        this.updateCursor(null);
      }
    };
    this.handleWindowBlur = () => {
      if (this.spacePressed) {
        this.spacePressed = false;
        this.updateCursor(null);
      }
    };
    this.handleWindowResize = () => {
      this.scheduleDraw();
    };

    window.addEventListener('keydown', this.handleWindowKeyDown);
    window.addEventListener('keyup', this.handleWindowKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.scheduleDraw();
      });
      this.resizeObserver.observe(this.element);
    } else {
      window.addEventListener('resize', this.handleWindowResize);
    }
  }

  async loadImage(blob: Blob, name: string): Promise<MosaicSourceInfo> {
    const bitmap = await createImageBitmap(blob);
    try {
      const origW = bitmap.width;
      const origH = bitmap.height;
      const maxDim = Math.max(origW, origH);
      const scale = maxDim > MAX_PREVIEW_DIM ? MAX_PREVIEW_DIM / maxDim : 1;
      const previewW = Math.max(1, Math.round(origW * scale));
      const previewH = Math.max(1, Math.round(origH * scale));

      const preview = document.createElement('canvas');
      preview.width = previewW;
      preview.height = previewH;
      const ctx = preview.getContext('2d');
      if (!ctx) {
        throw new Error('Failed to acquire preview canvas 2D context');
      }
      ctx.drawImage(bitmap, 0, 0, previewW, previewH);

      if (this.destroyed) {
        preview.width = 0;
        preview.height = 0;
        return { blob, name, width: origW, height: origH };
      }

      if (this.previewCanvas) {
        this.previewCanvas.width = 0;
        this.previewCanvas.height = 0;
      }

      this.sourceBlob = blob;
      this.sourceName = name;
      this.naturalWidth = origW;
      this.naturalHeight = origH;
      this.previewCanvas = preview;
      this.renderedMosaic = null;
      this.lastRenderedOps = null;
      this.mosaicDirty = true;
      this.renderCache.clear();
      this.drag = { kind: 'none' };
      this.activePointers.clear();
      this.resetView();

      return { blob, name, width: origW, height: origH };
    } finally {
      bitmap.close();
    }
  }

  getSource(): MosaicSourceInfo | null {
    if (!this.sourceBlob) return null;
    return {
      blob: this.sourceBlob,
      name: this.sourceName,
      width: this.naturalWidth,
      height: this.naturalHeight,
    };
  }

  sampleBorderColor(rect: NormalizedRect): string {
    if (!this.previewCanvas) return '#000000';
    return sampleBorderColorFromSource(this.previewCanvas, rect);
  }

  setComparing(active: boolean): void {
    if (this.isComparing === active) return;
    this.isComparing = active;
    this.originalBadge.classList.toggle('hidden', !active);
    this.scheduleDraw();
  }

  resetView(): void {
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.onZoomChange?.(this.zoom);
    this.scheduleDraw();
  }

  getZoom(): number {
    return this.zoom;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.unsubscribeController?.();
    this.unsubscribeController = null;

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    window.removeEventListener('keydown', this.handleWindowKeyDown);
    window.removeEventListener('keyup', this.handleWindowKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    window.removeEventListener('resize', this.handleWindowResize);

    this.displayCanvas.removeEventListener('pointerdown', this.onPointerDown);
    this.displayCanvas.removeEventListener('pointermove', this.onPointerMove);
    this.displayCanvas.removeEventListener('pointerup', this.onPointerUp);
    this.displayCanvas.removeEventListener('pointercancel', this.onPointerCancel);
    this.displayCanvas.removeEventListener('wheel', this.onWheel);
    this.displayCanvas.removeEventListener('contextmenu', this.onContextMenu);

    this.renderCache.clear();
    if (this.previewCanvas) {
      this.previewCanvas.width = 0;
      this.previewCanvas.height = 0;
      this.previewCanvas = null;
    }
    this.renderedMosaic = null;
    this.lastRenderedOps = null;
    this.sourceBlob = null;
    this.activePointers.clear();
    this.drag = { kind: 'none' };
  }

  private scheduleDraw(): void {
    if (this.destroyed || this.rafId !== null) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.draw();
    });
  }

  private computeViewport(): ImageViewport | null {
    if (!this.previewCanvas) return null;
    const viewW = this.element.clientWidth;
    const viewH = this.element.clientHeight;
    if (viewW <= 0 || viewH <= 0) return null;

    const imgW = this.previewCanvas.width;
    const imgH = this.previewCanvas.height;
    const availW = Math.max(1, viewW - VIEWPORT_PADDING * 2);
    const availH = Math.max(1, viewH - VIEWPORT_PADDING * 2);
    const baseScale = Math.min(availW / imgW, availH / imgH);

    const drawW = imgW * baseScale * this.zoom;
    const drawH = imgH * baseScale * this.zoom;
    const left = viewW / 2 + this.panX - drawW / 2;
    const top = viewH / 2 + this.panY - drawH / 2;

    return { viewW, viewH, baseScale, drawW, drawH, left, top };
  }

  private clientToCanvas(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.displayCanvas.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  }

  private canvasToNormalized(pt: { x: number; y: number }, vp: ImageViewport): NormalizedPoint {
    return {
      x: (pt.x - vp.left) / vp.drawW,
      y: (pt.y - vp.top) / vp.drawH,
    };
  }

  private getCornerPositions(rect: NormalizedRect, vp: ImageViewport): Record<CornerHandle, { x: number; y: number }> {
    const x1 = vp.left + rect.left * vp.drawW;
    const y1 = vp.top + rect.top * vp.drawH;
    const x2 = vp.left + rect.right * vp.drawW;
    const y2 = vp.top + rect.bottom * vp.drawH;
    return {
      nw: { x: x1, y: y1 },
      ne: { x: x2, y: y1 },
      sw: { x: x1, y: y2 },
      se: { x: x2, y: y2 },
    };
  }

  private hitTestSelectedHandle(pt: { x: number; y: number }, vp: ImageViewport): CornerHandle | null {
    const selected = this.controller.selectedRectOp;
    if (!selected) return null;
    const corners = this.getCornerPositions(selected.rect, vp);
    const order: CornerHandle[] = ['nw', 'ne', 'sw', 'se'];
    for (const key of order) {
      const c = corners[key];
      const dist = Math.hypot(pt.x - c.x, pt.y - c.y);
      if (dist <= HANDLE_HIT_RADIUS_PX) {
        return key;
      }
    }
    return null;
  }

  private hitTestRectOp(normPt: NormalizedPoint): RectOp | null {
    const ops = this.controller.operations;
    for (let i = ops.length - 1; i >= 0; i--) {
      const op = ops[i];
      if (op.kind !== 'rect') continue;
      if (
        normPt.x >= op.rect.left &&
        normPt.x <= op.rect.right &&
        normPt.y >= op.rect.top &&
        normPt.y <= op.rect.bottom
      ) {
        return op;
      }
    }
    return null;
  }

  private getAnchorForHandle(rect: NormalizedRect, handle: CornerHandle): NormalizedPoint {
    switch (handle) {
      case 'nw':
        return { x: rect.right, y: rect.bottom };
      case 'ne':
        return { x: rect.left, y: rect.bottom };
      case 'sw':
        return { x: rect.right, y: rect.top };
      case 'se':
        return { x: rect.left, y: rect.top };
    }
  }

  private isRectInteractionMode(): boolean {
    const settings = this.controller.toolSettings;
    return settings.tool !== 'eraser' && settings.shape === 'rect';
  }

  private updateCursor(canvasPt: { x: number; y: number } | null): void {
    if (this.drag.kind === 'pan' || this.drag.kind === 'pinch') {
      this.displayCanvas.style.cursor = 'grabbing';
      return;
    }
    if (this.spacePressed) {
      this.displayCanvas.style.cursor = 'grab';
      return;
    }
    if (this.drag.kind === 'move-rect') {
      this.displayCanvas.style.cursor = 'grabbing';
      return;
    }
    if (this.drag.kind === 'resize-rect') {
      const h = this.drag.handle;
      this.displayCanvas.style.cursor = h === 'nw' || h === 'se' ? 'nwse-resize' : 'nesw-resize';
      return;
    }
    if (canvasPt && this.isRectInteractionMode()) {
      const vp = this.computeViewport();
      if (vp) {
        const handle = this.hitTestSelectedHandle(canvasPt, vp);
        if (handle) {
          this.displayCanvas.style.cursor =
            handle === 'nw' || handle === 'se' ? 'nwse-resize' : 'nesw-resize';
          return;
        }
        const norm = this.canvasToNormalized(canvasPt, vp);
        if (this.hitTestRectOp(norm)) {
          this.displayCanvas.style.cursor = 'move';
          return;
        }
      }
    }
    this.displayCanvas.style.cursor = 'crosshair';
  }

  private readonly onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private readonly onWheel = (e: WheelEvent): void => {
    const vp = this.computeViewport();
    if (!vp) return;
    e.preventDefault();

    const pt = this.clientToCanvas(e.clientX, e.clientY);
    const normX = (pt.x - vp.left) / vp.drawW;
    const normY = (pt.y - vp.top) / vp.drawH;

    const factor = Math.exp(-e.deltaY * 0.0015);
    const nextZoom = clamp(this.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    if (nextZoom === this.zoom) return;

    const imgW = this.previewCanvas!.width;
    const imgH = this.previewCanvas!.height;
    const nextDrawW = imgW * vp.baseScale * nextZoom;
    const nextDrawH = imgH * vp.baseScale * nextZoom;

    this.zoom = nextZoom;
    this.panX = pt.x - vp.viewW / 2 + (0.5 - normX) * nextDrawW;
    this.panY = pt.y - vp.viewH / 2 + (0.5 - normY) * nextDrawH;

    this.onZoomChange?.(this.zoom);
    this.scheduleDraw();
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    const vp = this.computeViewport();
    if (!vp) return;

    const pt = this.clientToCanvas(e.clientX, e.clientY);
    this.activePointers.set(e.pointerId, pt);

    try {
      this.displayCanvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer capture support
    }

    // Two-pointer pinch-to-zoom & pan for touch devices
    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const dist = Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      this.drag = {
        kind: 'pinch',
        startDist: dist,
        startZoom: this.zoom,
        startMidX: midX,
        startMidY: midY,
        startPanX: this.panX,
        startPanY: this.panY,
        anchorNormX: (midX - vp.left) / vp.drawW,
        anchorNormY: (midY - vp.top) / vp.drawH,
      };
      this.updateCursor(pt);
      this.scheduleDraw();
      return;
    }

    if (this.activePointers.size > 2) {
      return;
    }

    // Middle mouse button OR Space + primary button -> Pan
    if (e.button === 1 || (this.spacePressed && e.button === 0)) {
      e.preventDefault();
      this.drag = {
        kind: 'pan',
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: this.panX,
        startPanY: this.panY,
      };
      this.updateCursor(pt);
      return;
    }

    if (e.button !== 0) return;

    const norm = this.canvasToNormalized(pt, vp);

    if (this.isRectInteractionMode()) {
      // 1. Corner handle resize on currently selected rect
      const selected = this.controller.selectedRectOp;
      if (selected) {
        const hitHandle = this.hitTestSelectedHandle(pt, vp);
        if (hitHandle) {
          this.drag = {
            kind: 'resize-rect',
            pointerId: e.pointerId,
            opId: selected.id,
            handle: hitHandle,
            startSnapshot: this.controller.operations.slice(),
            anchor: this.getAnchorForHandle(selected.rect, hitHandle),
            resized: false,
          };
          this.updateCursor(pt);
          return;
        }
      }

      // 2. Existing rect hit-test (later-drawn wins) -> select & move
      const hitRect = this.hitTestRectOp(norm);
      if (hitRect) {
        this.controller.selectOp(hitRect.id);
        this.drag = {
          kind: 'move-rect',
          pointerId: e.pointerId,
          opId: hitRect.id,
          startSnapshot: this.controller.operations.slice(),
          origRect: hitRect.rect,
          startNorm: norm,
          startClientX: e.clientX,
          startClientY: e.clientY,
          moved: false,
        };
        this.updateCursor(pt);
        return;
      }

      // 3. Blank space -> deselect & draw new rect
      this.controller.selectOp(null);
      const clampedStart = clampPoint(norm);
      this.drag = {
        kind: 'draw-rect',
        pointerId: e.pointerId,
        startNorm: clampedStart,
        draftRect: null,
      };
      this.scheduleDraw();
      return;
    }

    // Brush / Eraser mode
    this.controller.selectOp(null);
    this.drag = {
      kind: 'draw-brush',
      pointerId: e.pointerId,
      points: [clampPoint(norm)],
    };
    this.scheduleDraw();
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    const vp = this.computeViewport();
    if (!vp) return;
    const pt = this.clientToCanvas(e.clientX, e.clientY);

    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, pt);
    }

    if (this.drag.kind === 'none') {
      this.updateCursor(pt);
      return;
    }

    if (this.drag.kind === 'pinch' && this.activePointers.size >= 2) {
      const pts = Array.from(this.activePointers.values());
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const dist = Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const nextZoom = clamp(this.drag.startZoom * (dist / this.drag.startDist), MIN_ZOOM, MAX_ZOOM);

      const imgW = this.previewCanvas!.width;
      const imgH = this.previewCanvas!.height;
      const nextDrawW = imgW * vp.baseScale * nextZoom;
      const nextDrawH = imgH * vp.baseScale * nextZoom;

      this.zoom = nextZoom;
      this.panX = midX - vp.viewW / 2 + (0.5 - this.drag.anchorNormX) * nextDrawW;
      this.panY = midY - vp.viewH / 2 + (0.5 - this.drag.anchorNormY) * nextDrawH;
      this.onZoomChange?.(this.zoom);
      this.scheduleDraw();
      return;
    }

    if (this.drag.kind === 'pan' && e.pointerId === this.drag.pointerId) {
      this.panX = this.drag.startPanX + (e.clientX - this.drag.startClientX);
      this.panY = this.drag.startPanY + (e.clientY - this.drag.startClientY);
      this.scheduleDraw();
      return;
    }

    const norm = this.canvasToNormalized(pt, vp);

    if (this.drag.kind === 'draw-rect' && e.pointerId === this.drag.pointerId) {
      const cur = clampPoint(norm);
      this.drag.draftRect = normalizeRect({
        left: this.drag.startNorm.x,
        top: this.drag.startNorm.y,
        right: cur.x,
        bottom: cur.y,
      });
      this.scheduleDraw();
      return;
    }

    if (this.drag.kind === 'move-rect' && e.pointerId === this.drag.pointerId) {
      const distPx = Math.hypot(
        e.clientX - this.drag.startClientX,
        e.clientY - this.drag.startClientY,
      );
      if (!this.drag.moved && distPx < MOVE_THRESHOLD_PX) return;
      this.drag.moved = true;

      const selected = this.controller.selectedRectOp;
      if (!selected || selected.id !== this.drag.opId) return;

      const orig = this.drag.origRect;
      const rawDx = norm.x - this.drag.startNorm.x;
      const rawDy = norm.y - this.drag.startNorm.y;
      const dx = clamp(rawDx, -orig.left, 1 - orig.right);
      const dy = clamp(rawDy, -orig.top, 1 - orig.bottom);

      const shifted: NormalizedRect = {
        left: orig.left + dx,
        top: orig.top + dy,
        right: orig.right + dx,
        bottom: orig.bottom + dy,
      };
      this.controller.updateSelectedRect({ ...selected, rect: shifted }, false);
      return;
    }

    if (this.drag.kind === 'resize-rect' && e.pointerId === this.drag.pointerId) {
      const selected = this.controller.selectedRectOp;
      if (!selected || selected.id !== this.drag.opId) return;

      const cur = clampPoint(norm);
      let nextX = cur.x;
      let nextY = cur.y;
      const ax = this.drag.anchor.x;
      const ay = this.drag.anchor.y;

      if (Math.abs(nextX - ax) < DEFAULT_MIN_RECT_SIZE) {
        const signX = nextX >= ax ? 1 : -1;
        nextX = clamp(ax + signX * DEFAULT_MIN_RECT_SIZE, 0, 1);
        if (Math.abs(nextX - ax) < DEFAULT_MIN_RECT_SIZE) {
          nextX = clamp(ax - signX * DEFAULT_MIN_RECT_SIZE, 0, 1);
        }
      }
      if (Math.abs(nextY - ay) < DEFAULT_MIN_RECT_SIZE) {
        const signY = nextY >= ay ? 1 : -1;
        nextY = clamp(ay + signY * DEFAULT_MIN_RECT_SIZE, 0, 1);
        if (Math.abs(nextY - ay) < DEFAULT_MIN_RECT_SIZE) {
          nextY = clamp(ay - signY * DEFAULT_MIN_RECT_SIZE, 0, 1);
        }
      }

      const nextRect = normalizeRect({
        left: ax,
        top: ay,
        right: nextX,
        bottom: nextY,
      });
      this.drag.resized = true;
      this.controller.updateSelectedRect({ ...selected, rect: nextRect }, false);
      return;
    }

    if (this.drag.kind === 'draw-brush' && e.pointerId === this.drag.pointerId) {
      const cur = clampPoint(norm);
      const prev = this.drag.points[this.drag.points.length - 1];
      if (!prev || Math.hypot(cur.x - prev.x, cur.y - prev.y) >= BRUSH_MIN_STEP_NORM) {
        this.drag.points.push(cur);
        this.scheduleDraw();
      }
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    try {
      if (this.displayCanvas.hasPointerCapture(e.pointerId)) {
        this.displayCanvas.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    const currentDrag = this.drag;

    if (currentDrag.kind === 'pinch') {
      if (this.activePointers.size < 2) {
        this.drag = { kind: 'none' };
      }
      this.updateCursor(null);
      return;
    }

    if (currentDrag.kind === 'pan' && e.pointerId === currentDrag.pointerId) {
      this.drag = { kind: 'none' };
      this.updateCursor(this.clientToCanvas(e.clientX, e.clientY));
      return;
    }

    if (currentDrag.kind === 'draw-rect' && e.pointerId === currentDrag.pointerId) {
      this.drag = { kind: 'none' };
      if (currentDrag.draftRect && isRectValid(currentDrag.draftRect)) {
        this.controller.commitRect(currentDrag.draftRect, this.autoSampleFn);
      }
      this.scheduleDraw();
      this.updateCursor(this.clientToCanvas(e.clientX, e.clientY));
      return;
    }

    if (currentDrag.kind === 'move-rect' && e.pointerId === currentDrag.pointerId) {
      this.drag = { kind: 'none' };
      if (currentDrag.moved) {
        const selected = this.controller.selectedRectOp;
        if (selected && selected.id === currentDrag.opId) {
          this.controller.updateSelectedRect(
            selected,
            true,
            currentDrag.startSnapshot,
            this.autoSampleFn,
          );
        }
      }
      this.updateCursor(this.clientToCanvas(e.clientX, e.clientY));
      return;
    }

    if (currentDrag.kind === 'resize-rect' && e.pointerId === currentDrag.pointerId) {
      this.drag = { kind: 'none' };
      if (currentDrag.resized) {
        const selected = this.controller.selectedRectOp;
        if (selected && selected.id === currentDrag.opId) {
          this.controller.updateSelectedRect(
            selected,
            true,
            currentDrag.startSnapshot,
            this.autoSampleFn,
          );
        }
      }
      this.updateCursor(this.clientToCanvas(e.clientX, e.clientY));
      return;
    }

    if (currentDrag.kind === 'draw-brush' && e.pointerId === currentDrag.pointerId) {
      this.drag = { kind: 'none' };
      if (currentDrag.points.length > 0) {
        this.controller.commitBrush(currentDrag.points, this.autoSampleFn);
      }
      this.scheduleDraw();
      this.updateCursor(this.clientToCanvas(e.clientX, e.clientY));
    }
  };

  private readonly onPointerCancel = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    const currentDrag = this.drag;
    if (
      (currentDrag.kind === 'move-rect' && currentDrag.moved) ||
      (currentDrag.kind === 'resize-rect' && currentDrag.resized)
    ) {
      // Restore original rect on pointer cancel
      const origOp = currentDrag.startSnapshot.find(op => op.id === currentDrag.opId);
      if (origOp && origOp.kind === 'rect') {
        this.controller.updateSelectedRect(origOp, false);
      }
    }
    this.drag = { kind: 'none' };
    this.scheduleDraw();
  };

  private draw(): void {
    if (this.destroyed) return;
    const vp = this.computeViewport();
    if (!vp || !this.previewCanvas) return;

    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const pixelW = Math.max(1, Math.round(vp.viewW * dpr));
    const pixelH = Math.max(1, Math.round(vp.viewH * dpr));
    if (this.displayCanvas.width !== pixelW || this.displayCanvas.height !== pixelH) {
      this.displayCanvas.width = pixelW;
      this.displayCanvas.height = pixelH;
    }

    const ctx = this.displayCanvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, vp.viewW, vp.viewH);

    // Ensure mosaic preview is up to date when not comparing original
    if (!this.isComparing && (this.mosaicDirty || !this.renderedMosaic)) {
      this.renderedMosaic = renderMosaic(this.previewCanvas, this.controller.operations, {
        cache: this.renderCache,
      });
      this.lastRenderedOps = this.controller.operations;
      this.mosaicDirty = false;
    }

    const imageToDraw: CanvasImageSource =
      this.isComparing || !this.renderedMosaic ? this.previewCanvas : this.renderedMosaic;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(imageToDraw, vp.left, vp.top, vp.drawW, vp.drawH);

    // Subtle crisp frame around image
    ctx.strokeStyle = 'rgba(128, 128, 128, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(vp.left - 0.5, vp.top - 0.5, vp.drawW + 1, vp.drawH + 1);

    if (!this.isComparing) {
      this.drawDraftOverlay(ctx, vp);
      this.drawSelectionOverlay(ctx, vp);
    }

    ctx.restore();
  }

  private drawDraftOverlay(ctx: CanvasRenderingContext2D, vp: ImageViewport): void {
    const settings = this.controller.toolSettings;

    if (this.drag.kind === 'draw-rect' && this.drag.draftRect) {
      const r = this.drag.draftRect;
      const x = vp.left + r.left * vp.drawW;
      const y = vp.top + r.top * vp.drawH;
      const w = (r.right - r.left) * vp.drawW;
      const h = (r.bottom - r.top) * vp.drawH;
      const cornerPx = Math.min(w, h) * clamp(settings.cornerRadiusRatio, 0, MAX_CORNER_RADIUS_RATIO);

      ctx.save();
      traceRoundedRect(ctx, x, y, w, h, cornerPx);
      ctx.fillStyle =
        settings.tool === 'highlight'
          ? 'rgba(255, 214, 10, 0.16)'
          : 'rgba(10, 132, 255, 0.14)';
      ctx.fill();

      // White outer dash + primary inner dash for visibility on any background
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.stroke();

      ctx.lineWidth = 1.5;
      ctx.strokeStyle = settings.tool === 'highlight' ? '#f5a623' : '#0a84ff';
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (this.drag.kind === 'draw-brush' && this.drag.points.length > 0) {
      const strokePx = Math.max(6, Math.min(vp.drawW, vp.drawH) * settings.brushWidthRatio);

      ctx.save();
      ctx.beginPath();
      ctx.rect(vp.left, vp.top, vp.drawW, vp.drawH);
      ctx.clip();

      traceSmoothPoints(ctx, this.drag.points, vp);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = strokePx;

      if (settings.tool === 'eraser') {
        ctx.strokeStyle = 'rgba(255, 59, 48, 0.42)';
      } else if (settings.tool === 'highlight') {
        ctx.strokeStyle = 'rgba(255, 214, 10, 0.45)';
      } else if (settings.tool === 'solid' && !settings.autoSampleColor) {
        ctx.globalAlpha = 0.65;
        ctx.strokeStyle = settings.solidColor;
      } else {
        ctx.strokeStyle = 'rgba(10, 132, 255, 0.42)';
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawSelectionOverlay(ctx: CanvasRenderingContext2D, vp: ImageViewport): void {
    const selected = this.controller.selectedRectOp;
    if (!selected) return;

    const r = selected.rect;
    const x = vp.left + r.left * vp.drawW;
    const y = vp.top + r.top * vp.drawH;
    const w = (r.right - r.left) * vp.drawW;
    const h = (r.bottom - r.top) * vp.drawH;
    const cornerPx = Math.min(w, h) * clamp(selected.cornerRadiusRatio, 0, MAX_CORNER_RADIUS_RATIO);

    ctx.save();

    // Outer white halo for contrast
    traceRoundedRect(ctx, x, y, w, h, cornerPx);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    // Primary selection border
    ctx.strokeStyle = '#0a84ff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 4 Corner handles
    const corners = this.getCornerPositions(r, vp);
    const handles: CornerHandle[] = ['nw', 'ne', 'sw', 'se'];
    for (const key of handles) {
      const c = corners[key];
      ctx.beginPath();
      ctx.arc(c.x, c.y, HANDLE_RADIUS_PX, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#0a84ff';
      ctx.stroke();
    }

    ctx.restore();
  }
}

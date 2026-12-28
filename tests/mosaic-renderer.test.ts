import { describe, expect, it, vi } from 'vitest';
import {
  JPEG_MAX_DIMENSION,
  MosaicRenderCache,
  WEBP_MAX_DIMENSION,
  renderMosaic,
  validateExportDimensions,
  type CanvasFactory,
  type CanvasLike,
  type MosaicRenderSource,
} from '../src/mosaic/renderer';
import type { MosaicOperation } from '../src/mosaic/models';

interface RecordedCall {
  readonly op: string;
  readonly gco: string;
  readonly fillStyle?: string;
}

class MockCanvas {
  readonly width: number;
  readonly height: number;
  readonly calls: RecordedCall[] = [];
  readonly ctx: Record<string, unknown>;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    const calls = this.calls;
    const state = {
      globalCompositeOperation: 'source-over',
      fillStyle: '#000000',
      strokeStyle: '#000000',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
    };
    const savedStack: Array<typeof state> = [];

    this.ctx = {
      get globalCompositeOperation() {
        return state.globalCompositeOperation;
      },
      set globalCompositeOperation(v: string) {
        state.globalCompositeOperation = v;
      },
      get fillStyle() {
        return state.fillStyle;
      },
      set fillStyle(v: string) {
        state.fillStyle = v;
      },
      get strokeStyle() {
        return state.strokeStyle;
      },
      set strokeStyle(v: string) {
        state.strokeStyle = v;
      },
      get lineWidth() {
        return state.lineWidth;
      },
      set lineWidth(v: number) {
        state.lineWidth = v;
      },
      get lineCap() {
        return state.lineCap;
      },
      set lineCap(v: string) {
        state.lineCap = v;
      },
      get lineJoin() {
        return state.lineJoin;
      },
      set lineJoin(v: string) {
        state.lineJoin = v;
      },
      save: () => {
        savedStack.push({ ...state });
      },
      restore: () => {
        const prev = savedStack.pop();
        if (prev) Object.assign(state, prev);
      },
      beginPath: () => {},
      closePath: () => {},
      rect: () => {},
      moveTo: () => {},
      lineTo: () => {},
      quadraticCurveTo: () => {},
      clip: () => {
        calls.push({ op: 'clip', gco: state.globalCompositeOperation });
      },
      fill: () => {
        calls.push({ op: 'fill', gco: state.globalCompositeOperation, fillStyle: state.fillStyle });
      },
      fillRect: () => {
        calls.push({
          op: 'fillRect',
          gco: state.globalCompositeOperation,
          fillStyle: state.fillStyle,
        });
      },
      stroke: () => {
        calls.push({ op: 'stroke', gco: state.globalCompositeOperation });
      },
      drawImage: () => {
        calls.push({ op: 'drawImage', gco: state.globalCompositeOperation });
      },
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        width: w,
        height: h,
        data: new Uint8ClampedArray(w * h * 4).fill(128),
      }),
      putImageData: () => {
        calls.push({ op: 'putImageData', gco: state.globalCompositeOperation });
      },
    };
  }

  getContext(): Record<string, unknown> {
    return this.ctx;
  }
}

describe('mosaic renderer & cache', () => {
  it('MosaicRenderCache enforces LRU entry count and byte limits', () => {
    // 10x10 RGBA = 400 bytes per canvas
    const cache = new MosaicRenderCache(3, 900);
    const make = (w = 10, h = 10): CanvasLike => new MockCanvas(w, h) as unknown as CanvasLike;

    const c1 = make();
    const c2 = make();
    const c3 = make();

    cache.put('k1', c1); // 400 bytes
    cache.put('k2', c2); // 800 bytes
    // Touch k1 so k2 becomes least-recently-used
    expect(cache.get('k1')).toBe(c1);

    cache.put('k3', c3); // 1200 > 900 => evicts k2, keeps k1 & k3 (800 bytes)
    expect(cache.get('k2')).toBeUndefined();
    expect(cache.get('k1')).toBe(c1);
    expect(cache.get('k3')).toBe(c3);
    expect(cache.bytes).toBe(800);
    expect(cache.size).toBe(2);

    cache.clear();
    expect(cache.size).toBe(0);
    expect(cache.bytes).toBe(0);
  });

  it('reuses cached mosaic/blur layers regardless of seed, while keying low_poly by seed', () => {
    const created: MockCanvas[] = [];
    const factory: CanvasFactory = vi.fn((w, h) => {
      const c = new MockCanvas(w, h);
      created.push(c);
      return c as unknown as CanvasLike;
    });
    const source = new MockCanvas(100, 100) as unknown as MosaicRenderSource;
    const cache = new MosaicRenderCache();

    const ops: MosaicOperation[] = [
      {
        kind: 'rect',
        id: 'm1',
        effect: 'mosaic',
        rect: { left: 0.1, top: 0.1, right: 0.4, bottom: 0.4 },
        intensity: 20,
        cornerRadiusRatio: 0,
        highlightMode: 'dim',
        solidColor: '#000000',
        seed: 1,
      },
      {
        kind: 'rect',
        id: 'm2',
        effect: 'mosaic',
        rect: { left: 0.5, top: 0.5, right: 0.8, bottom: 0.8 },
        intensity: 20,
        cornerRadiusRatio: 0,
        highlightMode: 'dim',
        solidColor: '#000000',
        seed: 99,
      },
      {
        kind: 'rect',
        id: 'lp1',
        effect: 'low_poly',
        rect: { left: 0.1, top: 0.5, right: 0.4, bottom: 0.8 },
        intensity: 40,
        cornerRadiusRatio: 0,
        highlightMode: 'dim',
        solidColor: '#000000',
        seed: 1,
      },
      {
        kind: 'rect',
        id: 'lp2',
        effect: 'low_poly',
        rect: { left: 0.5, top: 0.1, right: 0.8, bottom: 0.4 },
        intensity: 40,
        cornerRadiusRatio: 0,
        highlightMode: 'dim',
        solidColor: '#000000',
        seed: 2,
      },
    ];

    renderMosaic(source, ops, { cache, createCanvas: factory });

    // Cache should contain 1 mosaic entry (shared by m1 & m2) + 2 distinct low_poly entries
    expect(cache.size).toBe(3);
  });

  it('applies highlight dim backdrop exactly once for multiple highlight ops with destination-out cutout', () => {
    const created: MockCanvas[] = [];
    const factory: CanvasFactory = (w, h) => {
      const c = new MockCanvas(w, h);
      created.push(c);
      return c as unknown as CanvasLike;
    };
    const source = new MockCanvas(200, 200) as unknown as MosaicRenderSource;

    const ops: MosaicOperation[] = [
      {
        kind: 'rect',
        id: 'h1',
        effect: 'highlight',
        rect: { left: 0.1, top: 0.1, right: 0.4, bottom: 0.4 },
        intensity: 165,
        cornerRadiusRatio: 0.1,
        highlightMode: 'dim',
        solidColor: '#000000',
        seed: 1,
      },
      {
        kind: 'rect',
        id: 'h2',
        effect: 'highlight',
        rect: { left: 0.5, top: 0.5, right: 0.9, bottom: 0.9 },
        intensity: 165,
        cornerRadiusRatio: 0,
        highlightMode: 'dim',
        solidColor: '#000000',
        seed: 1,
      },
      {
        kind: 'erase',
        id: 'e1',
        points: [{ x: 0.2, y: 0.2 }],
        brushWidthRatio: 0.05,
        target: 'highlight',
      },
    ];

    renderMosaic(source, ops, { createCanvas: factory });

    // created[0] = output, created[1] = highlightMaskLayer, created[2] = backdropLayer
    expect(created).toHaveLength(3);
    const maskLayer = created[1];
    const backdropLayer = created[2];

    // Both highlight rects fill white on mask layer, then highlight eraser punches destination-out
    expect(maskLayer.calls.filter(c => c.op === 'fill' && c.fillStyle === '#ffffff')).toHaveLength(2);
    expect(maskLayer.calls.filter(c => c.op === 'stroke' && c.gco === 'destination-out')).toHaveLength(1);

    // Backdrop layer fills dim overlay ONCE and cuts out mask layer ONCE
    expect(backdropLayer.calls.filter(c => c.op === 'fillRect')).toHaveLength(1);
    expect(
      backdropLayer.calls.filter(c => c.op === 'drawImage' && c.gco === 'destination-out'),
    ).toHaveLength(1);
  });

  it('validates export dimensions for WEBP, JPEG, and PNG', () => {
    expect(validateExportDimensions(WEBP_MAX_DIMENSION, 1000, 'webp')).toEqual({ valid: true });
    expect(validateExportDimensions(WEBP_MAX_DIMENSION + 1, 1000, 'webp')).toEqual({
      valid: false,
      limit: WEBP_MAX_DIMENSION,
    });
    expect(validateExportDimensions(1000, WEBP_MAX_DIMENSION + 1, 'webp')).toEqual({
      valid: false,
      limit: WEBP_MAX_DIMENSION,
    });

    expect(validateExportDimensions(JPEG_MAX_DIMENSION, 1000, 'jpeg')).toEqual({ valid: true });
    expect(validateExportDimensions(1000, JPEG_MAX_DIMENSION + 1, 'jpeg')).toEqual({
      valid: false,
      limit: JPEG_MAX_DIMENSION,
    });

    expect(validateExportDimensions(100_000, 100_000, 'png')).toEqual({ valid: true });
  });
});

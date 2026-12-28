import { describe, expect, it } from 'vitest';
import {
  MAX_HIGHLIGHT_BLUR_RADIUS,
  MIN_HIGHLIGHT_BLUR_RADIUS,
  applyPixelMosaic,
  generateLowPolyTriangles,
  mapHighlightBlurRadius,
  sampleBorderColorHex,
  stackBlur,
} from '../src/mosaic/algorithms';
import {
  DEFAULT_BLUR_RADIUS,
  DEFAULT_BRUSH_WIDTH_RATIO,
  DEFAULT_HIGHLIGHT_DIM_ALPHA,
  DEFAULT_LOW_POLY_COUNT,
  DEFAULT_MOSAIC_BLOCK,
  MAX_HIGHLIGHT_DIM_ALPHA,
  MIN_HIGHLIGHT_DIM_ALPHA,
  clampPoint,
  createDefaultToolSettings,
  generateOpId,
  getCurrentIntensity,
  isRectValid,
  normalizeHexColor,
  normalizeRect,
  toolToEffect,
} from '../src/mosaic/models';

function makeRgba(
  width: number,
  height: number,
  fill: (x: number, y: number) => [number, number, number, number],
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = fill(x, y);
      const off = (y * width + x) * 4;
      buf[off] = r;
      buf[off + 1] = g;
      buf[off + 2] = b;
      buf[off + 3] = a;
    }
  }
  return buf;
}

function getPixel(
  rgba: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
): [number, number, number, number] {
  const off = (y * width + x) * 4;
  return [rgba[off], rgba[off + 1], rgba[off + 2], rgba[off + 3]];
}

describe('mosaic models helpers', () => {
  it('clamps NormalizedPoint coordinates to [0, 1]', () => {
    expect(clampPoint({ x: 0, y: 1 })).toEqual({ x: 0, y: 1 });
    expect(clampPoint({ x: 0.25, y: 0.75 })).toEqual({ x: 0.25, y: 0.75 });
    expect(clampPoint({ x: -0.5, y: 1.8 })).toEqual({ x: 0, y: 1 });
    expect(clampPoint({ x: 2.5, y: -0.1 })).toEqual({ x: 1, y: 0 });
  });

  it('normalizes and validates NormalizedRect bounds', () => {
    const norm = normalizeRect({ left: 1.4, top: 0.9, right: -0.2, bottom: -0.3 });
    expect(norm.left).toBeCloseTo(0, 6);
    expect(norm.top).toBeCloseTo(0, 6);
    expect(norm.right).toBeCloseTo(1, 6);
    expect(norm.bottom).toBeCloseTo(0.9, 6);
    expect(normalizeRect(norm)).toEqual(norm);

    expect(isRectValid({ left: 0.6, top: 0.5, right: 0.4, bottom: 0.3 })).toBe(true);
    expect(isRectValid({ left: 0.5, top: 0.1, right: 0.505, bottom: 0.9 })).toBe(false);
    expect(isRectValid({ left: 0.1, top: 0.5, right: 0.9, bottom: 0.505 })).toBe(false);
    expect(isRectValid({ left: 1.2, top: 0.2, right: 1.8, bottom: 0.8 })).toBe(false);

    const exact = { left: 0.25, top: 0.25, right: 0.375, bottom: 0.375 };
    expect(isRectValid(exact, 0.125)).toBe(true);
    expect(isRectValid(exact, 0.2)).toBe(false);
  });

  it('maps tools to effects and current intensity accurately', () => {
    expect(toolToEffect('mosaic')).toBe('mosaic');
    expect(toolToEffect('blur')).toBe('blur');
    expect(toolToEffect('low_poly')).toBe('low_poly');
    expect(toolToEffect('highlight')).toBe('highlight');
    expect(toolToEffect('solid')).toBe('solid');
    expect(toolToEffect('eraser')).toBeNull();

    const defaults = createDefaultToolSettings();
    expect(defaults.mosaicBlockSize).toBe(DEFAULT_MOSAIC_BLOCK);
    expect(defaults.blurRadius).toBe(DEFAULT_BLUR_RADIUS);
    expect(defaults.lowPolyCount).toBe(DEFAULT_LOW_POLY_COUNT);
    expect(defaults.highlightDimAlpha).toBe(DEFAULT_HIGHLIGHT_DIM_ALPHA);
    expect(defaults.brushWidthRatio).toBe(DEFAULT_BRUSH_WIDTH_RATIO);
    expect(defaults.eraseTarget).toBe('redaction');

    expect(getCurrentIntensity({ ...defaults, tool: 'mosaic' })).toBe(DEFAULT_MOSAIC_BLOCK);
    expect(getCurrentIntensity({ ...defaults, tool: 'blur' })).toBe(DEFAULT_BLUR_RADIUS);
    expect(getCurrentIntensity({ ...defaults, tool: 'low_poly' })).toBe(DEFAULT_LOW_POLY_COUNT);
    expect(getCurrentIntensity({ ...defaults, tool: 'highlight' })).toBe(DEFAULT_HIGHLIGHT_DIM_ALPHA);
    expect(getCurrentIntensity({ ...defaults, tool: 'solid' })).toBe(DEFAULT_MOSAIC_BLOCK);
    expect(getCurrentIntensity({ ...defaults, tool: 'eraser' })).toBe(DEFAULT_MOSAIC_BLOCK);
  });

  it('normalizes hex colors and generates unique operation ids', () => {
    expect(normalizeHexColor('#ABC')).toBe('#aabbcc');
    expect(normalizeHexColor(' #12Ef34 ')).toBe('#12ef34');
    expect(normalizeHexColor('invalid', '#112233')).toBe('#112233');

    const idA = generateOpId();
    const idB = generateOpId();
    expect(idA.length).toBeGreaterThan(0);
    expect(idA).not.toBe(idB);
  });
});

describe('mosaic algorithms', () => {
  it('applyPixelMosaic averages each block uniformly including alpha', () => {
    const width = 4;
    const height = 4;
    const rgba = makeRgba(width, height, (x, y) => {
      if (x < 2 && y < 2) {
        return x === 0 && y === 0 ? [255, 255, 255, 255] : [0, 0, 0, 255];
      }
      return [0x10, 0x20, 0x30, 0xff];
    });

    applyPixelMosaic(rgba, width, height, 2);

    const expectedTopLeft: [number, number, number, number] = [0x3f, 0x3f, 0x3f, 0xff];
    expect(getPixel(rgba, width, 0, 0)).toEqual(expectedTopLeft);
    expect(getPixel(rgba, width, 1, 0)).toEqual(expectedTopLeft);
    expect(getPixel(rgba, width, 0, 1)).toEqual(expectedTopLeft);
    expect(getPixel(rgba, width, 1, 1)).toEqual(expectedTopLeft);
    expect(getPixel(rgba, width, 3, 3)).toEqual([0x10, 0x20, 0x30, 0xff]);
  });

  it('stackBlur softens sharp impulse with small radius and preserves alpha', () => {
    const width = 9;
    const height = 9;
    const rgba = makeRgba(width, height, (x, y) =>
      x === 4 && y === 4 ? [255, 255, 255, 0x80] : [0, 0, 0, 0x80],
    );

    stackBlur(rgba, width, height, 2);

    const [centerR, , , centerA] = getPixel(rgba, width, 4, 4);
    const [neighborR] = getPixel(rgba, width, 3, 4);
    expect(centerR).toBeGreaterThanOrEqual(1);
    expect(centerR).toBeLessThanOrEqual(254);
    expect(neighborR).toBeGreaterThan(0);
    expect(centerA).toBe(0x80);
  });

  it('stackBlur large radius (64, direct division branch) preserves uniform color and diffuses impulse without alpha corruption', () => {
    const uniformWidth = 16;
    const uniformHeight = 16;
    const uniformRgba = makeRgba(uniformWidth, uniformHeight, () => [0x44, 0x88, 0xbb, 0xcc]);

    stackBlur(uniformRgba, uniformWidth, uniformHeight, 64);

    expect(getPixel(uniformRgba, uniformWidth, 0, 0)).toEqual([0x44, 0x88, 0xbb, 0xcc]);
    expect(getPixel(uniformRgba, uniformWidth, 8, 8)).toEqual([0x44, 0x88, 0xbb, 0xcc]);

    const width = 33;
    const height = 33;
    const bgAlpha = 0x40;
    const fgAlpha = 0xa5;
    const impulse = makeRgba(width, height, (x, y) =>
      x >= 9 && x <= 23 && y >= 9 && y <= 23
        ? [0xff, 0x80, 0x00, fgAlpha]
        : [0x00, 0x00, 0x00, bgAlpha],
    );

    // radius = 64 => divSum = 65 * 65 = 4225 (> 1024), exercising direct division branch.
    stackBlur(impulse, width, height, 64);

    const [centerR, centerG] = getPixel(impulse, width, 16, 16);
    const [outsideR] = getPixel(impulse, width, 4, 16);
    const [cornerR, cornerG] = getPixel(impulse, width, 0, 0);

    expect(centerR).toBeGreaterThanOrEqual(1);
    expect(centerR).toBeLessThanOrEqual(254);
    expect(centerG).toBeGreaterThanOrEqual(1);
    expect(centerG).toBeLessThanOrEqual(127);
    expect(outsideR).toBeGreaterThan(0);
    expect(cornerR).toBeGreaterThanOrEqual(1);
    expect(cornerR).toBeLessThan(centerR);
    expect(cornerG).toBeGreaterThanOrEqual(1);
    expect(cornerG).toBeLessThan(centerG);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const [, , b, a] = getPixel(impulse, width, x, y);
        const expectedAlpha = x >= 9 && x <= 23 && y >= 9 && y <= 23 ? fgAlpha : bgAlpha;
        expect(a).toBe(expectedAlpha);
        expect(b).toBe(0);
      }
    }
  });

  it('stackBlur handles 1x1 and 2x2 images without crashing and preserves alpha', () => {
    for (const radius of [0, 4, 64]) {
      const single = new Uint8ClampedArray([0x12, 0x34, 0x56, 0x7f]);
      stackBlur(single, 1, 1, radius);
      expect(Array.from(single)).toEqual([0x12, 0x34, 0x56, 0x7f]);
    }

    const expectedAlphas = [0x80, 0x40, 0xc0, 0xff];
    for (const radius of [4, 64]) {
      const twoByTwo = new Uint8ClampedArray([
        0xff, 0x00, 0x00, 0x80,
        0x00, 0xff, 0x00, 0x40,
        0x00, 0x00, 0xff, 0xc0,
        0x80, 0x80, 0x80, 0xff,
      ]);
      stackBlur(twoByTwo, 2, 2, radius);
      expect(twoByTwo[0]).toBeGreaterThanOrEqual(1);
      expect(twoByTwo[0]).toBeLessThanOrEqual(254);
      for (let i = 0; i < 4; i++) {
        expect(twoByTwo[i * 4 + 3]).toBe(expectedAlphas[i]);
      }
    }
  });

  it('sampleBorderColorHex picks median outer border color', () => {
    const width = 10;
    const height = 10;
    const rgba = makeRgba(width, height, (x, y) => {
      if (x >= 3 && x <= 6 && y >= 3 && y <= 6) {
        return [0xee, 0x11, 0x22, 0xff];
      }
      // Inject one outlier pixel on the border to verify median filtering
      if (x === 2 && y === 2) {
        return [0xff, 0xff, 0xff, 0xff];
      }
      return [0x22, 0x44, 0x66, 0xff];
    });

    const sampled = sampleBorderColorHex(rgba, width, height, 3, 3, 6, 6);
    expect(sampled).toBe('#224466');
  });

  it('generateLowPolyTriangles produces a deterministic non-empty mesh and varies with seed', () => {
    const width = 32;
    const height = 24;
    const rgba = makeRgba(width, height, x =>
      x < width / 2 ? [255, 0, 0, 255] : [0, 0, 255, 255],
    );

    const meshA = generateLowPolyTriangles(rgba, width, height, 40, 7);
    const meshB = generateLowPolyTriangles(rgba, width, height, 40, 7);
    const meshDifferentSeed = generateLowPolyTriangles(rgba, width, height, 40, 8);

    expect(meshA.length).toBeGreaterThan(0);
    expect(meshA).toEqual(meshB);
    expect(meshA).not.toEqual(meshDifferentSeed);
    for (const tri of meshA) {
      expect(tri.fillStyle).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('mapHighlightBlurRadius linearly maps 72..235 to 16..64 without dead zones', () => {
    expect(mapHighlightBlurRadius(MIN_HIGHLIGHT_DIM_ALPHA)).toBe(MIN_HIGHLIGHT_BLUR_RADIUS);
    expect(mapHighlightBlurRadius(MAX_HIGHLIGHT_DIM_ALPHA)).toBe(MAX_HIGHLIGHT_BLUR_RADIUS);
    expect(mapHighlightBlurRadius(0)).toBe(MIN_HIGHLIGHT_BLUR_RADIUS);
    expect(mapHighlightBlurRadius(255)).toBe(MAX_HIGHLIGHT_BLUR_RADIUS);

    let prev = mapHighlightBlurRadius(MIN_HIGHLIGHT_DIM_ALPHA);
    let increasedCount = 0;
    for (let v = MIN_HIGHLIGHT_DIM_ALPHA + 1; v <= MAX_HIGHLIGHT_DIM_ALPHA; v++) {
      const curr = mapHighlightBlurRadius(v);
      expect(curr).toBeGreaterThanOrEqual(prev);
      if (curr > prev) increasedCount++;
      prev = curr;
    }
    expect(increasedCount).toBe(MAX_HIGHLIGHT_BLUR_RADIUS - MIN_HIGHLIGHT_BLUR_RADIUS);
  });
});

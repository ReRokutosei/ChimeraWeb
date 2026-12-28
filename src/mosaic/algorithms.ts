import {
  DEFAULT_SOLID_COLOR,
  MAX_HIGHLIGHT_DIM_ALPHA,
  MIN_HIGHLIGHT_DIM_ALPHA,
  clamp,
} from './models';

export interface LowPolyTriangle {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly x3: number;
  readonly y3: number;
  readonly fillStyle: string;
}

export const MIN_HIGHLIGHT_BLUR_RADIUS = 16;
export const MAX_HIGHLIGHT_BLUR_RADIUS = 64;

const BORDER_SAMPLE_STEP = 2;
const EDGE_GRADIENT_THRESHOLD = 38;
const SUPER_TRIANGLE_FACTOR = 20;
const EPSILON = 1e-6;
const MAX_LUT_DIV_SUM = 1024;

function toHexByte(value: number): string {
  return clamp(Math.trunc(value), 0, 255).toString(16).padStart(2, '0');
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

function clampInt(value: number, min: number, max: number): number {
  const n = Math.trunc(value);
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

/**
 * Applies block-average pixelation mosaic in-place on RGBA pixel buffer (4 bytes/pixel).
 */
export function applyPixelMosaic(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  blockSize: number,
): void {
  if (width <= 0 || height <= 0 || rgba.length < width * height * 4) return;
  const step = Math.max(2, Math.trunc(blockSize));

  for (let y = 0; y < height; y += step) {
    const blockEndY = Math.min(y + step, height);
    for (let x = 0; x < width; x += step) {
      const blockEndX = Math.min(x + step, width);

      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumA = 0;
      let count = 0;

      for (let by = y; by < blockEndY; by++) {
        const rowOffset = by * width;
        for (let bx = x; bx < blockEndX; bx++) {
          const offset = (rowOffset + bx) * 4;
          sumR += rgba[offset];
          sumG += rgba[offset + 1];
          sumB += rgba[offset + 2];
          sumA += rgba[offset + 3];
          count++;
        }
      }

      if (count === 0) continue;
      const avgR = Math.trunc(sumR / count);
      const avgG = Math.trunc(sumG / count);
      const avgB = Math.trunc(sumB / count);
      const avgA = Math.trunc(sumA / count);

      for (let by = y; by < blockEndY; by++) {
        const rowOffset = by * width;
        for (let bx = x; bx < blockEndX; bx++) {
          const offset = (rowOffset + bx) * 4;
          rgba[offset] = avgR;
          rgba[offset + 1] = avgG;
          rgba[offset + 2] = avgB;
          rgba[offset + 3] = avgA;
        }
      }
    }
  }
}

/**
 * Fast in-place StackBlur (O(width * height), independent of radius).
 * Preserves the original alpha channel. Uses direct integer division when divSum > 1024
 * to avoid allocating large lookup tables for large radii.
 */
export function stackBlur(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
): void {
  const r = clampInt(radius, 0, 254);
  if (r < 1 || width <= 0 || height <= 0 || rgba.length < width * height * 4) return;

  const wm = width - 1;
  const hm = height - 1;
  const wh = width * height;
  const div = r + r + 1;

  const red = new Int32Array(wh);
  const green = new Int32Array(wh);
  const blue = new Int32Array(wh);
  const vMin = new Int32Array(Math.max(width, height));

  let divSum = (div + 1) >> 1;
  divSum *= divSum;

  let dv: Uint8Array | null = null;
  if (divSum <= MAX_LUT_DIV_SUM) {
    dv = new Uint8Array(256 * divSum);
    for (let i = 0; i < dv.length; i++) {
      dv[i] = Math.trunc(i / divSum);
    }
  }

  const stackR = new Int32Array(div);
  const stackG = new Int32Array(div);
  const stackB = new Int32Array(div);
  const r1 = r + 1;

  let yw = 0;
  let yi = 0;
  for (let y = 0; y < height; y++) {
    let rInSum = 0;
    let gInSum = 0;
    let bInSum = 0;
    let rOutSum = 0;
    let gOutSum = 0;
    let bOutSum = 0;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;

    for (let i = -r; i <= r; i++) {
      const pIdx = (yi + Math.min(wm, Math.max(i, 0))) * 4;
      const sIdx = i + r;
      const pr = rgba[pIdx];
      const pg = rgba[pIdx + 1];
      const pb = rgba[pIdx + 2];
      stackR[sIdx] = pr;
      stackG[sIdx] = pg;
      stackB[sIdx] = pb;

      const rbs = r1 - Math.abs(i);
      rSum += pr * rbs;
      gSum += pg * rbs;
      bSum += pb * rbs;

      if (i > 0) {
        rInSum += pr;
        gInSum += pg;
        bInSum += pb;
      } else {
        rOutSum += pr;
        gOutSum += pg;
        bOutSum += pb;
      }
    }

    let stackPointer = r;
    for (let x = 0; x < width; x++) {
      if (dv !== null) {
        red[yi] = dv[rSum];
        green[yi] = dv[gSum];
        blue[yi] = dv[bSum];
      } else {
        red[yi] = Math.trunc(rSum / divSum);
        green[yi] = Math.trunc(gSum / divSum);
        blue[yi] = Math.trunc(bSum / divSum);
      }

      rSum -= rOutSum;
      gSum -= gOutSum;
      bSum -= bOutSum;

      const stackStart = (stackPointer - r + div) % div;
      rOutSum -= stackR[stackStart];
      gOutSum -= stackG[stackStart];
      bOutSum -= stackB[stackStart];

      if (y === 0) {
        vMin[x] = Math.min(x + r + 1, wm);
      }
      const pIdx = (yw + vMin[x]) * 4;
      const pr = rgba[pIdx];
      const pg = rgba[pIdx + 1];
      const pb = rgba[pIdx + 2];
      stackR[stackStart] = pr;
      stackG[stackStart] = pg;
      stackB[stackStart] = pb;

      rInSum += pr;
      gInSum += pg;
      bInSum += pb;

      rSum += rInSum;
      gSum += gInSum;
      bSum += bInSum;

      stackPointer = (stackPointer + 1) % div;
      const nextR = stackR[stackPointer];
      const nextG = stackG[stackPointer];
      const nextB = stackB[stackPointer];

      rOutSum += nextR;
      gOutSum += nextG;
      bOutSum += nextB;

      rInSum -= nextR;
      gInSum -= nextG;
      bInSum -= nextB;

      yi++;
    }
    yw += width;
  }

  for (let x = 0; x < width; x++) {
    let rInSum = 0;
    let gInSum = 0;
    let bInSum = 0;
    let rOutSum = 0;
    let gOutSum = 0;
    let bOutSum = 0;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let yp = -r * width;

    for (let i = -r; i <= r; i++) {
      yi = Math.max(0, yp) + x;
      const sIdx = i + r;
      const pr = red[yi];
      const pg = green[yi];
      const pb = blue[yi];
      stackR[sIdx] = pr;
      stackG[sIdx] = pg;
      stackB[sIdx] = pb;

      const rbs = r1 - Math.abs(i);
      rSum += pr * rbs;
      gSum += pg * rbs;
      bSum += pb * rbs;

      if (i > 0) {
        rInSum += pr;
        gInSum += pg;
        bInSum += pb;
      } else {
        rOutSum += pr;
        gOutSum += pg;
        bOutSum += pb;
      }

      if (i < hm) {
        yp += width;
      }
    }

    yi = x;
    let stackPointer = r;
    for (let y = 0; y < height; y++) {
      const outIdx = yi * 4;
      if (dv !== null) {
        rgba[outIdx] = dv[rSum];
        rgba[outIdx + 1] = dv[gSum];
        rgba[outIdx + 2] = dv[bSum];
      } else {
        rgba[outIdx] = Math.trunc(rSum / divSum);
        rgba[outIdx + 1] = Math.trunc(gSum / divSum);
        rgba[outIdx + 2] = Math.trunc(bSum / divSum);
      }
      // rgba[outIdx + 3] (alpha) is intentionally preserved untouched.

      rSum -= rOutSum;
      gSum -= gOutSum;
      bSum -= bOutSum;

      const stackStart = (stackPointer - r + div) % div;
      rOutSum -= stackR[stackStart];
      gOutSum -= stackG[stackStart];
      bOutSum -= stackB[stackStart];

      if (x === 0) {
        vMin[y] = Math.min(y + r1, hm) * width;
      }
      const p = x + vMin[y];
      const pr = red[p];
      const pg = green[p];
      const pb = blue[p];
      stackR[stackStart] = pr;
      stackG[stackStart] = pg;
      stackB[stackStart] = pb;

      rInSum += pr;
      gInSum += pg;
      bInSum += pb;

      rSum += rInSum;
      gSum += gInSum;
      bSum += bInSum;

      stackPointer = (stackPointer + 1) % div;
      const nextR = stackR[stackPointer];
      const nextG = stackG[stackPointer];
      const nextB = stackB[stackPointer];

      rOutSum += nextR;
      gOutSum += nextG;
      bOutSum += nextB;

      rInSum -= nextR;
      gInSum -= nextG;
      bInSum -= nextB;

      yi += width;
    }
  }
}

/**
 * Samples pixels along the outer border of the given rectangle and returns the median RGB
 * color as lowercase `#rrggbb`.
 */
export function sampleBorderColorHex(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  left: number,
  top: number,
  right: number,
  bottom: number,
): string {
  if (width <= 0 || height <= 0 || rgba.length < width * height * 4) {
    return DEFAULT_SOLID_COLOR;
  }

  const l = clampInt(left, 0, width - 1);
  const t = clampInt(top, 0, height - 1);
  const r = clampInt(right, l, width - 1);
  const b = clampInt(bottom, t, height - 1);

  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];

  const addPixel = (x: number, y: number): void => {
    const offset = (y * width + x) * 4;
    rs.push(rgba[offset]);
    gs.push(rgba[offset + 1]);
    bs.push(rgba[offset + 2]);
  };

  const outerTop = Math.max(0, t - 1);
  const outerBottom = Math.min(height - 1, b + 1);
  const outerLeft = Math.max(0, l - 1);
  const outerRight = Math.min(width - 1, r + 1);

  const stepX = Math.max(1, Math.trunc((outerRight - outerLeft) / 48));
  const stepY = Math.max(1, Math.trunc((outerBottom - outerTop) / 48));

  for (let x = outerLeft; x <= outerRight; x += stepX) {
    addPixel(x, outerTop);
    addPixel(x, outerBottom);
  }
  for (let y = outerTop; y <= outerBottom; y += stepY) {
    addPixel(outerLeft, y);
    addPixel(outerRight, y);
  }

  if (rs.length === 0) return DEFAULT_SOLID_COLOR;
  rs.sort((a, c) => a - c);
  gs.sort((a, c) => a - c);
  bs.sort((a, c) => a - c);

  const mid = Math.trunc(rs.length / 2);
  return rgbToHex(rs[mid], gs[mid], bs[mid]);
}

/**
 * Maps highlight intensity (72..235) linearly to blur radius (16..64) so there is no dead zone.
 */
export function mapHighlightBlurRadius(intensity: number): number {
  const span = MAX_HIGHLIGHT_DIM_ALPHA - MIN_HIGHLIGHT_DIM_ALPHA;
  const fraction = clamp((intensity - MIN_HIGHLIGHT_DIM_ALPHA) / span, 0, 1);
  return Math.round(
    MIN_HIGHLIGHT_BLUR_RADIUS +
      fraction * (MAX_HIGHLIGHT_BLUR_RADIUS - MIN_HIGHLIGHT_BLUR_RADIUS),
  );
}

interface Vertex {
  readonly x: number;
  readonly y: number;
}

interface Edge {
  readonly a: Vertex;
  readonly b: Vertex;
}

interface DelaunayTriangle {
  readonly a: Vertex;
  readonly b: Vertex;
  readonly c: Vertex;
  readonly circumX: number;
  readonly circumY: number;
  readonly circumRadiusSq: number;
  readonly degenerate: boolean;
}

/**
 * Deterministic Mulberry32 PRNG returning floats in [0, 1).
 */
function createSeededRng(seed: number): () => number {
  let state = seed | 0;
  return (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace<T>(items: T[], rng: () => number): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
}

function luminance(rgba: Uint8ClampedArray, pixelIndex: number): number {
  const offset = pixelIndex * 4;
  const r = rgba[offset];
  const g = rgba[offset + 1];
  const b = rgba[offset + 2];
  return (r * 77 + g * 150 + b * 29) >> 8;
}

function collectEdgeCandidates(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Vertex[] {
  const step = Math.max(BORDER_SAMPLE_STEP, Math.trunc(Math.max(width, height) / 140));
  const candidates: Vertex[] = [];
  for (let y = step; y < height - step; y += step) {
    const rowOffset = y * width;
    for (let x = step; x < width - step; x += step) {
      const gx =
        luminance(rgba, rowOffset + x + step) - luminance(rgba, rowOffset + x - step);
      const gy =
        luminance(rgba, (y + step) * width + x) - luminance(rgba, (y - step) * width + x);
      if (Math.abs(gx) + Math.abs(gy) >= EDGE_GRADIENT_THRESHOLD) {
        candidates.push({ x, y });
      }
    }
  }
  return candidates;
}

function sampleFeaturePoints(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  targetCount: number,
  rng: () => number,
): Vertex[] {
  const points: Vertex[] = [];
  const w = width;
  const h = height;

  // Always anchor corners and evenly spaced border points so the entire rectangle is covered.
  points.push({ x: 0, y: 0 });
  points.push({ x: w, y: 0 });
  points.push({ x: 0, y: h });
  points.push({ x: w, y: h });

  const borderStepsX = Math.max(2, Math.trunc(Math.sqrt((targetCount * w) / h)) >> 1);
  const borderStepsY = Math.max(2, Math.trunc(Math.sqrt((targetCount * h) / w)) >> 1);
  for (let i = 1; i < borderStepsX; i++) {
    const x = (w * i) / borderStepsX;
    points.push({ x, y: 0 });
    points.push({ x, y: h });
  }
  for (let j = 1; j < borderStepsY; j++) {
    const y = (h * j) / borderStepsY;
    points.push({ x: 0, y });
    points.push({ x: w, y });
  }

  const candidates = collectEdgeCandidates(rgba, width, height);
  const remaining = Math.max(0, targetCount - points.length);
  const edgeBudget = Math.min(candidates.length, Math.trunc(remaining * 0.65));

  if (edgeBudget > 0) {
    shuffleInPlace(candidates, rng);
    for (let i = 0; i < edgeBudget; i++) {
      points.push(candidates[i]);
    }
  }

  const fillerCount = remaining - edgeBudget;
  for (let i = 0; i < fillerCount; i++) {
    points.push({
      x: rng() * w,
      y: rng() * h,
    });
  }

  return points;
}

function createDelaunayTriangle(a: Vertex, b: Vertex, c: Vertex): DelaunayTriangle {
  const ax = a.x;
  const ay = a.y;
  const bx = b.x;
  const by = b.y;
  const cx = c.x;
  const cy = c.y;
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-9) {
    return {
      a,
      b,
      c,
      circumX: 0,
      circumY: 0,
      circumRadiusSq: -1,
      degenerate: true,
    };
  }
  const aSq = ax * ax + ay * ay;
  const bSq = bx * bx + by * by;
  const cSq = cx * cx + cy * cy;
  const ux = (aSq * (by - cy) + bSq * (cy - ay) + cSq * (ay - by)) / d;
  const uy = (aSq * (cx - bx) + bSq * (ax - cx) + cSq * (bx - ax)) / d;
  const dx = ax - ux;
  const dy = ay - uy;
  return {
    a,
    b,
    c,
    circumX: ux,
    circumY: uy,
    circumRadiusSq: dx * dx + dy * dy,
    degenerate: false,
  };
}

function containsInCircumcircle(tri: DelaunayTriangle, p: Vertex): boolean {
  if (tri.degenerate) return false;
  const dx = p.x - tri.circumX;
  const dy = p.y - tri.circumY;
  return dx * dx + dy * dy <= tri.circumRadiusSq;
}

function pointsClose(p1: Vertex, p2: Vertex): boolean {
  return Math.abs(p1.x - p2.x) < EPSILON && Math.abs(p1.y - p2.y) < EPSILON;
}

function edgesMatch(e1: Edge, e2: Edge): boolean {
  return (
    (pointsClose(e1.a, e2.a) && pointsClose(e1.b, e2.b)) ||
    (pointsClose(e1.a, e2.b) && pointsClose(e1.b, e2.a))
  );
}

function sharesVertexWith(tri: DelaunayTriangle, other: DelaunayTriangle): boolean {
  return (
    tri.a === other.a ||
    tri.a === other.b ||
    tri.a === other.c ||
    tri.b === other.a ||
    tri.b === other.b ||
    tri.b === other.c ||
    tri.c === other.a ||
    tri.c === other.b ||
    tri.c === other.c
  );
}

function delaunayTriangulate(
  vertices: readonly Vertex[],
  width: number,
  height: number,
): DelaunayTriangle[] {
  const deltaMax = Math.max(width, height) * SUPER_TRIANGLE_FACTOR;
  const midX = width / 2;
  const midY = height / 2;
  const superTriangle = createDelaunayTriangle(
    { x: midX - deltaMax, y: midY - deltaMax },
    { x: midX, y: midY + deltaMax },
    { x: midX + deltaMax, y: midY - deltaMax },
  );

  let triangulation: DelaunayTriangle[] = [superTriangle];

  for (const p of vertices) {
    const badTriangles = new Set<DelaunayTriangle>();
    const allEdges: Edge[] = [];

    for (const tri of triangulation) {
      if (containsInCircumcircle(tri, p)) {
        badTriangles.add(tri);
        allEdges.push({ a: tri.a, b: tri.b }, { a: tri.b, b: tri.c }, { a: tri.c, b: tri.a });
      }
    }

    const polygon: Edge[] = [];
    for (let i = 0; i < allEdges.length; i++) {
      const edge = allEdges[i];
      let shared = false;
      for (let j = 0; j < allEdges.length; j++) {
        if (i !== j && edgesMatch(edge, allEdges[j])) {
          shared = true;
          break;
        }
      }
      if (!shared) {
        polygon.push(edge);
      }
    }

    triangulation = triangulation.filter(tri => !badTriangles.has(tri));
    for (const edge of polygon) {
      triangulation.push(createDelaunayTriangle(edge.a, edge.b, p));
    }
  }

  return triangulation.filter(tri => !sharesVertexWith(tri, superTriangle));
}

function sampleTriangleColorHex(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  tri: DelaunayTriangle,
  cx: number,
  cy: number,
): string {
  const sampleXs = [
    cx,
    clampInt(tri.a.x * 0.6 + cx * 0.4, 0, width - 1),
    clampInt(tri.b.x * 0.6 + cx * 0.4, 0, width - 1),
    clampInt(tri.c.x * 0.6 + cx * 0.4, 0, width - 1),
  ];
  const sampleYs = [
    cy,
    clampInt(tri.a.y * 0.6 + cy * 0.4, 0, height - 1),
    clampInt(tri.b.y * 0.6 + cy * 0.4, 0, height - 1),
    clampInt(tri.c.y * 0.6 + cy * 0.4, 0, height - 1),
  ];

  let r = 0;
  let g = 0;
  let b = 0;
  for (let i = 0; i < 4; i++) {
    const offset = (sampleYs[i] * width + sampleXs[i]) * 4;
    r += rgba[offset];
    g += rgba[offset + 1];
    b += rgba[offset + 2];
  }
  return rgbToHex(Math.trunc(r / 4), Math.trunc(g / 4), Math.trunc(b / 4));
}

/**
 * Generates a deterministic Low-Poly mesh covering [0..width] x [0..height]
 * using edge-gradient weighted point sampling and Bowyer-Watson Delaunay triangulation.
 */
export function generateLowPolyTriangles(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  pointCount: number,
  seed: number,
): LowPolyTriangle[] {
  if (width < 2 || height < 2 || rgba.length < width * height * 4) return [];
  const rng = createSeededRng(seed);
  const targetPoints = clampInt(pointCount, 20, 1500);
  const vertices = sampleFeaturePoints(rgba, width, height, targetPoints, rng);
  const rawTriangles = delaunayTriangulate(vertices, width, height);

  return rawTriangles.map(tri => {
    const cx = clampInt((tri.a.x + tri.b.x + tri.c.x) / 3, 0, width - 1);
    const cy = clampInt((tri.a.y + tri.b.y + tri.c.y) / 3, 0, height - 1);
    return {
      x1: tri.a.x,
      y1: tri.a.y,
      x2: tri.b.x,
      y2: tri.b.y,
      x3: tri.c.x,
      y3: tri.c.y,
      fillStyle: sampleTriangleColorHex(rgba, width, height, tri, cx, cy),
    };
  });
}

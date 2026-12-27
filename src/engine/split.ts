import type { SplitCell, OutputFormat } from '../state';
import { getEncodingOptions } from '../output';
import { isSplitConfigValid, type SplitConfig } from '../split-config';

export function computeSegments(total: number, n: number): { start: number; size: number }[] {
  const base = Math.floor(total / n);
  const rem = total % n;
  let pos = 0;
  const segs: { start: number; size: number }[] = [];
  for (let i = 0; i < n; i++) {
    const size = base + (i < rem ? 1 : 0);
    segs.push({ start: pos, size });
    pos += size;
  }
  return segs;
}

export async function splitGrid(
  image: ImageBitmap,
  config: SplitConfig,
  format: OutputFormat,
  quality: number
): Promise<{ rows: number; cols: number; cells: SplitCell[] }> {
  if (!isSplitConfigValid(config)) {
    throw new Error(`Invalid split dimensions: ${config.rows}x${config.cols}`);
  }
  const { rows, cols } = config;
  const colSegs = computeSegments(image.width, cols);
  const rowSegs = computeSegments(image.height, rows);
  const cells: SplitCell[] = [];

  let index = 0;
  for (const rs of rowSegs) {
    for (const cs of colSegs) {
      const canvas = new OffscreenCanvas(cs.size, rs.size);
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, cs.start, rs.start, cs.size, rs.size, 0, 0, cs.size, rs.size);
      const blob = await canvas.convertToBlob(getEncodingOptions(format, quality));
      cells.push({ blob, index });
      index++;
    }
  }

  return { rows, cols, cells };
}

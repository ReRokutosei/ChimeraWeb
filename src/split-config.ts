export interface SplitConfig {
  rows: number;
  cols: number;
}

export const SPLIT_MIN_DIMENSION = 1;
export const SPLIT_MAX_DIMENSION = 20;
export const SPLIT_WARNING_TOTAL_SLICES = 20;
export const SPLIT_DEFAULT_ROWS = 1;
export const SPLIT_DEFAULT_COLS = 4;

export const DEFAULT_SPLIT_CONFIG: SplitConfig = {
  rows: SPLIT_DEFAULT_ROWS,
  cols: SPLIT_DEFAULT_COLS,
};

export function clampSplitDimension(value: number): number {
  if (!Number.isFinite(value)) return SPLIT_MIN_DIMENSION;
  return Math.min(SPLIT_MAX_DIMENSION, Math.max(SPLIT_MIN_DIMENSION, Math.round(value)));
}

export function getSplitTotalSlices(config: SplitConfig): number {
  return config.rows * config.cols;
}

export function isSplitConfigValid(config: SplitConfig): boolean {
  return (
    Number.isInteger(config.rows) &&
    Number.isInteger(config.cols) &&
    config.rows >= SPLIT_MIN_DIMENSION &&
    config.rows <= SPLIT_MAX_DIMENSION &&
    config.cols >= SPLIT_MIN_DIMENSION &&
    config.cols <= SPLIT_MAX_DIMENSION &&
    getSplitTotalSlices(config) >= 2
  );
}

export function isSplitLargeBatch(config: SplitConfig): boolean {
  return getSplitTotalSlices(config) > SPLIT_WARNING_TOTAL_SLICES;
}

export function isSeamlessHorizontalSplit(config: SplitConfig): boolean {
  return config.rows === 1 && config.cols >= 2;
}

import { describe, expect, it, vi } from 'vitest';
import { MosaicController } from '../src/mosaic/controller';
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
  type BrushOp,
  type EraseBrushOp,
  type FullLowPolyOp,
  type RectOp,
} from '../src/mosaic/models';

const VALID_RECT = { left: 0.1, top: 0.2, right: 0.5, bottom: 0.6 };
const STROKE = [
  { x: 0.1, y: 0.1 },
  { x: 0.3, y: 0.3 },
];

describe('MosaicController', () => {
  it('commits rect and brush operations, rejects invalid rects/empty strokes, and notifies subscribers', () => {
    const controller = new MosaicController();
    const listener = vi.fn();
    const unsubscribe = controller.subscribe(listener);

    expect(controller.commitRect({ left: 0.5, top: 0.5, right: 0.501, bottom: 0.501 })).toBeNull();
    expect(controller.commitBrush([])).toBeNull();
    expect(listener).not.toHaveBeenCalled();

    const rectOp = controller.commitRect(VALID_RECT);
    expect(rectOp).not.toBeNull();
    expect(rectOp?.kind).toBe('rect');
    expect(rectOp?.effect).toBe('mosaic');
    expect(controller.operations).toHaveLength(1);
    expect(listener).toHaveBeenCalledTimes(1);

    controller.setTool('solid');
    const sampledOp = controller.commitRect(VALID_RECT, () => '#336699');
    expect(sampledOp?.solidColor).toBe('#336699');

    const brushOp = controller.commitBrush(STROKE, () => '#abcdef') as BrushOp | null;
    expect(brushOp?.kind).toBe('brush');
    expect(brushOp?.effect).toBe('solid');
    expect(brushOp?.solidColor).toBe('#abcdef');

    unsubscribe();
    controller.setBlockSize(30);
    expect(listener).toHaveBeenCalledTimes(4);
  });

  it('supports undo, redo, clearAll, reset, and enforces MAX_HISTORY cap', () => {
    const controller = new MosaicController();

    for (let i = 0; i < MAX_HISTORY + 15; i++) {
      controller.commitRect(VALID_RECT);
    }
    expect(controller.operations).toHaveLength(MAX_HISTORY + 15);
    expect(controller.undoStack).toHaveLength(MAX_HISTORY);
    expect(controller.canUndo).toBe(true);
    expect(controller.canRedo).toBe(false);

    expect(controller.undo()).toBe(true);
    expect(controller.operations).toHaveLength(MAX_HISTORY + 14);
    expect(controller.canRedo).toBe(true);

    expect(controller.redo()).toBe(true);
    expect(controller.operations).toHaveLength(MAX_HISTORY + 15);
    expect(controller.canRedo).toBe(false);

    // clearAll records undo so user can undo clearing
    controller.clearAll();
    expect(controller.operations).toHaveLength(0);
    expect(controller.undo()).toBe(true);
    expect(controller.operations).toHaveLength(MAX_HISTORY + 15);

    // reset wipes operations & stacks without undo history
    controller.reset();
    expect(controller.operations).toHaveLength(0);
    expect(controller.undoStack).toHaveLength(0);
    expect(controller.redoStack).toHaveLength(0);
    expect(controller.selectedOpId).toBeNull();
  });

  it('syncs highlightMode and highlightDimAlpha globally across all highlight ops (Android Plan B) even when unselected', () => {
    const controller = new MosaicController();

    controller.setTool('mosaic');
    const mosaicRect = controller.commitRect(VALID_RECT)!;

    controller.setTool('highlight');
    const hlRect = controller.commitRect(VALID_RECT)!;
    const hlBrush = controller.commitBrush(STROKE) as BrushOp;
    expect(controller.selectedOpId).toBeNull();
    expect(controller.hasHighlightOps).toBe(true);

    // Change highlight mode & alpha with NO op selected
    controller.setHighlightMode('blur');
    controller.setHighlightDimAlpha(210);

    const updatedMosaic = controller.operations.find(op => op.id === mosaicRect.id) as RectOp;
    const updatedHlRect = controller.operations.find(op => op.id === hlRect.id) as RectOp;
    const updatedHlBrush = controller.operations.find(op => op.id === hlBrush.id) as BrushOp;

    // Non-highlight op remains untouched
    expect(updatedMosaic.effect).toBe('mosaic');
    expect(updatedMosaic.intensity).toBe(20);
    expect(updatedMosaic.highlightMode).toBe('dim');

    // Both highlight rect and brush ops are synced globally
    expect(updatedHlRect.highlightMode).toBe('blur');
    expect(updatedHlRect.intensity).toBe(210);
    expect(updatedHlBrush.highlightMode).toBe('blur');
    expect(updatedHlBrush.intensity).toBe(210);
  });

  it('supports selecting, syncing parameters, editing, switching effect, and deleting a RectOp', () => {
    const controller = new MosaicController();
    controller.setBlockSize(36);
    controller.setCornerRadius(0.2);
    const rectOp = controller.commitRect(VALID_RECT)!;

    // Change settings while unselected
    controller.setBlockSize(12);
    controller.setCornerRadius(0);

    // Selecting rectOp syncs toolSettings to rectOp
    controller.selectOp(rectOp.id);
    expect(controller.selectedOpId).toBe(rectOp.id);
    expect(controller.toolSettings.tool).toBe('mosaic');
    expect(controller.toolSettings.shape).toBe('rect');
    expect(controller.toolSettings.mosaicBlockSize).toBe(36);
    expect(controller.toolSettings.cornerRadiusRatio).toBeCloseTo(0.2, 6);

    // Adjusting blockSize updates selected rectOp live
    controller.setBlockSize(48);
    expect((controller.operations[0] as RectOp).intensity).toBe(48);

    // Switching tool converts selected rectOp effect and records undo
    controller.setTool('blur');
    expect((controller.operations[0] as RectOp).effect).toBe('blur');
    expect(controller.toolSettings.tool).toBe('blur');

    // Drag preview update (recordUndo = false) followed by commit (recordUndo = true with previousSnapshot)
    const beforeDrag = controller.operations.slice();
    const dragged: RectOp = {
      ...(controller.operations[0] as RectOp),
      rect: { left: 0.2, top: 0.3, right: 0.7, bottom: 0.8 },
    };
    controller.updateSelectedRect(dragged, false);
    const undoDepthBeforeCommit = controller.undoStack.length;
    controller.updateSelectedRect(dragged, true, beforeDrag);
    expect(controller.undoStack).toHaveLength(undoDepthBeforeCommit + 1);
    expect((controller.operations[0] as RectOp).rect.left).toBeCloseTo(0.2, 6);

    // Undo restores pre-drag geometry
    controller.undo();
    expect((controller.operations[0] as RectOp).rect.left).toBeCloseTo(0.1, 6);

    // Delete selected op
    expect(controller.deleteSelected()).toBe(true);
    expect(controller.operations).toHaveLength(0);
    expect(controller.selectedOpId).toBeNull();
  });

  it('supports applyFullLowPoly and randomizeLowPolySeed for both full-image and selected rect', () => {
    const controller = new MosaicController();
    controller.setLowPolyCount(480);

    const fullOp = controller.applyFullLowPoly();
    expect(fullOp.kind).toBe('full_low_poly');
    expect(fullOp.pointCount).toBe(480);
    expect(fullOp.seed).toBe(1);
    expect(controller.hasFullLowPoly).toBe(true);

    const seed2 = controller.randomizeLowPolySeed();
    expect(seed2).toBe(2);
    expect((controller.operations[0] as FullLowPolyOp).seed).toBe(2);
    expect(controller.canUndo).toBe(true);

    // Undo restores previous seed
    controller.undo();
    expect((controller.operations[0] as FullLowPolyOp).seed).toBe(1);

    // Selected low_poly rect takes priority over FullLowPolyOp when randomizing
    controller.setTool('low_poly');
    const lpRect = controller.commitRect(VALID_RECT, undefined, { autoSelect: true })!;
    expect(controller.selectedOpId).toBe(lpRect.id);

    const seed3 = controller.randomizeLowPolySeed();
    expect(seed3).toBe(3);
    expect((controller.operations[0] as FullLowPolyOp).seed).toBe(1);
    expect((controller.operations[1] as RectOp).seed).toBe(3);
  });

  it('enforces EraseTarget semantics and auto-resets to redaction when no highlight ops exist', () => {
    const controller = new MosaicController();

    // Without highlight ops, setEraseTarget('highlight') falls back to 'redaction'
    controller.setEraseTarget('highlight');
    expect(controller.toolSettings.eraseTarget).toBe('redaction');

    // Add a highlight op, switch to eraser, select highlight target
    controller.setTool('highlight');
    const hlRect = controller.commitRect(VALID_RECT)!;
    controller.setTool('eraser');
    controller.setEraseTarget('highlight');
    expect(controller.toolSettings.eraseTarget).toBe('highlight');

    const eraseHl = controller.commitBrush(STROKE) as EraseBrushOp;
    expect(eraseHl.kind).toBe('erase');
    expect(eraseHl.target).toBe('highlight');

    // Delete the highlight op => eraseTarget resets to 'redaction'
    controller.selectOp(hlRect.id);
    controller.deleteSelected();
    expect(controller.hasHighlightOps).toBe(false);
    expect(controller.toolSettings.eraseTarget).toBe('redaction');

    // Even if eraseTarget were somehow stale, setTool('eraser') guarantees 'redaction' without highlight ops
    const controllerWithStale = new MosaicController({ eraseTarget: 'highlight' });
    controllerWithStale.setTool('eraser');
    expect(controllerWithStale.toolSettings.eraseTarget).toBe('redaction');
    const eraseRedaction = controllerWithStale.commitBrush(STROKE) as EraseBrushOp;
    expect(eraseRedaction.target).toBe('redaction');
  });

  it('clamps all numeric parameter setters to defined ranges', () => {
    const controller = new MosaicController();
    controller.setBlockSize(1);
    expect(controller.toolSettings.mosaicBlockSize).toBe(MIN_MOSAIC_BLOCK);
    controller.setBlockSize(999);
    expect(controller.toolSettings.mosaicBlockSize).toBe(MAX_MOSAIC_BLOCK);

    controller.setBlurRadius(0);
    expect(controller.toolSettings.blurRadius).toBe(MIN_BLUR_RADIUS);
    controller.setBlurRadius(999);
    expect(controller.toolSettings.blurRadius).toBe(MAX_BLUR_RADIUS);

    controller.setLowPolyCount(1);
    expect(controller.toolSettings.lowPolyCount).toBe(MIN_LOW_POLY_COUNT);
    controller.setLowPolyCount(9999);
    expect(controller.toolSettings.lowPolyCount).toBe(MAX_LOW_POLY_COUNT);

    controller.setHighlightDimAlpha(0);
    expect(controller.toolSettings.highlightDimAlpha).toBe(MIN_HIGHLIGHT_DIM_ALPHA);
    controller.setHighlightDimAlpha(300);
    expect(controller.toolSettings.highlightDimAlpha).toBe(MAX_HIGHLIGHT_DIM_ALPHA);

    controller.setBrushWidth(0);
    expect(controller.toolSettings.brushWidthRatio).toBe(MIN_BRUSH_WIDTH_RATIO);
    controller.setBrushWidth(1);
    expect(controller.toolSettings.brushWidthRatio).toBe(MAX_BRUSH_WIDTH_RATIO);

    controller.setCornerRadius(-1);
    expect(controller.toolSettings.cornerRadiusRatio).toBe(0);
    controller.setCornerRadius(1);
    expect(controller.toolSettings.cornerRadiusRatio).toBe(MAX_CORNER_RADIUS_RATIO);
  });
});

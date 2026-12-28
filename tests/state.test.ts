import { describe, it, expect, vi } from 'vitest';
import { state } from '../src/state';

describe('AppState', () => {
  it('notifies listeners when key is triggered', () => {
    const listener = vi.fn();
    state.on('test_event', listener);
    
    state.notify('test_event');
    expect(listener).toHaveBeenCalledTimes(1);

    state.notify('test_event');
    expect(listener).toHaveBeenCalledTimes(2);

    state.off('test_event', listener);
    state.notify('test_event');
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('can store and switch views and cut dimensions', () => {
    state.view = 'main';
    state.cutRows = 1;
    state.cutCols = 4;
    expect(state.view).toBe('main');
    expect(state.cutRows).toBe(1);
    expect(state.cutCols).toBe(4);

    state.cutRows = 2;
    state.cutCols = 5;
    expect(state.cutRows).toBe(2);
    expect(state.cutCols).toBe(5);
  });

  it('supports stitch/cut/mosaic modes with isCutMode compatibility', () => {
    state.mode = 'stitch';
    expect(state.mode).toBe('stitch');
    expect(state.isCutMode).toBe(false);

    state.isCutMode = true;
    expect(state.mode).toBe('cut');
    expect(state.isCutMode).toBe(true);

    state.mode = 'mosaic';
    expect(state.mode).toBe('mosaic');
    expect(state.isCutMode).toBe(false);

    state.isCutMode = false;
    expect(state.mode).toBe('stitch');
    expect(state.isCutMode).toBe(false);
  });
});

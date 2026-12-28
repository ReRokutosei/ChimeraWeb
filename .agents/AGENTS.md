# Chimera Web — AGENTS.md

## Project

Pure Vite + TypeScript SPA for local image stitching, grid splitting, and mosaic redaction, deployed to GitHub Pages as a lightweight browser counterpart to Chimera (Android).

## Commands

```bash
npm run dev          # Dev server → http://localhost:19234
npm run build        # tsc + vite build → dist/
npm test             # Vitest unit test suite
```

- `tsc` runs before `vite build` (configured in `package.json` `"build"` script)
- Unit tests run via `vitest` under `tests/`

## Architecture

- **Single entry**: `src/main.ts` → renders `MainView` or `ResultView` based on `state.view`
- **State**: `AppState` singleton in `src/state.ts` with `on/notify` pub/sub (`state.mode: 'stitch' | 'cut' | 'mosaic'`, keeping `isCutMode` as a compatible getter/setter)
- **i18n**: `src/i18n.ts` exports `t(key, params?)` supporting 4 languages (`en`, `zh`, `ja`, `ko`) — locale read from `localStorage.chimera_locale`
- **Settings**: `src/storage.ts` persists to `localStorage`; enum, integer, boolean, string, and color values are validated when loaded
- **Image pipeline**: `createImageBitmap(blob)` → `OffscreenCanvas` / Canvas 2D → `convertToBlob()`; decoded bitmaps are explicitly closed after processing
- **Output contract**: `OutputFormat` and `SplitImageResult.format` keep MIME type, quality, extension, individual downloads, and ZIP exports consistent
- **Mosaic pipeline**: Pure TypeScript engine (`src/mosaic/{models,algorithms,renderer,controller}.ts`) aligned with Chimera Android, paired with a Pointer Events interactive canvas (`src/views/MosaicCanvas.ts`) and parameter workspace (`src/views/MosaicWorkspace.ts`)

## Key files

| File | Role |
|------|------|
| `src/state.ts` | Reactive state singleton (`mode: stitch \| cut \| mosaic`) |
| `src/split-config.ts` | Free `1..20 × 1..20` split config, validation, and batch warning |
| `src/views/MainView.ts` | Main SPA view (top bar, mode switch, Stitch/Cut panels, Mosaic host) |
| `src/views/ResultView.ts` | Stitch/split result viewer with single & ZIP browser download |
| `src/views/MosaicWorkspace.ts` | Mosaic mode workspace (tool grid, controls, toolbar, shortcuts, EXIF-free export) |
| `src/views/MosaicCanvas.ts` | Pointer Events interactive canvas (rect select/move/resize, brush/eraser, zoom/pan, compare original) |
| `src/mosaic/models.ts` | Mosaic operations, tool settings, ranges, normalization helpers |
| `src/mosaic/algorithms.ts` | Pixel mosaic, StackBlur (direct division for large radii), border median color sampling, deterministic Bowyer-Watson Delaunay Low-Poly |
| `src/mosaic/renderer.ts` | Dual-layer semantic Canvas 2D renderer (separate redaction brush layer & unified highlight mask layer) + byte/entry-bounded `MosaicRenderCache` |
| `src/mosaic/controller.ts` | Pure TS state machine for operations, 60-step undo/redo, selection sync, global highlight backdrop sync, and `EraseTarget` |
| `src/engine/stitch.ts` | Stitching algorithms (vertical/horizontal/overlay), dimension estimation, 512 MiB memory risk check |
| `src/engine/split.ts` | Free `rows × cols` grid split algorithm |
| `src/output.ts` | Format/MIME/extension mapping and deterministic cut filenames |
| `src/object-url.ts` | Result-preview object URL registry and cleanup |
| `src/engine/bitmap.ts` | Explicit `ImageBitmap.close()` helper |
| `src/i18n.ts` | 4-language dictionary (`zh`, `en`, `ja`, `ko`) & localization helper |
| `src/storage.ts` | Validated localStorage persistence |
| `src/components/` | Reusable UI components |
| `tests/` | Vitest unit tests for engines, mosaic modules, state, settings, i18n, naming, and resource lifecycles |

## Conventions

- **Imports**: Use `import` (ESM). Type-only → `import type`.
- **Strings**: All user-facing text goes through `t('key')` — never hardcode Chinese/English/Japanese/Korean strings; all 4 locales must keep identical keys and placeholders.
- **CSS**: CSS custom properties in `:root` / `[data-theme="dark"]`. No preprocessor.
- **DOM**: No framework — manual `document.createElement` + event listeners. Always clean up window/document listeners and `ResizeObserver` on view exit/teardown.
- **State changes**: Always call `state.notify('key')` after mutating a field so listeners re-render.
- **Locale change**: `setLocale(lang)` saves to localStorage and reloads or re-renders UI.
- **Input order**: Concurrent image decoding must preserve the original `File[]` order; pending decodes count toward the 10-image cut limit.
- **Cut mode**: Supports `1..20` rows and `1..20` columns (`rows * cols >= 2`). Highlight and confirm before exporting more than 20 slices.
- **Cut output**: PNG/JPEG/WebP and JPEG/WebP quality apply to both stitch and cut results. `SplitImageResult.format` is the source of truth for saved extensions.
- **Mosaic dual-layer semantics**: Keep redaction strokes (`brushLayer` + `EraseTarget = 'redaction'`) separate from the unified highlight mask (`highlightMaskLayer` + `EraseTarget = 'highlight'`). Global dim/blur backdrop must be applied **once** per frame with the union mask punched out via `destination-out` so multiple highlight regions never double-dim. Highlight mode/strength edits sync globally across all highlight operations.
- **Mosaic preview vs export**: Interactive preview caps the source canvas at `2048px` max dimension; export always decodes the original `sourceBlob` at full resolution, checks `validateExportDimensions` (WebP `16383` / JPEG `65535`), closes `ImageBitmap` in `finally`, and produces EXIF-free Canvas output.
- **Batch filenames**: Multi-image exports include a stable two-digit source ordinal so duplicate source basenames cannot replace each other in ZIP output.
- **Image bitmaps**: Every `createImageBitmap()` must have an exception-safe `close()` after drawing/encoding completes.
- **Object URLs**: Input URLs are revoked on removal/clear. Result preview URLs must be registered with `ObjectUrlRegistry` and revoked on rerender or view exit.
- **Output estimate**: `estimateStitchDimensions()` must remain consistent with direct and overlay canvas allocation. Horizontal overlay height is the maximum scaled image height, never the maximum width. Output memory at or above 512 MiB (ARGB_8888) highlights risk without disabling stitching.
- **Tests**: Run both `npm test` and `npm run build` before committing.

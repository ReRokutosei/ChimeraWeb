# Chimera Web

<div align="center">
<img src="images/chimera.svg" alt="logo" width="150">

[![FOSSA Status](https://app.fossa.com/api/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb.svg?type=shield)](https://app.fossa.com/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb?ref=badge_shield)

**English | [中文](README_CN.md) | [日本語](README_JA.md) | [한국어](README_KO.md)**

A lightweight browser-based image stitching, cutting, and mosaic redaction tool, all processing stays local.

</div>

> [!TIP]
> 
> **Try it online** (hosted by GitHub Pages, client-side only):  
> https://rerokutosei.github.io/ChimeraWeb/
> 
> For the Android version, visit https://github.com/ReRokutosei/Chimera

## Features

- **Stitch**: Combine multiple images vertically or horizontally, with configurable gap, fill color, and overlay mode.
- **Cut**: Split an image into any `1..20 × 1..20` grid (with quick `2×2`, `3×3`, `1×3`, `1×4` presets, seamless preview for single-row splits, and single export / ZIP batch download).
- **Mosaic**: Redact and highlight images locally with Pixel Mosaic, StackBlur, Low-Poly (with full-image and reshuffle), unified dual-layer Highlight (dim / blur outside), Solid Fill (with auto border color sampling), target-aware Eraser (redaction / highlight), rectangle move/resize & brush drawing, undo/redo, press-and-hold original comparison, and EXIF-free export.
- **Scale**: Choose between min-width, no scale, or max-width alignment.
- **Formats**: Input/output support for JPEG, PNG, and WebP. Adjustable quality for JPEG/WebP.
- **Drag & drop**: Drop images directly onto the workspace or click to browse.
- **Dark mode**: Built-in light/dark theme toggle.
- **i18n**: English, Chinese, Japanese, and Korean interface.
- **Privacy**: Fully client-side processing, no telemetry.

## Preview

<div align="center">
  <img src="./images/stitch_en.webp" alt="Stitch" width="80%">
  <br>
  <img src="./images/cut_en.webp" alt="Cut" width="80%">
</div>

## Tech Stack

| Layer | Tech |
|-------|------|
| UI | HTML + CSS + TypeScript |
| Build | Vite |
| Image processing | Canvas API + `createImageBitmap` + `OffscreenCanvas` |
| Storage | localStorage (settings) |

## Requirements

- **Chrome** Version 147 or higher. Other browsers not tested.

## Getting Started

```bash
npm install
npm run dev        # → http://localhost:19234
```

### Build for production

```bash
npm run build      # → dist/
```

## Legal & Privacy

- **Privacy Policy**: No network permissions requested; zero data collection. All processing remains local. See [Privacy Policy](./PrivacyPolicy_EN.md).
- **Disclaimer**: Provided "as is" without warranty. See [Disclaimer](./Disclaimer_EN.md).
- **License**: Licensed under the GNU General Public License v3.0 (GPLv3). See [LICENSE](../LICENSE).

## Acknowledgments

App icon designed by [Freepik](https://www.freepik.com/icon/animal_13228011).

## License
[![FOSSA Status](https://app.fossa.com/api/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb.svg?type=large)](https://app.fossa.com/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb?ref=badge_large)

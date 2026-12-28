# Chimera Web

<div align="center">
<img src="images/chimera.svg" alt="logo" width="150">

[![FOSSA Status](https://app.fossa.com/api/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb.svg?type=shield)](https://app.fossa.com/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb?ref=badge_shield)

**English | [简体中文](README_CN.md) | [日本語](README_JA.md) | [한국어](README_KO.md)**

Lightweight browser-based image stitching, splitting, and redaction tool running entirely locally.

</div>

> [!TIP]
> Try the pure client-side app online on [GitHub Pages](https://rerokutosei.github.io/ChimeraWeb/).
>
> For Android, visit [Chimera](https://github.com/ReRokutosei/Chimera).

## Features

- **Stitch**: Combine multiple images vertically or horizontally with custom spacing, fill color, and overlay mode.
- **Split**: Freeform grid splitting from 1 to 20 rows and columns with quick presets, seamless single-row preview, single export, and ZIP batch download.
- **Mosaic**: Pixel mosaic, Gaussian blur, low-poly triangulation, dual-layer highlight masking, solid fill with automatic border sampling, and dual-target eraser, plus rectangle resize, brush drawing, undo, redo, press-and-hold original comparison, and EXIF-free export.
- **Scale and Formats**: Minimum-alignment, original, and maximum-alignment scaling; JPEG, PNG, and WebP input and output with adjustable quality for JPEG and WebP.
- **Interface and Privacy**: Drag-and-drop import, light and dark themes, English, Chinese, Japanese, and Korean locales, and fully local processing with zero telemetry.

## UI Preview

<div align="center">
  <img src="./images/stitch_en.webp" alt="Stitch" width="80%">
  <br>
  <img src="./images/cut_en.webp" alt="Split" width="80%">
</div>

## Tech Stack

| Layer | Technology |
| --- | --- |
| UI | HTML, CSS, TypeScript |
| Build | Vite |
| Image Processing | Canvas API, `createImageBitmap`, `OffscreenCanvas` |
| Storage | localStorage |

## Browser Support

Tested on Chrome 147 and later. Other browsers are untested.

## Building from Source

```bash
npm install
npm run dev
npm run build
```

## License and Attributions

- [Privacy Policy](./PrivacyPolicy_EN.md)
- [Disclaimer](./Disclaimer_EN.md)
- [GNU General Public License v3.0](../LICENSE)

Application icon designed by [Freepik](https://www.freepik.com/icon/animal_13228011).

<p align="center">
  <a href="https://app.fossa.com/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb?ref=badge_large">
    <img src="https://app.fossa.com/api/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb.svg?type=large" alt="FOSSA Status" />
  </a>
</p>

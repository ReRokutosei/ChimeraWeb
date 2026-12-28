# Chimera Web

<div align="center">
<img src="images/chimera.svg" alt="logo" width="150">

[![FOSSA Status](https://app.fossa.com/api/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb.svg?type=shield)](https://app.fossa.com/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb?ref=badge_shield)

**[English](README.md) | [简体中文](README_CN.md) | 日本語 | [한국어](README_KO.md)**

すべての処理をローカルで完結する、軽量なブラウザ向け画像結合、分割、モザイク加工ツールです。

</div>

> [!TIP]
> GitHub Pages で公開中のオンライン版は [Chimera Web](https://rerokutosei.github.io/ChimeraWeb/) から利用できます。
>
> Android 版は [Chimera](https://github.com/ReRokutosei/Chimera) をご覧ください。

## 機能

- **結合**：複数の画像を縦方向または横方向に結合し、余白、背景色、オーバーレイ比率を設定できます。
- **分割**：1 から 20 までの自由な行列グリッド分割に対応し、クイックプリセット、1 行分割のシームレスプレビュー、個別保存と ZIP 一括ダウンロードを備えています。
- **モザイク**：ピクセルモザイク、ぼかし、ローポリ、二層統合マスクによるハイライト、自動スポイト付き単色塗りつぶし、加工とハイライトを分けて消せる消しゴムに対応。矩形の移動とリサイズ、ブラシ描画、元に戻す、やり直す、長押し原画比較、EXIF なし書き出しをサポートします。
- **リサイズと形式**：最小幅揃え、原寸、最大幅揃えを選択可能。JPEG、PNG、WebP の入出力と、JPEG および WebP の品質調整に対応します。
- **操作性とプライバシー**：ドラッグアンドドロップ読み込み、ライトとダークのテーマ切替、4 言語表示に対応し、テレメトリを一切送信しません。

## プレビュー

<div align="center">
  <img src="./images/stitch_ja.webp" alt="結合" width="80%">
  <br>
  <img src="./images/cut_ja.webp" alt="分割" width="80%">
</div>

## 技術スタック

| レイヤー | 技術 |
| --- | --- |
| UI | HTML, CSS, TypeScript |
| ビルド | Vite |
| 画像処理 | Canvas API, `createImageBitmap`, `OffscreenCanvas` |
| ストレージ | localStorage |

## 動作環境

Chrome 147 以降で動作確認済みです。他のブラウザは各自でお試しください。

## ビルド

```bash
npm install
npm run dev
npm run build
```

## ライセンスとクレジット

- [プライバシーポリシー](./PrivacyPolicy_EN.md)
- [免責事項](./Disclaimer_EN.md)
- [GNU General Public License v3.0](../LICENSE)

アプリアイコンは [Freepik](https://www.freepik.com/icon/animal_13228011) によってデザインされています。

<p align="center">
  <a href="https://app.fossa.com/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb?ref=badge_large">
    <img src="https://app.fossa.com/api/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb.svg?type=large" alt="FOSSA Status" />
  </a>
</p>

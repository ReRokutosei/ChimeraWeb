# Chimera Web

<div align="center">
<img src="images/chimera.svg" alt="logo" width="150">

[![FOSSA Status](https://app.fossa.com/api/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb.svg?type=shield)](https://app.fossa.com/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb?ref=badge_shield)

**[English](README.md) | 简体中文 | [日本語](README_JA.md) | [한국어](README_KO.md)**

轻量级浏览器图片拼接、切割和打码工具，全部处理均在本地完成。

</div>

> [!TIP]
> 在线体验由 GitHub Pages 纯前端托管，点击前往 [Chimera Web](https://rerokutosei.github.io/ChimeraWeb/)。
>
> Android 端请前往 [Chimera](https://github.com/ReRokutosei/Chimera)。

## 功能

- **拼接**：将多张图片纵向或横向合成为一张，支持间距、填充色和叠加拼接模式。
- **切割**：支持 1 到 20 行列的自由网格切图，内置常用快捷预设、单行无缝预览条，支持单张导出和 ZIP 批量打包下载。
- **打码**：支持像素马赛克、高斯模糊、低多边形、双层统一蒙版高亮、自动吸色纯色填充和分区橡皮擦；支持矩形拖拽缩放、画笔涂抹、撤销、重做、按住对比原图和无 EXIF 导出。
- **缩放**：提供最小对齐、不缩放、最大对齐三种缩放模式；
- **格式**：输入输出支持 JPEG、PNG 和 WebP，其中 JPEG 和 WebP 可调压缩质量。
- **体验**：支持拖拽添加图片、浅色和深色主题。

## 界面预览

<div align="center">
  <img src="./images/stitch_cn.webp" alt="拼接" width="80%">
  <br>
  <img src="./images/cut_cn.webp" alt="切割" width="80%">
</div>

## 技术栈

| 层 | 技术 |
| --- | --- |
| 界面 | HTML、CSS、TypeScript |
| 构建 | Vite |
| 图像处理 | Canvas API、`createImageBitmap`、`OffscreenCanvas` |
| 存储 | localStorage |

## 运行环境

推荐 Chrome 147 及以上版本，其他浏览器请自行测试。

## 从源码构建

```bash
npm install
npm run dev
npm run build
```

## 许可证和版权声明

- [隐私政策](./PrivacyPolicy_CN.md)
- [免责声明](./Disclaimer_CN.md)
- [GNU 通用公共许可证第三版](../LICENSE)

应用图标由 [Freepik](https://www.freepik.com/icon/animal_13228011) 设计。

<p align="center">
  <a href="https://app.fossa.com/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb?ref=badge_large">
    <img src="https://app.fossa.com/api/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb.svg?type=large" alt="FOSSA Status" />
  </a>
</p>

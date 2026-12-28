# Chimera Web

<div align="center">
<img src="images/chimera.svg" alt="logo" width="150">

[![FOSSA Status](https://app.fossa.com/api/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb.svg?type=shield)](https://app.fossa.com/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb?ref=badge_shield)

**[English](README.md) | 中文 | [日本語](README_JA.md) | [한국어](README_KO.md)**

轻量级浏览器图片拼接、切割与打码工具，所有处理均在本地完成

</div>

> [!TIP]
>
> **在线预览**（由 GitHub Pages 提供，纯前端）：  
> https://rerokutosei.github.io/ChimeraWeb/
> 
> 安卓端请前往 https://github.com/ReRokutosei/Chimera

## 功能

- **拼接**：将多张图片纵向或横向合成为一张，支持间隔像素、填充色和叠加模式
- **切割**：支持任意 `1..20 × 1..20` 宫格自由切图（内置 `2×2`、`3×3`、`1×3`、`1×4` 快捷预设、单行切图无缝预览条，以及单张导出与 ZIP 批量打包下载）
- **打码**：支持像素马赛克、模糊、低多边形（支持一键整图与换一组）、双层统一蒙版高亮（压暗 / 区域外模糊）、纯色填充（支持自动吸色）及橡皮擦（打码 / 高光分擦）；支持矩形移动缩放与涂抹画笔、撤销/重做、按住对比原图，以及无 EXIF 原图导出
- **缩放**：可选择最小宽度对齐、不缩放或最大宽度对齐
- **格式**：输入/输出支持 JPEG、PNG、WebP（JPEG/WebP 可调节输出质量）
- **拖拽**：将图片直接拖入工作区，或点击选择文件
- **深色模式**：内置亮色/暗色主题切换
- **多语言**：支持简体中文、英文、日文和韩文
- **隐私**：完全离线客户端处理，无遥测

## 预览

<div align="center">
  <img src="./images/stitch_cn.webp" alt="拼接" width="80%">
  <br>
  <img src="./images/cut_cn.webp" alt="切割" width="80%">
</div>

## 技术栈

| 层 | 技术 |
|-------|------|
| UI | HTML + CSS + TypeScript |
| 构建 | Vite |
| 图片处理 | Canvas API + `createImageBitmap` + `OffscreenCanvas` |
| 存储 | localStorage（设置项） |

## 使用要求

- **Chrome**: 147+，其他浏览器请自行测试

## 快速开始

```bash
npm install
npm run dev        # → http://localhost:19234
```

### 构建生产版本

```bash
npm run build      # → dist/
```

## 法律与隐私

- **隐私政策**：本应用不请求网络权限，不收集任何用户隐私，所有操作均在本地完成，详见 [隐私政策](./PrivacyPolicy_CN.md)
- **免责声明**：应用按现状提供，不提供任何形式的担保，详见 [免责声明](./Disclaimer_CN.md)
- **许可证**：本项目采用 GNU 通用公共许可证第3.0版（GPLv3）授权，详见 [LICENSE](../LICENSE)

## 致谢

应用图标由 [Freepik](https://www.freepik.com/icon/animal_13228011) 设计

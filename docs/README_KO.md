# Chimera Web

<div align="center">
<img src="images/chimera.svg" alt="logo" width="150">

[![FOSSA Status](https://app.fossa.com/api/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb.svg?type=shield)](https://app.fossa.com/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb?ref=badge_shield)

**[English](README.md) | [简体中文](README_CN.md) | [日本語](README_JA.md) | 한국어**

모든 처리를 브라우저 로컬 환경에서 완료하는 가벼운 이미지 병합, 분할, 모자이크 도구입니다.

</div>

> [!TIP]
> GitHub Pages에서 클라이언트 전용으로 동작하는 온라인 버전은 [Chimera Web](https://rerokutosei.github.io/ChimeraWeb/)에서 바로 사용할 수 있습니다.
>
> Android 버전은 [Chimera](https://github.com/ReRokutosei/Chimera)에서 확인하세요.

## 기능

- **병합**: 여러 이미지를 세로 또는 가로로 합성하며 간격, 채우기 색상, 오버레이 모드를 설정할 수 있습니다.
- **분할**: 1부터 20까지 자유로운 행렬 그리드 분할을 지원하며 빠른 프리셋, 1행 심리스 미리보기, 개별 내보내기 및 ZIP 일괄 다운로드를 제공합니다.
- **모자이크**: 픽셀 모자이크, 가우시안 블러, 로우 폴리, 이중 레이어 통합 마스크 하이라이트, 자동 색상 추출 단색 채우기, 모자이크와 하이라이트를 분리해 지우는 지우개를 지원합니다. 사각형 이동 및 크기 조절, 브러시 그리기, 실행 취소, 다시 실행, 길게 눌러 원본 비교, EXIF 없는 내보내기 기능을 포함합니다.
- **크기 조정 및 포맷**: 최소 너비 맞춤, 원본 크기, 최대 너비 맞춤을 선택할 수 있으며 JPEG, PNG, WebP 입출력과 JPEG 및 WebP 품질 조절을 지원합니다.
- **사용성 및 개인정보**: 드래그 앤 드롭 가져오기, 라이트 및 다크 테마, 4개 언어 인터페이스를 제공하며 텔레메트리를 수집하지 않습니다.

## 미리보기

<div align="center">
  <img src="./images/stitch_ko.webp" alt="병합" width="80%">
  <br>
  <img src="./images/cut_ko.webp" alt="분할" width="80%">
</div>

## 기술 스택

| 계층 | 기술 |
| --- | --- |
| UI | HTML, CSS, TypeScript |
| 빌드 | Vite |
| 이미지 처리 | Canvas API, `createImageBitmap`, `OffscreenCanvas` |
| 저장소 | localStorage |

## 지원 브라우저

Chrome 147 이상을 권장하며 기타 브라우저는 별도로 테스트하지 않았습니다.

## 빌드

```bash
npm install
npm run dev
npm run build
```

## 라이선스 및 출처

- [개인정보 처리방침](./PrivacyPolicy_EN.md)
- [면책 조항](./Disclaimer_EN.md)
- [GNU General Public License v3.0](../LICENSE)

앱 아이콘은 [Freepik](https://www.freepik.com/icon/animal_13228011)에서 디자인했습니다.

<p align="center">
  <a href="https://app.fossa.com/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb?ref=badge_large">
    <img src="https://app.fossa.com/api/projects/git%2Bgithub.com%2FReRokutosei%2FChimeraWeb.svg?type=large" alt="FOSSA Status" />
  </a>
</p>

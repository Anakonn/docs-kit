---
title: 'Docs Kit으로 첫 안내서 만들기'
description: '영어 안내서를 만들고 완성된 페이지를 내 컴퓨터에서 열어 봅니다.'
sidebar:
  group: docs-kit
  label: '설치와 첫 빌드'
  order: 10
tags: ['Docs Kit', 'CLI']
draft: false
---

## 빈 프로젝트 준비하기

Linux x64 또는 macOS arm64에서 Node.js 24나 26을 사용합니다. 패키지 설정 파일이 있는 폴더에서 명령줄 도구를 설치하고 버전을 확인하세요.

```sh
npm install --save-dev --save-exact @anakonn/docs-cli@0.3.4
npx docs-kit --version
```

빌드 결과는 `.generated/docs-kit/`에, 서버 상태·로그·잠금은 `.runtime/docs-kit/`에 저장합니다. 루트 `.gitignore`에 `/.generated/`와 `/.runtime/`을 추가하세요. 서버가 실행 중일 때도 `.wtmp/`를 비울 수 있습니다.

## Atlas 안내서 만들기

첫 명령으로 새로 만들 파일의 위치를 확인하세요. 같은 이름의 파일이 없다면 `--write`를 붙여 프로젝트 설정, 메뉴, 공개 상태인 첫 페이지를 만듭니다. 이 예시는 영어판을 먼저 만듭니다.

```sh
npx docs-kit init --service atlas --name Atlas --audience public --locale en
npx docs-kit init --service atlas --name Atlas --audience public --locale en --write
npx docs-kit check --all --max-warnings 0
```

## 결과 읽어 보기

```sh
npx docs-kit build --audience public --locale en
npx docs-kit preview --audience public --locale en
```

`http://127.0.0.1:4323/en/atlas/`에서 첫 페이지를 열고 Atlas를 검색해 보세요. 확인을 마치면 백그라운드 서버를 종료합니다.

```sh
npx docs-kit preview stop --audience public --locale en
```

이제 [메뉴에 새 문서](authoring.md)를 추가해 보세요.

---
title: '문서와 메뉴, 번역 추가하기'
description: '초안을 미리 보고 안내서에 넣을 순서를 정합니다.'
sidebar:
  group: docs-kit
  label: '문서 작성'
  order: 20
tags: ['Markdown', 'MDX']
draft: false
---

## 파일 가져오기 안내 추가하기

Atlas 예제의 `_service.yaml`에는 `guides` 그룹이 있습니다. 이 그룹에 문서를 추가합니다. 파일 이름은 영어 소문자로 짓고 단어 사이는 하이픈으로 연결하세요.

```sh
npx docs-kit new guides/import.md --group guides --title "Import a file" --audience public --locale en
npx docs-kit dev --drafts --audience public --locale en
```

`http://127.0.0.1:4322/en/atlas/`에서 초안을 엽니다. 예제 본문을 지우고 `## Choose a file`과 같이 독자가 따라 할 단계와 성공했을 때 보이는 결과를 적어 보세요.

## 메뉴에 넣고 공개본에 포함하기

문서 맨 위에 있는 두 `---` 줄 사이에서 제목과 설명은 유지하고 메뉴와 초안 상태를 바꿉니다.

```yaml
sidebar:
  group: guides
  label: Import
  order: 20
draft: false
```

첫 페이지에서 `[Import a file](guides/import.md)`처럼 상대 경로로 연결하세요. 공개할 문서는 초안을 가리킬 수 없습니다. 초안 서버를 종료하고 [공개본 검사](checks.md)를 진행하세요.

```sh
npx docs-kit dev stop --audience public --locale en
```

## 한국어판 추가하기

프로젝트 설정에서 공개 언어 목록에 `ko`를 추가합니다. 영어 폴더 옆에 `ko` 폴더를 만들고 번역한 메뉴와 공개 상태인 첫 페이지를 넣습니다. 같은 글은 언어별 폴더 안에서 동일한 상대 경로를 사용하세요. 각 언어판은 별도 링크, 첨부 파일, 검색 결과를 갖습니다. 번역을 추가하지 않은 글은 해당 언어판에 표시되지 않습니다.

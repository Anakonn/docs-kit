---
title: '링크·초안·검색 결과 검사하기'
description: '문서가 보이지 않거나 예전 내용이 표시되는 원인을 확인합니다.'
sidebar:
  group: docs-kit
  label: '검사와 검색'
  order: 30
tags: ['Pagefind', 'CLI']
draft: false
---

## 검사할 대상 고르기

```sh
npx docs-kit doctor
npx docs-kit check --all --max-warnings 0
npx docs-kit build --audience public --locale en
```

`doctor`는 실행 환경을 확인합니다. `check`는 초안을 포함한 원고를 검사합니다. `build`는 한 언어판의 공개 문서를 골라 페이지를 만들고 검색 색인을 검사합니다. 공개할 언어마다 빌드를 실행하세요.

## 문서가 검색되지 않을 때

1. `draft`가 false인지, 그룹이 `_service.yaml`의 ID와 같은지 확인하세요.
2. `--locale`로 원고 언어를 선택하세요. `--lang`은 도구의 안내 문구만 바꿉니다.
3. 정적 미리보기에서 검색하세요. 초안 서버에서는 검색 색인을 만들지 않습니다.
4. 빌드에 실패했다면 처음 보고된 파일을 고치고 다시 빌드하세요. 마지막으로 성공한 미리보기가 그대로 남아 있을 수 있습니다.

## 변경할 때마다 검사하기

지속적 통합 환경에서 `npx docs-kit check --all --max-warnings 0 --json`을 실행합니다. 종료 코드 1은 원고 오류나 경고 한도 초과를 뜻합니다. 2는 인자, 설정, 실행 환경을 점검해야 한다는 뜻입니다. 파일을 고치기 전에 `ruleId`와 오류 위치를 확인하세요.

[설치 안내로 돌아가기](index.md)

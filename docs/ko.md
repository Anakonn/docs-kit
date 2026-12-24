# Docs Kit 시작하기

[사용자 안내](public/ko/index.md) · [English](public/en/index.md)

서비스 저장소에서 문서를 쓰고 브라우저로 확인하는 도구입니다. `docs/internal/`에 개발자용 문서를 쓰고 `docs/public/en/`, `docs/public/ko/`처럼 언어별 폴더에 사용자용 문서를 씁니다. 각 폴더의 `_service.yaml`과 각 문서의 앞부분에 적은 정보로 메뉴를 만듭니다.

## 예제를 먼저 실행하기

Node.js 24 또는 26의 최신 패치와 pnpm 12.30.1을 사용합니다. 저장소에 포함된 예제를 빌드해 로컬에서 확인할 수 있습니다.

```sh
git clone https://github.com/Anakonn/docs-kit.git
cd docs-kit
pnpm install --frozen-lockfile --ignore-scripts
pnpm run build
node packages/cli/dist/cli.js check --root examples/ledger --all --lang ko
node packages/cli/dist/cli.js dev --root examples/ledger --drafts --lang ko
```

[로컬 원장 안내](http://127.0.0.1:4322/ledger/)를 엽니다. 메뉴의 `[초안] 거래 취소`를 선택하고 [원문](../examples/ledger/docs/internal/guides/reversal.md)을 편집합니다. 저장 직후 화면을 갱신합니다. 링크가 깨졌다면 정상 본문을 유지한 채 파일 경로와 오류 위치를 표시합니다. 오류를 고치면 안내가 사라집니다.

```sh
node packages/cli/dist/cli.js dev stop --root examples/ledger
node packages/cli/dist/cli.js build --root examples/ledger --audience public --locale ko
node packages/cli/dist/cli.js preview --root examples/ledger --audience public --locale ko
```

[한국어 공개 예제](http://127.0.0.1:4323/ko/ledger/)에서 `koreareceipt`를 검색합니다. 한국어 원문이 없는 영어 문서는 이 화면의 메뉴와 검색에 들어가지 않습니다. 마치면 같은 대상을 지정해 닫습니다.

```sh
node packages/cli/dist/cli.js preview stop --root examples/ledger --audience public --locale ko
```

## 내 저장소에서 시작하기

서비스 저장소에는 [@anakonn/docs-cli](https://www.npmjs.com/package/@anakonn/docs-cli)를 개발 의존성으로 설치합니다. CLI가 같은 버전의 [@anakonn/docs-core](https://www.npmjs.com/package/@anakonn/docs-core)를 함께 설치합니다. Bun을 써도 CLI 실행에는 Node.js가 필요합니다. 빌드 결과는 `.generated/docs-kit/`에, 서버 상태·로그·잠금은 `.runtime/docs-kit/`에 저장합니다. 루트 `.gitignore`에 `/.generated/`와 `/.runtime/`을 추가하세요. 서버가 실행 중일 때도 `.wtmp/`를 비울 수 있습니다. 업데이트 전에 기존 CLI로 서버를 종료하고 새 버전으로 다시 빌드하세요. 초기화 후 `pnpm exec docs-kit doctor`로 작업 경로를 확인하세요.

```sh
pnpm add -D -E @anakonn/docs-cli@0.3.3
pnpm exec docs-kit init --service ledger --name 원장 --locale ko --lang ko
pnpm exec docs-kit init --service ledger --name 원장 --locale ko --lang ko --write
pnpm exec docs-kit doctor --lang ko
pnpm exec docs-kit new guides/refund.mdx --group guides --title "환불 처리" --lang ko
pnpm exec docs-kit check --all --lang ko
pnpm exec docs-kit dev --drafts --lang ko
```

- 첫 `init`은 경로만 보여 줍니다. `--write`를 붙이면 설정과 기본 메뉴, 게시용 목차를 만듭니다. 기존 문서가 있다면 [설정 예제](../examples/ledger/docs-kit.config.json)를 참고해 직접 추가합니다.
- `new`로 만든 글은 초안입니다. `title`이 페이지 제목이므로 본문은 `##`로 시작하면 됩니다. `sidebar.group`은 [메뉴 설정](../examples/ledger/docs/internal/_service.yaml)의 그룹 ID를 사용합니다.
- `--lang ko`는 도구의 안내 문구, `--locale ko`는 원문의 언어를 선택합니다. 내부와 공개 문서를 함께 관리할 때 공개 문서는 `--audience public`을 지정합니다.
- 문서의 상대 링크는 원본 파일 이름을 사용합니다. 이미지는 `![영수증](../assets/receipt.png)`, PDF는 `[영수증](../assets/receipt.pdf)`처럼 연결합니다. [MDX 예제](../examples/ledger/docs/internal/guides/refund.mdx)에서 탭과 단계 표기를 볼 수 있습니다.

### 이전 버전에서 업데이트하기

CLI만 사용하는 프로젝트에서 0.3.1을 업데이트한 뒤에도 `pnpm peers check`에 MDX 8.2와 `@astrojs/markdown-satteri` 0.4의 충돌이 남을 수 있습니다. 이때는 잠금 파일을 유지한 채 CLI 항목만 다시 설치하세요.

```sh
pnpm remove --lockfile-only @anakonn/docs-cli
pnpm add -D -E @anakonn/docs-cli@0.3.3
pnpm peers check
```

직접 Astro 사이트를 관리한다면 [사이트용 설치 안내](../packages/astro/README.md)에 따라 Starlight 0.43과 MDX 8.1.6을 함께 설치하세요.

## 게시될 내용 확인하기

검토를 마친 글은 `draft: false`로 변경합니다. 정적 미리보기에서는 초안과 초안에만 연결된 파일을 제외하고 본문과 태그를 검색할 수 있습니다.

```sh
pnpm exec docs-kit dev stop
pnpm exec docs-kit check --all --max-warnings 0
pnpm exec docs-kit build
pnpm exec docs-kit preview
pnpm exec docs-kit preview status
pnpm exec docs-kit preview stop
```

`preview`는 마지막으로 성공한 결과를 엽니다. 원문을 바꾼 뒤에는 `build`를 다시 실행합니다. 서버는 이 컴퓨터에서만 열리고 사이트 배포는 별도로 진행합니다.

[작성 규격](content.md) · [명령과 진단](cli.md) · [영어 안내](../README.md)

## 사이트에 연결하기

사이트가 소유한 문서는 `src/content/docs/`에 둡니다. [독립 사이트](../examples/site)는 `sources: []`로 시작합니다. 저장소 루트에서 빌드한 뒤 `pnpm --dir examples/site build`를 실행하면 GitHub 접근 없이 자체 문서와 검색 색인을 확인할 수 있습니다.

[GitHub 패키지](../packages/github)는 허용한 저장소의 커밋을 고정해 원문을 읽고 [Astro 패키지](../packages/astro)는 주소, 메뉴, 숨김과 첨부를 적용합니다. 내부 문서는 단일 언어로 통합합니다. [공개 사이트](public-sites.md)는 사이트가 정한 카테고리에 여러 서비스의 글을 모으고 언어별로 빌드합니다. 번역이 없는 글은 해당 언어의 메뉴와 검색에 나오지 않습니다. 사이트가 인증과 배포를 관리하며 원문을 제공하는 저장소에는 CLI만 설치합니다.

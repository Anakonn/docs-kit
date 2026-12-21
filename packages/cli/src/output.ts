import type { Diagnostic } from '@anakonn/docs-core';
import { sortDiagnostics } from '@anakonn/docs-core/compiler';
import type { Language, Report } from './model.js';

const korean: Record<string, string> = {
  'cli/usage': '명령과 옵션을 확인하세요. docs-kit <명령> --help로 사용법을 볼 수 있습니다.',
  'runtime/unavailable': '설치 상태와 파일 읽기·쓰기 권한을 확인하세요.',
  'runtime/interrupted': '작업을 중단했습니다.',
  'config/invalid': '설정 파일의 스키마, 중복 키, 허용 주소와 저장소 파일을 확인하세요.',
  'config/target': '설정에 등록된 서비스와 대상 언어를 선택하세요.',
  'source/undeclared': '해당 원문의 범위와 언어를 설정에 추가하거나 파일을 옮기세요.',
  'source/encoding': 'BOM과 널 문자 없이 UTF-8로 저장하세요.',
  'source/limit': '문서는 100개, 파일당 256 KiB, 전체 4 MiB 이내여야 합니다.',
  'source/missing': '선언한 폴더에 _service.yaml과 게시할 index.md 또는 index.mdx를 준비하세요.',
  'path/invalid': '경로의 대소문자, 파일 형식, 상위 폴더와 심볼릭 링크를 확인하세요.',
  'path/collision': '같은 파일이나 문서 주소가 이미 있습니다. 다른 경로를 선택하세요.',
  'frontmatter/invalid': '제목, 본문, 메뉴, 순서, 태그와 YAML 형식을 확인하세요.',
  'service/invalid': '서비스 정보, 그룹, 메뉴 링크와 허용 URL을 확인하세요.',
  'service/unknown-group': '_service.yaml에 선언한 그룹 ID를 사용하세요.',
  'mdx/forbidden': '허용된 Starlight 컴포넌트와 정적 문자열만 사용하세요.',
  'link/broken': '대상 문서, 절 ID와 초안 여부를 확인하세요.',
  'link/outside-target': '같은 범위의 상대 경로나 허용한 HTTPS 주소를 사용하세요.',
  'asset/invalid': '첨부 경로, 확장자, 파일 형식과 이미지 대체 텍스트를 확인하세요.',
  'asset/limit': '첨부는 최대 100개, 총 40 MiB, 이미지당 5 MiB, PDF당 20 MiB입니다.',
  'build/failed': '로컬 렌더링 또는 결과 검사가 실패했습니다. 마지막 성공본을 유지합니다.',
  'build/locked': '같은 대상의 빌드가 이미 실행 중입니다.',
  'build/missing': '먼저 docs-kit build로 이 대상을 빌드하세요.',
  'build/stale': '마지막 성공본과 현재 입력이 다릅니다. 다시 빌드하세요.',
  'server/port': '포트를 사용할 수 없습니다. --port로 다른 포트를 지정하세요.',
  'server/running': '이 대상의 서버가 이미 실행 중입니다.',
  'server/ownership': '서버 소유권을 확인할 수 없어 작업을 중지했습니다.',
  'server/failed': '로컬 서버를 시작하지 못했습니다. 설치와 로그를 확인하세요.',
};
export function localize(d: Diagnostic, lang: Language) {
  return lang === 'ko' ? { ...d, message: korean[d.ruleId] ?? d.message } : d;
}
function escapeCommand(value: string) {
  return value.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
}
function annotation(d: Diagnostic) {
  const p = d.location;
  const file = p ? escapeCommand(p.path).replaceAll(':', '%3A').replaceAll(',', '%2C') : '';
  const location = p ? `file=${file},line=${p.line},col=${p.column},` : '';
  return `::${d.severity} ${location}title=${d.ruleId}::${escapeCommand(d.message)}`;
}

export function describe(d: Diagnostic) {
  const p = d.location;
  const path = p ? `${p.path}:${p.line}:${p.column}  ` : '';
  return path + '[' + d.ruleId + '] ' + d.message;
}

function totals(report: Report, ko: boolean) {
  for (const { audience, locale, counts: c } of report.targets) {
    if (!c) continue;
    const label = audience + '/' + locale + ' · ';
    console.log(
      label +
        (ko
          ? `문서 ${c.documents} · 초안 ${c.drafts} · 첨부 ${c.assets}`
          : `${c.documents} documents · ${c.drafts} drafts · ${c.assets} assets`),
    );
  }
}

export function output(
  report: Report,
  lang: Language,
  json: boolean,
  github: boolean,
  notes: string[],
  logsOnly = false,
) {
  const ko = lang === 'ko';
  report.diagnostics = report.diagnostics.map((d) => localize(d, lang)).sort(sortDiagnostics);
  if (json) {
    process.stdout.write(JSON.stringify(report) + '\n');
    return;
  }
  for (const d of report.diagnostics) {
    if (github) console.log(annotation(d));
    else console.error(describe(d));
  }
  if (!github) for (const note of notes) console.log(note);
  if (report.exitCode !== 0 || logsOnly) return;
  success(report, ko);
}
function success(report: Report, ko: boolean) {
  totals(report, ko);
  if (report.command === 'init')
    console.log(ko ? '루트 목차는 게시 문서입니다.' : 'The root index is a published page.');
  if (report.write === 'planned') console.log(ko ? '생성 예정' : 'Planned files');
  if (report.write === 'written') console.log(ko ? '생성 완료' : 'Created files');
  for (const path of report.files) console.log(path);
  if (report.server) console.log(report.server.state === 'running' ? report.server.url : 'stopped');
  if (report.command === 'check') console.log(ko ? '문서 검사 통과' : 'Source checks passed.');
}

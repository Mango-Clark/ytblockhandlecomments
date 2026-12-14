<!-- Generated from src/template templates by npm run build. Edit the templates instead. -->
# 변경사항

[English](../CHANGELOG.md) | [한국어](CHANGELOG.md)

모든 중요 변경 기록.

[Keep a Changelog](https://keepachangelog.com/ko/1.1.0/) 기반.
[Semantic Versioning](https://semver.org/lang/ko/spec/v2.0.0.html) 준수.

## [Unreleased]

### Added

- 없음

### Changed

- 없음

### Deprecated

- 없음

### Removed

- 없음

### Fixed

- 없음

### Security

- 없음

## [1.7.1] - 2026-12-15

### Added

- 내려받은 JSON·텍스트 차단 목록 백업을 파일에서 열어 내용을 확인하고 가져올 수 있습니다.
- dev 이력의 지정 커밋을 기준으로 릴리스를 생성할 수 있습니다.

### Changed

- 핸들과 UCID가 그대로인 페어 갱신을 묶어서 저장해 대량 갱신 시간을 줄였습니다.

- 임시 브랜치에서 릴리스를 빌드하고 개발용 결과물과 함께 dev에 병합하며, 중단된 병합이나 push를 릴리스 태그에서 재개합니다.

- 설정에서는 선택한 시간대만 표시하고 전체 검색 목록은 시간대 선택기를 열 때 생성합니다.

- 차단 목록의 선택 체크박스에서 화면 낭독기가 해당 규칙 이름을 읽습니다.

- TODO 직접 편집과 다음 커밋 포함 절차를 명확히 하고, 새 계획을 시작할 때 완료 항목을 정리합니다.

### Deprecated

- 없음

### Removed

- 없음

### Fixed

- 실패 핸들 복사가 끝난 뒤 실제 클립보드 결과를 표시합니다.

### Security

- 없음

## [1.7.0] - 2026-12-06

### Added

- 공개한 차단 댓글을 버튼으로 다시 숨깁니다.

- 차단 목록을 v3로 저장하고 유효한 이전 목록을 판올림하며, 중단된 페어 변경은 새로고침 후 이어서 처리합니다.

- API 키와 차단 목록을 제외한 앱 설정을 JSON으로 내보내고 불러옵니다.

### Changed

- 설정 가져오기가 실패하거나 취소되어도 저장하지 않은 입력이 유지되는지 검사합니다.

- 기여 안내와 생성된 TODO 안내에 계획만 갱신할 때의 직접 편집 절차를 명시합니다.

- 커밋된 유저스크립트를 빌드 결과와 비교하는 검사 명령을 추가합니다.

- 저널 항목을 핸들별로 묶어 대량 페어 가져오기에서 전체 목록 반복 검색을 줄입니다.

- WIKI·CHANGELOG·CONTRIBUTING의 10개 언어 범위를 설정하고 문서 생성 및 릴리스 처리를 확장합니다.

- `i18n-mason.toml`에서 영어 및 한국어 기여 안내 범위를 하나로 통합합니다.

- TypeScript 기본 지원이 없는 Node.js에서도 빌드, 배포 및 테스트 명령을 실행합니다.

- 가져온 설정의 탭 간 동기화와 각 화면 언어의 잘못된 v3 저장소 안내를 검사합니다.

- 설정 가져오기 저장 실패 안내와 상태 보존을 검사합니다.

- 설정 화면의 백업 내보내기, 확인 및 잘못된 파일 처리를 검사합니다.

- 잘못된 차단 목록 가져오기와 저장소 오류 안내를 모든 화면 언어에서 검사합니다.

- 페어가 없거나 비어 있는 차단 목록도 v3 백업 형식으로 내보냅니다.

- 페어 차단 규칙을 묶고 JSON·텍스트 백업에서 연결을 보존하며, 가져오기 충돌 시 UCID를 검증합니다.

### Deprecated

- 없음

### Removed

- 없음

### Fixed

- 마이그레이션 중 v3 차단 목록의 첫 저장이 실패하면 저장소 오류를 표시합니다.

- v3 백업에서 표기가 정확히 일치하는 충돌이 없으면 대소문자가 다른 페어를 오프라인으로 복원합니다.

- 저장된 API 키 테스트 결과에 시간 초과와 취소 상태를 보존합니다.

- 다른 탭의 변경으로 핸들 추가가 거부되면 저장 실패를 알립니다.

- 설정이 바뀌어도 중단된 페어 변경을 작업 당시 비교 설정으로 복구합니다.

- 대소문자를 무시하는 핸들 갱신에서도 다른 채널의 차단 규칙과 페어를 보존합니다.

- 빌드와 릴리스 검사에서 제공되는 영어·한국어 변경 이력 및 위키 템플릿을 사용합니다.

- 상대 경로로 지정한 한국어 변경 이력에도 한국어로 릴리스 노트를 초기화합니다.

- 화면 언어가 바뀌면 설정 가져오기 확인창도 갱신합니다.

- 화면 이동이나 새 파일 선택 후 이전 설정 가져오기가 실행되지 않도록 수정합니다.

- 레거시 차단 목록 규칙과 동기화 revision을 사용 전에 검증하고 잘못된 원본을 보존하며 복구 방법을 표시합니다.

- 알 수 없는 차단 목록 저장 버전을 판올림 중 덮어쓰지 않고 쓰기를 차단합니다.

- 잘못된 차단 목록 JSON은 항목을 적용하기 전에 전체 거부합니다.

### Security

- API 키 테스트 기록과 페어 진단에는 오류 분류 및 HTTP 상태를 표시하고 응답 원문은 제외합니다.

## [1.6.0] - 2026-11-30

### Added

- 버전 끝에 `+`가 붙는 개발판을 별도로 설치하고 `dev` 브랜치에서 업데이트할 수 있게 함.
- 차단된 채널 행에서 stale·mismatch·unverified의 저장 근거와 원인 기록이 없는 경우를 설명합니다. UI 10개 언어를 지원합니다.
- 현지화 국가명·IANA 도시명·주요 약어·현재 UTC 오프셋 검색과 키보드 선택을 지원하는 콘솔 시간대 목록을 추가했습니다. 기존 시스템·고정·직접 입력 설정은 유지합니다.
- UI·README에 일본어·독일어·중국어 간체/번체·프랑스어·브라질 포르투갈어·러시아어·인도네시아어 번역과 공통 번역 기여자 목록을 추가했습니다.

- 저장소 작업 흐름, 문서, 커밋, 검증을 안내하는 영어·한국어 기여 가이드를 추가했습니다.
- 최초 생성·갱신·차단 즉시 생성의 독립 조회 정책과 설정 섹션 이동 메뉴.

### Changed

- 현재 릴리스 이후 개발 상태를 VERSION과 생성 userscript·문서에 `1.5.4+`로 표시합니다. 기존 `v1.5.4` 릴리스 태그는 유지합니다.
- 릴리스 태그는 기본 버전을 유지하고 bump 후 dev에 `a.b.c+` 개발 버전을 커밋합니다. 빌드는 + 표기를 지원하며 버전 비교는 기본 번호를 사용하고, master 승격은 릴리스 태그를 대상으로 합니다.
- 영어 외 문서와 대응 템플릿을 `docs/` 아래 언어별 폴더로 정리했습니다. 언어·문서의 상대 링크와 릴리스의 한국어 changelog 처리도 새 경로를 사용합니다.
- 10개 로케일 선택과 브라우저 기반 자동 선택·영어 fallback을 제공합니다. 기존 한영 선택을 유지하며 번역은 공통 타입 계약을 따릅니다. 번역 README도 트랜잭션 생성·릴리스 대상에 포함됩니다.
- README·기여 안내에 최신 페어링·설정 동작과 번역 작업 방식을 반영했습니다.

- 설정 8개 섹션을 상단 제목·세로 옵션·설명·버튼 구조로 통일하고 표시·테마를 합쳤으며 로그 아래 진단을 유지했습니다.

- 고정 UCID에서 최신 handle을 조회해 이전 handle 규칙을 교체합니다. UID 명칭·저장 및 동기화 메타데이터를 UCID 필드로 변환하며 리비전·삭제 표식을 보존합니다.
- 설정에 정책·API 키, 차단목록에 페어 실행·상태·결과를 통합하고 입력·목록 상태를 보존합니다.
- 양방향 조회·변환·충돌·취소·부분 저장 복구를 회귀 테스트로 확인합니다.

### Deprecated

- 없음

### Removed

- 별도 저장 UID 존재 확인·이전 handle 재조회·갱신 검사 강제 토글·페이지 조회의 API 키 필수 조건.

### Fixed

- 페어 handle 이름 변경 실패를 복구할 때 다른 탭의 최신 차단 목록 초기화를 유지합니다.
- 대소문자 구분을 다시 켜면 저장된 페어의 모든 표기를 복원합니다.
- 페어 규칙 삭제 실패를 복구할 때 다른 탭의 최신 변경을 유지합니다.
- 릴리스 변경 이력의 날짜를 실행자의 현지 날짜로 기록.
- YouTube 댓글의 작성자 배지에 핸들이 중복 표시돼도 한 번만 읽고, 댓글 요소 재사용 시 화면에 표시된 작성자와 충돌하는 이전 작성자 정보를 무시.
- 완료 시에만 기록하던 페어 작업에 시작·실행 중 로그를 추가했습니다. 식별정보·원문 응답 없이 항목/요청 번호, 방향, 페이지/API 시도와 fallback, 캐시·HTTP·메타데이터 결과, 대상 제외, 저장 실패를 기록합니다.
- 브라우저 Verbose 필터 없이도 활성화한 debug·테스트 로그가 표시됩니다. 설정에서 이벤트 수준과 부가정보 양을 구분해 설명하고, 댓글 식별정보 없이 정상 관찰자 연결을 debug 이벤트로 기록합니다.
- 비활성 페이지 이동 버튼이 로딩 중처럼 보이지 않으며 한 페이지일 때 이동할 수 없는 이유를 안내합니다. 페어 작업과 새 handle별 결과에 조회 방향을 표시하고, 갱신 중 UCID가 없으면 생성 방향을 사용함을 설명합니다.
- UCID 감지·페어링 옵션을 개별 행으로 분리해 배치 충돌을 수정하고, 좁은 화면의 입력창 넘침과 사용자 지정 갱신 주기 초안 보존을 정리했습니다.

- 대기 중 완료된 페어의 재조회를 방지하고 일시 저장 실패 후 재시도와 관련 규칙만 복구하는 경로를 보완했습니다.
- 영상이나 페이지 루트가 바뀌면 이전 탐색이 시간 초과된 경우에도 댓글 영역을 다시 탐색하도록 수정.
- YouTube가 댓글 요소를 재사용할 때 다른 차단 댓글에 펼침 상태가 넘어가지 않도록 수정.
- 텍스트 백업에서 여러 줄 정규식을 보존하고 기존의 쉼표 구분 혼합 입력을 유지.
- 정규식 자동 추가 핸들을 댓글 배치마다 한 번에 저장하고, 핸들 모드에서는 저장된 규칙을 같은 배치의 대소문자 변형에 적용.
- 매칭과 키워드 도움말을 선택한 차단 방식 및 기본 설정과 일치시킴.
- 검증에서 테스트나 빌드를 실행하기 전에 커밋된 생성물과 현재 소스가 일치하는지 검사.
- 스크립트를 번들할 때 API 상태 메시지, 페어 결과, 다운로드 로그의 공백을 보존.
- 릴리스 변경 전에 인수, 대상 브랜치 버전, master 작업 트리 사용 여부를 검사.
- 별도 빌드와 릴리스를 직렬화하고, 릴리스의 브랜치 전환 훅과 커밋 훅에서 검증과 빌드를 실행할 수 있게 함.
- 릴리스 템플릿과 생성물을 모두 준비한 뒤 함께 기록.
- 릴리스 브랜치와 태그, 선택한 master 갱신을 한 번의 원자적 푸시로 게시.
- 실패한 페어 조회를 결과에 표시하고, 응답 본문을 읽는 중에도 조회를 중단합니다.
- 저장된 핸들의 원래 대소문자를 보존하고, 대소문자 설정을 바꾼 뒤에도 삭제한 차단 규칙이 다른 탭에서 복원되지 않도록 수정.
- 조회 중 원래 handle 규칙을 삭제하거나 다시 등록하면 이전 페어 조회 결과를 폐기하며, 저장소는 결과를 적용할 때만 다시 읽습니다.
- 삭제한 handle의 모든 대소문자 변형에 연결된 UID 규칙을 제거하고 다른 페어가 참조하는 UID는 유지합니다. 페어 메타데이터 저장 실패를 표시하고 차단 목록 복구를 시도합니다.
- 설정 초기화 확인에 키워드 자동화, 로깅, 채널 조회도 초기화된다고 표시함.
- 공개 채널 페이지만 조회하는 페어 작업은 API 키 없이 실행하며, 갱신할 필요 없는 최신 페어는 건너뜀.
- 설정의 API 테스트와 차단 목록의 페어 작업 상태를 각각 관리하고 키 변경 후 도착한 API 테스트 결과를 폐기함.
- 대소문자를 구분해 다른 handle을 삭제할 때 기존 대소문자 무시 키에 남아 있는 활성 페어를 유지합니다.
- 영상 이동 또는 댓글 영역 연결 후 이전 댓글 탐색 루트 참조를 해제.

### Security

- 댓글 자체와 작성자 영역에서 신원을 확인해 본문 멘션이나 답글이 다른 댓글의 차단·자동 싫어요를 일으키지 않도록 수정.
- minimatch, smol-toml, KaTeX 보안 권고를 해결한 버전으로 Markdown 린트 의존성을 갱신.
- YouTube 문서에 API 키를 표시하지 않음. 설정에서는 저장 여부를 표시하며 새 키 입력에는 브라우저 입력창을 사용함.

## [1.5.4] - 2026-09-19

### Added

- 댓글 작업 분할·검색 지연·자동 페어 조회 중단·수동 페어 순차 처리를 적용하는 선택형 저성능 모드 추가.
- 차단 목록·페어 결과를 일반 모드 100개, 저성능 모드 50개씩 표시하고 페이지 간 선택을 보존.
- 저장 항목 상태·콘솔 미리보기·테스트 출력·빈 상태 동작·확인 후 삭제를 포함한 그룹별 로그 설정 추가.

### Changed

- 생성 userscript와 Markdown 출력을 staged transaction으로 게시하고 write·rename 실패 시 rollback하도록 개선했으며 `--check`는 계속 read-only로 유지.
- 목록 rendering 동작은 유지하면서 manager selection과 view cache 무효화를 `12a` list 경계 뒤로 이동.
- public manager 진입점과 행 상호작용을 유지하면서 manager 목록 행 rendering을 typed `12a` list 경계 뒤로 이동.
- manager runtime의 open-ended index signature를 제거하고 app·보존 view state 필드를 명시적으로 선언.
- logging 설정의 validation·저장·retention 정리 결과를 `12b` 기능 경계 뒤로 이동하고 runtime의 표시·메시지 동작은 유지.
- 공개 manager wrapper와 기존 lifecycle 동작은 유지하면서 pair 결과 목록·다이얼로그 표시를 `12d` 기능 경계 뒤로 이동.
- 공개 `BlockListManager` 진입점과 다이얼로그 동작은 유지하면서 manager import parsing·저장 count 처리를 `12c` 기능 경계 뒤로 이동.
- GM 읽기 상태를 missing·invalid·failed로 구분하고, failed baseline에서는 복구 전까지 쓰기·migration·remote merge를 막으며 시작 시 안전한 새로고침 진단을 표시.
- 페이지/API pair 조회에 제한 시간과 작업 범위 취소를 적용하고 timeout/cancelled 결과를 분리했으며, 관리자 창을 닫아도 공유 app 작업은 계속하고 해당 UI만 분리.
- pair metadata에 pair별 revision·삭제 tombstone·clear revision·scalar 충돌 순서를 적용하여 탭 간 상태가 수렴하도록 하고, 반복 remote merge를 멱등 처리하며 merge 저장 실패 시 복구.
- pair 갱신·API 테스트 결과 저장·차단 목록 import가 저장 실패를 명시적으로 반환하도록 개선하고, 성공 전용 후속 동작을 막으며 가능한 경우 부분 pair 변경을 복구.
- 문서 template 디렉터리를 `src/template/`로 변경하고 build·release 도구의 참조를 갱신.
- 차단 목록 controller가 선택·필터·페이지·cache·예약 검색 작업과 다이얼로그 정리를 소유하도록 개선하고, API 테스트·페어링 진행 상태를 독립 lifecycle과 작업 세대로 분리하여 겹친 작업의 정리를 보장하며, 폐기한 목록 상태를 비우고 닫기·재오픈 후 이전 결과를 무시.
- userscript와 문서 생성물을 교체하기 전에 완전히 작성하여 부분 생성물 노출을 막도록 개선.
- GM 저장소 오류 처리를 공통화하고 숫자 모듈 접두사를 읽기 순서 안내로 문서화했으며 전체 저장소 검증 명령을 추가.
- 공개 manager 진입점을 유지하면서 목록·설정·내보내기·페어링 기능 경계를 분리.
- 설정·목록의 중복 렌더링, 페어 요약 반복 계산, 차단 저장 복구용 복사, 저장 로그 상태 조회 비용을 줄임.

- matcher에 영향을 주는 설정을 별도로 추적하여 표시·테마·logging·pair 정책·API 설정 변경은 matcher를 재구성하거나 댓글을 재검사하지 않도록 개선.
- 하나의 toast live region을 재사용하고 userscript가 반복 주입되어도 stylesheet나 app runtime이 중복되지 않도록 개선.
- handle 조회 cache를 최근 사용한 결과 256개로 제한하고 알림을 렌더링할 때 pair 요약을 재사용.
- 필터만 바뀔 때 차단 목록 검색 index를 재사용하고 목록 행을 한 번의 DOM 작업으로 교체하여 대규모 규칙 관리를 부드럽게 개선.
- 댓글 mutation을 animation frame마다 묶고 화면 밖 매칭은 viewport 진입까지 미루며 댓글별 hot path 밖에서 매칭 설정을 cache.
- 인접 관리자 창을 오갈 때 차단 목록 검색·필터·유효한 선택·스크롤 위치를 복원하고 원클릭 필터 초기화를 추가.
- 같은 turn의 저장 로그 쓰기를 묶고 기존 배열을 revision 로그 상태로 migration하며 탭 간 동시 추가 병합과 보관 수 감소 즉시 정리를 적용.

### Deprecated

- 없음

### Removed

- 없음

### Fixed

- `RegExp.source`의 슬래시·줄바꿈 escape 확장으로 입력 길이 제한을 넘더라도 저장에 성공한 regex 규칙이 계속 적용되도록 수정하고 실행 시 검증에서 literal 백슬래시 의미를 보존.

- 규칙을 제거하면 화면 밖에서 숨겨진 댓글도 복원하고 분리되었거나 관찰이 끝난 댓글에 늦게 도착한 intersection callback을 무시하도록 수정.
- 기존 로그 ID를 항목 내용 기준의 고정 길이로 canonicalize하여 reload·trimmed snapshot·오래된 탭 쓰기 후 중복되지 않도록 수정.
- 묶음 로그 저장 실패로 optimistic 항목이 rollback되면 실시간 로그 상태도 실제 저장 상태로 복원.
- 실시간 로그 갱신을 로그 상태 컨트롤로 제한하여 관련 없는 dialog와 저장 전 설정 입력값이 다시 렌더링되지 않도록 수정.
- 달력 경계의 ISO week-year와 IANA 시간대 ordinal/week timestamp 계산 수정.

### Security

- 고정 반복 횟수라도 대안식 반복과 중첩 가변 반복을 거부하여 허용된 regex가 많은 handle을 검사할 때 관리자 화면을 멈추는 문제를 수정.

- 중첩 그룹·연속 반복을 이용한 regex safety 검사 우회로 브라우저가 멈추는 문제를 수정. 저장·가져오기 규칙과 탭 간 갱신을 포함해 매칭 전 보수적 복잡도 검사를 적용하며 지원하지 않는 표현식은 건너뜀.

- 민감한 진단 필드를 생략하고 JWT와 API 키 형태 문자열을 포함해 식별 가능한 자격 증명·식별자 값을 제거.

## [1.5.3] - 2026-08-21

### Added

- 없음

### Changed

- 없음

### Deprecated

- 없음

### Removed

- 없음

### Fixed

- 외부 사이트의 YouTube `/embed*` player frame에서 userscript가 실행되지 않도록 수정.

### Security

- 없음

## [1.5.2] - 2026-08-20

### Added

- 없음

### Changed

- bulk handle→channel ID pair 조회를 제한된 동시 요청으로 처리하고 결과 순서를 유지.

### Deprecated

- 없음

### Removed

- 없음

### Fixed

- 없음

### Security

- 없음

## [1.5.1] - 2026-07-28

### Added

- 없음

### Changed

- 큰 차단 목록의 반복 상태 조회가 느려지지 않도록 pair 메타데이터를 handle 기준으로 색인.

### Deprecated

- 없음

### Removed

- 없음

### Fixed

- 다른 pair 작업 실행 중 자동 UCID pair 생성 요청이 건너뛰어지는 문제 수정.

### Security

- 개발 도구에서 패치된 `brace-expansion`, `js-yaml` 버전을 강제.

## [1.5.0] - 2026-07-18

### Added

- 설정 dialog 기본 저장 선택지에 회색 `(기본)` 표시.
- 공개 YouTube 채널 페이지 기본 handle→channel ID 조회, 결과 cache, 명시적 API 조회/API fallback, 갱신 주기, 새 handle 조회 설정 추가.

### Changed

- 없음

### Deprecated

- 없음

### Removed

- 없음

### Fixed

- 기존 debug metrics에 개인정보 제외 page, comments host, extraction 진단 추가.
- 예상 밖 async 오류 후 API·pair control 복구. 겹친 pair 요청은 단일 실행으로 병합.
- 중첩 dialog keyboard·backdrop 동작을 최상위 dialog에만 전달. 닫은 뒤 opener focus 복원.
- YouTube 테마 탐색을 직접 `ytd-app` lifecycle 변경으로 제한. YouTube 테마 외 모드에서 theme observer 비활성화.
- Tampermonkey 쓰기 거부 시 기존 설정, 규칙, pair 메타데이터, API 키, 로그 유지. 성공 알림 대신 재시도 안내.
- migration된 v2 규칙 삭제/전체 초기화 후 legacy 차단 항목 재등장 방지.
- 탭 간 동시 차단 목록 쓰기의 추가 항목 유실 방지. 추가·삭제·전체 초기화 충돌의 결정론적 수렴.
- handle context menu 가로채기를 댓글 작성자로 제한. 다른 handle 링크는 YouTube 기본 context menu 유지.
- comment host 탐색의 넓은 page root fallback 제거. 실패 mutation 재시도 제한.
- Shorts 댓글 관찰을 단일 comment renderer 대신 안정적 panel에 연결.
- page-data와 History API 갱신용 page-key 중복 제거 YouTube SPA 감지 추가.
- fallback channel ID 추출 경로와 pair mode 댓글 channel ID 미검출 진단 추가.
- YouTube가 comment DOM node를 새 댓글 identity에 재사용할 때 keyword·자동 싫어요 재적용.

### Security

- 없음

## [1.4.0] - 2026-07-12

### Added

- 필수 `origin/dev` push 후 `master` fast-forward 및 선택적 push 릴리스 스크립트 옵션 추가.

### Changed

- 없음

### Deprecated

- 없음

### Removed

- 없음

### Fixed

- YouTube 테마 관찰자가 userscript 테마 클래스 변경에 재반응해 페이지를 반복 갱신하던 문제 수정.

### Security

- 없음

## [1.3.0] - 2026-07-11

### Added

- 로그 payload용 V0-V5 진단 상세도 설정.
- 차단 목록 내보내기 dialog에 JSON/텍스트 파일 다운로드와 목록 복귀 동작.
- 키워드 자동 처리 선택사항별 설명.
- 정규식 규칙·세부 키워드 설정용 차단 및 키워드 자동 처리 통합 창.
- 기기설정, yt설정, 반전, 커스텀 포함 userscript UI 테마 선택.

### Changed

- 설정 매칭 그룹 위 간격 추가. 설정 초기화는 파괴적 작업으로 강조.
- 설정에는 키워드 자동 처리 전체 on/off만 유지. 세부 설정은 통합 창으로 이동.

### Deprecated

- 없음

### Removed

- 없음

### Fixed

- 재사용/지연 생성 YouTube popup에도 댓글 `⋯` 메뉴 항목 중복 없이 재주입.

### Security

- 없음

## [1.2.0] - 2026-07-11

### Added

- 로컬 로그 보관·브라우저 console 로그 독립 설정, 로그 수준/보관 수, 텍스트 파일 다운로드 추가.

### Changed

- 없음

### Deprecated

- 없음

### Removed

- 없음

### Fixed

- 없음

### Security

- 없음

## [1.1.0] - 2026-07-11

### Added

- 기본 `handle` 규칙/UCID pair `id` 규칙 선택 신원 차단 방식.
- 저장 UCID 확인/handle 재조회 선택 pair 갱신 검사.
- 댓글 본문, 작성자 handle, 고정 표시 문구용 키워드 자동 처리.

### Changed

- pair 최초 생성은 갱신 검사 설정과 무관하게 handle에서 UCID 조회.
- 키워드 동작의 댓글별 중복 실행, 차단 목록·pair 요청 중복 방지.

### Deprecated

- 없음

### Removed

- 없음

### Fixed

- 없음

### Security

- 없음

## [1.0.2] - 2026-07-11

### Added

- console 로그 prefix, 선택적 시간 표시, ISO/직접 시간 형식, timezone 선택.

### Changed

- 설정 dialog를 그룹화된 컨트롤·설명·자동 저장 안내 포함 카테고리 목록 레이아웃으로 변경.

### Deprecated

- 없음

### Removed

- 없음

### Fixed

- 없음

### Security

- 없음

## [1.0.1] - 2026-07-04

### Added

- API 키 테스트와 pair 생성/갱신의 API 응답 대기 중 loading bar 표시.
- 설정 dialog↔차단 목록 이동 버튼.
- 글자 크기·UI 크기 각각 5단계 설정.

### Changed

- 없음

### Deprecated

- 없음

### Removed

- 없음

### Fixed

- 차단 목록 dialog의 기존 설정, API, pair 섹션을 실제 본문에 연결.

### Security

- 없음

## [1.0.0] - 2026-07-04

### Added

- 없음

### Changed

- 읽기 쉬운 `src/` source slice를 JavaScript→TypeScript로 변경. 생성 userscript 출력 유지.
- Node test runner workflow 유지, test file JavaScript→TypeScript 변경.
- 기존 npm command 유지, build/version script JavaScript→TypeScript 변경.
- userscript build가 명시적 TypeScript module을 esbuild로 bundle. 생성 출력은 ESLint 대상 제외.
- split userscript file을 단일 strict module로 처리하지 않도록 source, script, test file TypeScript project 경계 추가.
- source, script, test TypeScript check용 project `typecheck` script 추가.

### Deprecated

- 없음

### Removed

- 없음

### Fixed

- 없음

### Security

- 없음

## [0.9.0] - 2026-06-24

### Added

- 차단 댓글 표시 방식: 완전 차단/대체 문구/클릭해서 보기.
- 확인 팝업 후 앱 표시/매칭 설정 초기화 버튼.

### Changed

- 설정 dialog 관련 컨트롤을 쉽게 훑도록 그룹화.

### Deprecated

- 없음

### Removed

- 없음

### Fixed

- 차단된 상위 댓글 thread가 하위 답글까지 숨기거나 자동 싫어요를 누르던 문제 수정.

### Security

- 없음

## [0.8.0] - 2026-06-23

### Added

- 차단 댓글 자동 싫어요 3단계: 안함/새로 숨길 때만/숨긴 상태에서 항상.

### Changed

- 자동 싫어요 기본값을 안함으로 변경.
- 한국어·영어 i18n dictionary를 별도 source file로 분리.

### Deprecated

- 없음

### Removed

- 없음

### Fixed

- 없음

### Security

- 없음

## [0.7.0] - 2026-06-18

### Added

- API, UCID detection, regex 자동 추가, debug counter용 별도 설정 dialog.
- regex 매칭 handle 자동 추가 옵션. 같은 채널의 이후 댓글은 regex보다 handle 매칭 우선.

### Changed

- 없음

### Deprecated

- 없음

### Removed

- 없음

### Fixed

- 공유 UCID 삭제 시 다른 pair가 같은 UCID를 사용하면 관련 규칙 유지.
- 원격 `blocked_v2` 동기화 시 로컬 재정규화·중복 제거.
- watch 페이지 pair 검토 배너를 `나중에` 또는 최근 pair 검사 후 stale 주기 동안 숨김.
- 잘못된 import는 검증 실패 표시를 위해 열린 상태 유지.

### Security

- API fetch에 `referrerPolicy: 'no-referrer'` 적용.
- `JSON.parse` 전 import 텍스트 크기 제한.
- 붙여넣은 API key를 저장 전 정규화.

## [0.6.0] - 2026-05-20

### Added

- 외부 의존성 없는 `node:test` 기반 회귀 테스트 하네스·로컬 DOM shim.
- pair 실행 결과 필터/정렬, 실패 handle 복사/내보내기 helper.
- YouTube Data API quota 테스트 반복 실패 시 구조화된 quota 안내.
- 루트 userscript 배포 파일 생성/검증용 무의존성 build/check 스크립트와 역할별 `src/` 소스 파일.

### Changed

- 관리자 검색, 대화상자 i18n refresh, pair 결과 disclosure 상태, 탐색 observer reset, pair update skip/force, regex safety/import literal 왕복 자동 테스트.
- build는 읽기 쉬운 소스를 `src/`에 유지하고 압축된 루트 userscript 생성.
- 지원 문서를 `docs/`로 이동, 내부 링크 갱신. 저장소 랜딩 페이지 루트 `README*.md` 유지.
- 펼친 regex 매칭 목록은 페이지 단위 표시, 해당 regex 행만 갱신.

### Deprecated

- 없음

### Removed

- 없음

### Fixed

- 없음

### Security

- 없음

## [0.5.1] - 2026-05-20

### Added

- 없음

### Changed

- UCID mismatch 시 오래된 저장 UCID 규칙을 최신 조회 UCID로 교체.

### Deprecated

- 없음

### Removed

- 없음

### Fixed

- plain-text regex import가 export된 `/pattern/flags` literal과 escaped slash 패턴 수용.

### Security

- 댓글 매칭·관리자 scan 중 catastrophic user regex의 페이지 정지 위험 완화: regex pattern, flag, 대상 길이, 휴리스틱 safety 검사.

## [0.5.0] - 2026-05-20

### Added

- 관리자 대화상자에 현재 userscript 버전 표시.

### Changed

- 기본 `Update Pair`는 stale 주기 전 fresh verified pair를 건너뜀. 선택 handle bulk update는 명시적 요청으로 강제 갱신 유지.

### Fixed

- 영상 탐색 시 임시 댓글 observer·메타데이터 캐시 초기화. 긴 YouTube 세션에서 분리된 댓글 DOM 노드 유지 방지.

## [0.4.0] - 2026-04-12

### Added

- handle 대소문자 구분 설정용 새 저장소 `app_settings_v1`
- 차단 목록 row 체크박스, 현재 필터 결과 전체 선택, 선택 개수 표시
- 관리자 대화상자에 `all|handle|id|regex` 타입 필터와 handle 태그 필터
- 선택 항목 삭제와 선택 handle 대상 pair 생성/갱신 bulk action
- 인덱스 기반 substring 관리자 검색
- regex 행 매칭 handle 개수, inline 확장, matching-handle 선택
- 관리자·watch 페이지 후속 dialog에 handle별 pair 실행 상세 결과
- `youtube_data_api_v3_config`에 API 키 테스트 진단 결과 저장
- 실시간 i18n 갱신용 menu 재등록·dialog refresh hook
- 사용자 스크립트 grant에 `GM_unregisterMenuCommand`

### Changed

- handle 규칙은 저장 casing 보존, `handleCaseSensitive` 설정에 따라 비교
- pair 메타데이터 매칭도 차단 규칙과 같은 handle 비교 정책 적용
- 관리자 대화상자에 handle 대소문자 섹션·확장 목록 유지보수 툴바
- `app_settings_v1`·`lang` 변경도 탭 간 동기화
- API 설정 저장소를 v2로 확장, 마지막 키 테스트 결과 유지
- watch 페이지 pair 배너에서 update 후 상세 결과 즉시 표시
- 관리자 대화상자의 visible/selected 규칙 계산을 공유 렌더 단위 view state로 정리
- regex 행 매칭은 dialog-session 캐시 사용. 전체 match 배열은 expand 또는 `Select matching handles` 때만 계산
- selection-only 동작은 규칙 목록 DOM 전체 재생성 없이 보이는 checkbox, counter, bulk action 상태만 갱신
- 댓글 숨김 page pipeline을 `/watch` 전용에서 `/watch`와 `/shorts/<id>` 지원으로 확장
- 명시적 page-mode helper 기반 page sync·comments host discovery 재구성
- Shorts도 기존 comment matching/mutation 경로 재사용. pair banner는 watch-only 유지

### Fixed

- 댓글 DOM 텍스트와 `/@...` 링크에서 추출한 handle의 case-sensitive 모드용 exact casing 유지
- 태그 필터 시 무관한 `id`/`regex` 행 노출 방지, 해당 handle만 표시
- 새 `pair_meta_v1` 저장소 기반 선택적 UCID 감지 토글
- 관리자 대화상자에 handle↔UCID pair 생성·갱신 액션
- 차단 handle의 pair 상태 배지·메타데이터 표시
- stale/mismatch 항목 시 pair 검토 유도 watch 페이지 배너
- pair 메타데이터 탭 간 동기화
- 관리자 대화상자에 로컬 전용 YouTube Data API v3 API 키 저장
- pair 생성/갱신에 `channels.list`의 `forHandle` 필터 사용
- 관리자 대화상자 UCID 섹션, pair 요약 카드, pair 검사 시각 확장
- UCID 조회를 채널 페이지 스크래핑에서 사용자 제공 API 키 호출로 변경
- `id` 규칙 매칭을 UCID 감지 토글에 따라 동작하도록 변경
- `handle` 규칙 제거 시 연결 UCID 규칙·pair 메타데이터도 제거
- API 키 저장 전 관리자 pair 액션 비활성화
- 문서를 API 키 기반 UCID 흐름·로컬 전용 키 저장 방식에 맞게 갱신
- UCID 조회/pair 검증 실패 시 handle-only 차단 fallback 유지
- UCID 조회의 YouTube 채널 페이지 HTML 구조 변화 내성 개선
- regex 행 선택 시 전체 목록 재렌더 방지, `Select matching handles` 지연 주원인 제거
- 같은 상호작용 내 search/selection 상태 중복 계산 감소
- watch-only page gating으로 누락된 Shorts 차단 댓글·대댓글 숨김 지원
- storage 변경 시 현재 comments host 기준 refresh. 연결된 Shorts에서 block 직후 즉시 숨김 반영

## [0.3.0] – 2026-04-07

### Added

- `window.__ytCommentBlockerPerf`로 확인 가능한 가벼운 성능 카운터

### Changed

- 전체 페이지 대신 watch 페이지·comments host만 댓글 관찰
- 넓은 subtree 재스캔 대신 영향받은 댓글 루트만 증분 처리
- 댓글별 handle/channel 메타데이터를 노드 단위 캐시, `IntersectionObserver.observe()` 중복 등록 방지

### Fixed

- 전역 DOM 감시·반복 댓글 재스캔으로 인한 YouTube UI 지연 감소

## [0.2.4] – 2025-08-17

### Added

- 사용자 스크립트 메타데이터: `@homepage`

### Changed

- 사용자 스크립트 메타데이터: `@namespace` 수정

## [0.2.3] – 2025-08-17

### Fixed

- 새로고침 없이 즉시 차단/해제 반영. 새로고침 시 기존 댓글 노드 재평가, 업데이트 방해 캐시 가드 제거.

## [0.2.2] – 2025-08-15

### Changed

- 문서: README(영문/한국어) 표시 버전 v0.2.2
- 문서: 원클릭 설치 raw URL·메타데이터 섹션
- 문서: 언어 전환 시 열린 UI 안내 명확화

## [0.2.1] – 2025-08-15

### Added

- 차단 목록 대화상자에 정규식 직접 입력 폼
- regexr.com 연결 “정규식 만들기/테스트” 버튼
- 스크롤 독립 상단 고정(Sticky) 정규식 툴바

### Changed

- 정규식 영역 버튼 높이 축소
- README/변경사항에 양방향 언어 링크바
- 사용자 스크립트 @namespace 및 @updateURL/@downloadURL을 GitHub로 갱신

## [0.2.0] – 2025-08-15

### Added

- 채널 ID 기반 차단(가능 시 ID 우선, 핸들 폴백)
- 핸들 정규식 차단(검증·가져오기/내보내기)
- i18n(한국어/영어)·접근성(ARIA, aria-live) 개선
- IntersectionObserver 기반 가시성 처리·WeakSet 노드 캐싱
- 언어 전환 Tampermonkey 메뉴

### Changed

- 저장소를 v2 스키마로 업그레이드 `{version:2, items:[{type:'id'|'handle'|'regex', ...}]}` (자동 마이그레이션)
- 인라인 스타일 대신 클래스 토글로 일괄 업데이트

### Fixed

- rAF 디바운스·스코프 기반 새로고침으로 불필요한 전체 스캔 감소

## [0.1.5] – 2025-08-15

### Fixed

- 탭 간 동기화 최적화: 원격 업데이트 수신 시 재쓰기 방지, 다중 탭 동기화 이벤트 연쇄·지연 해결

### Changed

- 차단 목록 불변 시 중복 저장 방지

## [0.1.4] – 2025-08-14

### Changed

- 차단 목록 다이얼로그 가져오기/내보내기/닫기 버튼을 스크롤 없이 항상 표시

## [0.1.3] – 2025-08-14

### Changed

- 기본 다이얼로그 UI 확대, 가독성 향상

### Fixed

- 차단 목록 내보내기 다이얼로그 너비 확장
- 내보낸 텍스트의 핸들별 줄바꿈 표시

## [0.1.2] – 2025-08-08

### Added

- 사용자 스크립트에 `@updateURL`과 `@downloadURL` 메타데이터
- 저장소 버전 관리, 위임 컨텍스트 메뉴 이벤트, 탭 간 동기화, JSON 가져오기/내보내기 문서화

### Changed

- README 영어 재작성·한국어 번역본 추가

## [0.1.1] – 2025-08-08

### Fixed

- README의 "Tampermonkey" 철자 수정

## [0.1.0] – 2025-08-08

### Added

- 클래스 기반 OOP 구조로 전체 리팩토링
- 자동 메뉴 주입을 `MenuEnhancer` 클래스로 분리
- 차단 목록 내보내기에 JSON·줄바꿈 텍스트 포맷
- JSON 스키마·다중 포맷 가져오기
- 버전 저장 키 `blockedHandles_v1` 도입, 레거시 `blockedHandles` 자동 마이그레이션
- `GM_addValueChangeListener`로 탭 간 동기화
- 핸들 소문자 정규화
- 포커스 트랩 적용 다이얼로그
- MutationObserver·requestAnimationFrame 기반 디바운스 성능 향상

### Changed

- DOM 직접 바인딩→위임 이벤트 처리
- 목록 UI 동적 렌더링

### Deprecated

- `blockedHandles` 키 유지, 내부 미사용

### Fixed

- 일부 댓글 스레드 차단 누락 해결

### Security

- 다이얼로그에 텍스트 노드 우선 사용, XSS 위험 감소

## [0.0.1] – 2025-07-06

### Added

- 댓글 작성자 `@handle` 우클릭 차단/해제
- 실시간 댓글 차단용 `MutationObserver`
- 차단 핸들 확인·해제 팝업 목록 UI
- 줄바꿈 텍스트 차단 목록 내보내기/가져오기
- Tampermonkey 메뉴 명령 2개:
  - 🔍 차단 목록 관리
  - 🗑️ 차단 목록 초기화
- 커스텀 토스트 알림·간단한 다이얼로그 UI

<!-- Generated from src/template templates by npm run build. Edit the templates instead. -->
# 📌 YouTube Comment Blocker — v1.6.0+

[English (US)](../../README.md) | [한국어](README.md) | [日本語](../ja-jp/README.md) | [Deutsch](../de-de/README.md) | [简体中文](../zh-cn/README.md) | [繁體中文](../zh-tw/README.md) | [Français](../fr-fr/README.md) | [Português (Brasil)](../pt-br/README.md) | [Русский](../ru-ru/README.md) | [Bahasa Indonesia](../id-id/README.md)

- 설정 화면에서 앱 설정을 JSON으로 내보내거나 불러옵니다. API 키, 언어, 차단 목록과 페어 정보는 제외됩니다.

YouTube 시청·Shorts 페이지에서 채널 기준으로 댓글을 숨기는 Tampermonkey 사용자 스크립트입니다. 핸들·UCID·정규식 규칙, 자동화와 로컬 저장소를 제공합니다.

## 설치·사용

1. [Tampermonkey](https://www.tampermonkey.net/)를 설치합니다.
2. 아래 raw URL을 열거나 새 사용자 스크립트에 `ytblockhandlecomments.js`를 붙여 넣습니다.
3. YouTube 시청·Shorts 페이지에서 댓글 작성자의 핸들을 우클릭하거나 댓글 `⋯` 메뉴로 채널을 차단·해제합니다.
4. Tampermonkey의 스크립트 메뉴에서 차단목록·설정·UI 언어를 엽니다.

<https://raw.githubusercontent.com/Mango-Clark/ytblockhandlecomments/refs/heads/master/ytblockhandlecomments.js>

[개발판 설치](https://raw.githubusercontent.com/Mango-Clark/ytblockhandlecomments/refs/heads/dev/ytblockhandlecomments.js). 개발판 버전은 `+`로 끝나며 설정은 별도로 저장됩니다. 한 번에 한 판만 켜세요. 버전이 같은 새 빌드는 같은 URL에서 다시 설치하세요.

## 기능

- **차단:** 기본 핸들 규칙, 선택적 UCID 페어 규칙, 독립된 정규식 규칙과 핸들 대소문자 구분을 지원합니다. 댓글 작성자 상호작용만 확장합니다.
- **댓글·자동화:** 숨김·회색 대체·클릭 공개, 자동 싫어요, 정규식 자동 추가, 본문·핸들·고정 라벨의 키워드 검사와 선택 동작을 지원합니다. 재사용된 댓글 노드도 다시 처리합니다.
- **차단목록:** 검색·유형/태그 필터·선택·일괄 작업, JSON/텍스트 가져오기·내보내기·다운로드를 제공합니다. 정규식 일치 수·선택·펼침·페이지는 목록 전체 재생성 없이 처리합니다.
- **설정:** 차단 방식·댓글 처리·자동화·페어링·API 키·표시/테마·로그/진단·초기화의 8개 세로형 섹션입니다. 좁은 화면에서는 왼쪽 메뉴가 상단으로 이동합니다. 자동 저장과 기본값 표시를 지원합니다.
- **표시:** 글자·UI 크기 5단계와 밝음·어두움·시스템·반전 시스템·YouTube·반전 YouTube·사용자 지정 테마를 제공합니다. YouTube 기본 다크 상태로 동기화하며 색상은 스크립트 UI에만 적용됩니다.
- **성능:** 캐시된 매칭과 제한된 댓글 호스트 탐색을 사용하며 목록은 페이지당 100개입니다. 저성능 모드는 50개·작은 배치·검색 지연·순차 수동 페어링을 사용합니다. 생략된 자동 조회는 재실행하지 않습니다.
- **로그:** 로컬·콘솔 출력, 수준·보존 수·접두사·시간대·ISO/사용자 지정 시각, 테스트 출력·다운로드·확인 후 삭제·V0–V5 상세도를 제공합니다. 민감값을 숨기며 댓글별 매칭은 기록하지 않습니다.
- **상태:** 화면·언어 변경 시 입력 초안과 목록의 검색·필터·선택·페이지·스크롤을 유지합니다. SPA 이동은 임시 관찰자를 초기화하며 대화상자는 키보드 포커스를 관리합니다.

## UCID 페어링

1. 핸들 차단은 즉시 적용됩니다. 차단 즉시 페어 생성은 기본 켜짐이며 비동기로 실행하고, 실패 시 기존 차단·연결을 보존합니다.
2. 생성은 **handle → UCID**로 조회해 페어와 `id` 규칙을 저장합니다. 갱신은 **UCID → 최신 handle**로 조회하고 UCID를 유지하며 이전 핸들을 교체합니다. UCID가 없으면 생성 경로를 사용합니다.
3. 생성·갱신·차단 즉시 생성의 조회방식을 각각 채널 페이지만·공식 API만·페이지 우선 후 API로 설정합니다. 페이지 조회는 키가 필요 없고 API 요청은 저장된 키가 필요합니다.
4. UCID 매칭은 UCID 감지와 UCID 페어 규칙을 켭니다. 필요한 UCID 규칙이 생기기 전에는 핸들 모드를 사용하세요. 키워드 페어는 생성 정책을 사용하며 저성능 모드는 자동 조회를 멈추지만 수동 실행은 허용합니다.
5. 갱신 간격 또는 사용자 지정 초(최소 1초)를 선택합니다. 기본은 페이지 조회 10분·API 조회 1주입니다. 전체 갱신은 주기를 따르며 선택 항목 갱신은 강제 조회합니다.
6. 차단목록에서 페어 작업을 실행합니다. 상태·핸들별 결과·필터/정렬·실패 핸들 복사/내보내기·진행 표시·시청 페이지 배너를 확인하세요. API 키 테스트는 반복된 할당량 오류 안내를 제공합니다.
7. 페이지는 해당 채널 자체 메타데이터를 읽습니다. API 갱신은 일치하는 UCID와 `@handle` 형식 custom URL이 필요합니다. 누락·충돌·취소·조회 실패 시 기존 연결을 보존합니다.

## 언어

UI·README는 `en-us`, `ko-kr`, `ja-jp`, `de-de`, `zh-cn`, `zh-tw`, `fr-fr`, `pt-br`, `ru-ru`, `id-id`를 지원합니다. 설정 → 표시/테마 또는 Tampermonkey 언어 메뉴에서 선택합니다. 저장된 선택이 우선이며 자동은 브라우저 언어를 확인하고 미지원 시 `en-us`를 사용합니다.

지역 변형은 같은 지원 언어로 연결합니다(`en-GB` → `en-us`, `pt-PT` → `pt-br`). 중국어는 Hans/CN/SG → `zh-cn`, Hant/TW/HK/MO → `zh-tw`로 구분하며 `zh`는 간체입니다. 기존 `en`/`ko` 선택을 유지합니다. Wiki·changelog는 한영, 나머지 안내는 기존 언어를 유지합니다.

## 저장·개인정보

- `blocked_v2`: `handle`·`id`(UCID)·`regex` 규칙입니다. 텍스트 백업은 한 줄 정규식을 `/pattern/flags`로, 여러 줄 정규식을 한 줄짜리 JSON 항목으로 기록합니다.
- `pair_meta_v1`: UCID 연결·확인 정보, `app_settings_v1`: 설정, `youtube_data_api_v3_config`: API 키·테스트/할당량 정보, `lang`: 언어 선택입니다.
- 차단목록 백업에는 연결된 핸들과 UCID를 포함하고 API 키는 제외합니다. 키는 로컬 저장 후 공식 API 요청 시에만 전송합니다. 다운로드 로그는 UTC ISO 시각을 쓰고 저장 위치는 브라우저가 정합니다.
- 탭 동기화는 항목 리비전·삭제 표식으로 추가를 병합하고 삭제 규칙·로그가 돌아오지 않게 합니다. 읽기 실패 시 쓰기를 막고 저장 거부 시 이전 데이터를 보존합니다.
- 레거시 목록은 유효한 현재 데이터가 없을 때만 이전합니다. UID 필드는 저장소 키·리비전·삭제 표식·시각을 유지하며 UCID로 변환합니다. 업데이트 후 이전 버전 탭을 새로고침하세요.
- payload 스키마·콘솔 시각 토큰·구현 상세는 아래 Wiki에 설명합니다.

## 기본값

- 핸들 매칭·완전 숨김·자동 싫어요 꺼짐·즉시 페어 켜짐입니다. 신규 설치의 세 조회 정책은 모두 채널 페이지입니다.
- 글자·UI 크기는 3단계이며 2단계는 이전 크기입니다. 진단은 V3이며 V0/V1은 payload 생략, V2는 1필드·V3는 3·V4는 6·V5는 10개입니다.
- 저성능 모드·로그는 꺼짐입니다. 키워드는 대소문자를 구분하지 않고 기본으로 댓글 본문을 검사하며 활성화 전에는 동작하지 않습니다.
- 업데이트 시 기존 설정·사용자 지정 주기를 보존합니다. 조회·UI 언어 변경은 차단 규칙과 입력 초안을 초기화하지 않습니다.

## 제한·참고

- 페이지 조회는 비공식이며 YouTube HTML 변경 후 실패할 수 있습니다. 공식 API는 할당량을 사용하며 UCID 규칙 생성 후 매칭은 로컬입니다. 키 테스트는 고정 공개 채널을 조회합니다.
- 옛 핸들은 소문자로 저장됐을 수 있어 재저장·추가 후에만 정확한 대소문자 매칭을 보장합니다. 정규식은 핸들, 키워드는 선택 필드만 검사합니다.
- 정규식 길이·플래그·보수적 구조 복잡도를 검사하고 대상은 128자로 제한합니다. 댓글 처리는 지원 시청·Shorts 영역에 한정하며 페어 배너는 시청 페이지에만 표시합니다.
- YouTube/API 응답 원문·사용자 저장 내용·채널 식별자·프로토콜 필드·기계용 로그는 번역하지 않습니다. 임베드 플레이어는 제외하며 명시된 Tampermonkey 권한만 사용합니다.

## 문서

- Wiki: [English](../WIKI.md) / [한국어](WIKI.md)
- Changelog: [English](../CHANGELOG.md) / [한국어](CHANGELOG.md)
- 기여 안내: [English](../../CONTRIBUTING.md) / [한국어](CONTRIBUTING.md)
- [TODO](../TODO.md) / [리뷰 도우미](../ABOUT.md)

## 개발·검증

- `dev`에서 작업하고 `src/`의 역할별 TypeScript를 수정합니다. 숫자는 읽기 순서이며 실행은 ES import가 결정합니다. 공통 저장소는 `03a-gm-backed-store.ts`, 관리자는 `12a`–`12e`입니다.
- 생성된 README/docs 대신 `src/template/`을 수정합니다. `npm run build`는 번역 README와 압축된 `ytblockhandlecomments.js`를 트랜잭션으로 재생성하며 Tampermonkey는 루트 스크립트만 읽습니다.
- UI·README 10개 번역을 맞춥니다. `en.ts`는 메시지 계약, `locales.ts`는 언어명·README 경로·기여자, `i18n-mason.toml`은 언어 범위입니다. 치환값과 기계용 텍스트는 보존합니다.
- `npm run verify`는 lint·Markdown lint·typecheck·결정적 `node:test`·build·생성물 확인을 실행합니다. 각 명령은 개별 실행 가능하며 명시적으로 생략한 검사는 보고합니다.
- 소스·생성물을 Conventional Commit으로 함께 커밋하고 독립 리뷰를 받습니다. 명시적 승인 없이 버전 변경·push하지 않습니다. 릴리스는 `npm run bump:version -- <MAJOR.MINOR.PATCH>`를 사용합니다.

릴리스 태그는 `a.b.c`, bump 후 개발 버전은 `a.b.c+`를 사용합니다.

```sh
npm run lint
npm run lint:markdown
npm run typecheck
npm run build
npm run check:build
npm run verify
```

향후 선택적 브라우저 검증은 무의존 검증과 분리하며 자동 테스트는 실제 YouTube 세션을 요구하지 않습니다.

## 번역 기여자

- 한국어 - Mango-Clark
- 日本語 - GPT-6.1 Sol, GPT-6 Luna
- Deutsch - GPT-6.1 Sol, GPT-6 Luna
- 简体中文 - GPT-6.1 Sol, GPT-6 Luna
- 繁體中文 - GPT-6.1 Sol, GPT-6 Luna
- Français - GPT-6.1 Sol, GPT-6 Luna
- Português (Brasil) - GPT-6.1 Sol, GPT-6 Luna
- Русский - GPT-6.1 Sol, GPT-6 Luna
- Bahasa Indonesia - GPT-6.1 Sol, GPT-6 Luna

## 작성자

- **Mango_Clark**
- 라이선스: MIT

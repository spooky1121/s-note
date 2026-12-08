# Google Calendar 연동 구축 보고 · v2.321

Google Calendar OAuth와 서버 양방향 동기화, 기존 달력의 확장 API와 설정 화면을 실제 프로젝트에 구현했다. Google 인증정보가 없는 상태에서 실제 계정 연결·Google 일정 반영을 성공으로 표시하지 않는다.

## 현재 반영 상태

개발 브랜치는 `codex/google-calendar-sync-v2321`이며 기준 운영 커밋은 `e7a75157e7085f10cf3e1d116df73d241327c64e`(v2.320)이다. 새 Supabase Edge Function `google-calendar-sync` 버전 1을 배포했고 인증 없는 worker 요청이 HTTP 403으로 거부되는 것을 실제 확인했다. 이 함수는 기존 함수를 덮어쓰지 않았다.

배포된 Edge 파일 6개의 내용을 다시 읽어 검증한 빌드와 일치함을 확인했다. 운영의 일정·dataset·고객·미디어·직원 원본 5종의 전체 행 해시와 기존 일정/저장 RPC 5개의 본문 해시는 작업 전후 동일했다.

**운영 DB 마이그레이션과 운영 웹 배포는 보류 상태다.** Supabase 연결 도구의 마이그레이션 요청이 두 차례 응답 중단됐고, 이력·스키마·실행 상태를 다시 조회해 미적용임을 확인했다. 공식 Management API를 통한 대체 경로도 기존 환경 인증정보로 HTTP 401을 반환했다. 실패를 성공으로 기록하거나 운영 DB에 부분 적용하지 않았다. 기존 운영 웹사이트는 v2.320을 유지한다. 아래 SQL을 정상적인 프로젝트 관리자 경로로 적용하고 검증한 뒤 웹 배포를 진행할 수 있다.

## 구현한 동작

- S-NOTE 로그인과 별개의 Google OAuth 계정 연결·변경·해제, 기본 전용 캘린더 생성과 같은 Google 계정의 캘린더 재사용.
- 양방향, S-NOTE → Google, Google → S-NOTE 방향과 종류별 선택, 설명·장소 전송의 별도 동의.
- 개인 일정 등록·수정·삭제, 종일·기간·시간대·장소·알림·색상, 반복 시리즈와 개별 수정·취소.
- 실제 저장된 개인 일정·차량 매입일·계약일·판매일·고객 인도 예정일의 투영. 경리는 본인 개인 일정만 사용한다.
- 서버 대기열·동시 실행 lease·증분 Sync Token·Webhook 검증·Watch 갱신·주기적 보완 조회·지수 백오프·410 복구.
- 안정적인 이벤트 ID·고유 제약·버전·ETag·hash로 재시도와 중복·충돌을 처리하고 사용자에게 해결 선택을 제공한다.
- Google 업무 일정의 수정·삭제는 달력 표시용 override에만 반영하며 차량·계약·고객·회계 원본을 변경하지 않는다.
- 기존 하늘색 디자인의 설정 카드, 프로필 개인 연동 메뉴, 달력 상태 버튼, PC·모바일 화면. 경리의 기존 설정 메뉴 권한은 확대하지 않았다.

## DB와 보안

추가 SQL은 [20261208162944_google_calendar_integration.sql](../supabase/migrations/20261208162944_google_calendar_integration.sql)이다. 검증한 SHA256은 `11083dbbaf72e8c66e19db42afe6a9c9cc69c3ded834515915250d629140b87d`다.

`snote_google_calendar_private`에 `connections`, `account_calendars`, `oauth_states`, `event_details`, `schedule_exceptions`, `event_mappings`, `sync_state`, `sync_queue`, `sync_logs`, `webhook_channels`, `instance_ranges`, `instance_cache` 총 12개 테이블을 추가한다. RLS, 브라우저·service role의 직접 테이블 접근 차단, 좁은 RPC 권한, 사용자·상사·현재 세션 및 활성 소속 검증을 적용한다. 기존 일정 RPC 본문·자료 구조는 유지하고 v3 RPC를 추가한다.

Google scope는 `openid`, `email`, `calendar.app.created`다. State·브라우저 HttpOnly 쿠키·PKCE·OIDC nonce와 서명을 검증한다. Access/refresh token은 서버 AES-256-GCM으로 암호화하며 OAuth 시도와 사용자·상사·연결 세대에 결합한다. Client Secret·service role·토큰은 프런트엔드나 로그에 내보내지 않는다. 웹훅은 채널·리소스·검증 토큰 hash·메시지 번호를 확인한다.

설명·장소는 기본 전송 제외이며 업무 데이터는 허용한 모델·날짜 등만 사용한다. 인식 가능한 민감 문자열을 정제하지만 자유 입력 제목의 모든 개인정보를 완벽히 탐지한다고 주장하지 않는다. 원격 revoke 실패 시 로컬 동기화는 중단되며 Google 계정에서 권한을 직접 철회하는 절차도 문서화했다.

## 검증과 성능

Node.js 자동 테스트 250개, 격리 PostgreSQL SQL 테스트 26개, 실제 DB 응답 → 운영 달력 스토어 테스트 7개를 검증했다. 합성 계정으로 실제 앱 Chrome 4개 흐름과 1440/390/320 화면을 확인했다. 실제 Pages 라우터 빌드와 workerd 프록시·콜백·쿠키·Webhook 경로도 모의 외부 응답으로 검증했다. 세부 실행 범위와 미검증 항목은 [검증표](google-calendar-test-matrix.md)에 기록한다.

Google 모듈은 지연 로드하며 로그인·기존 화면의 필수 의존성으로 추가하지 않았다. 초기 화면에서 전체 Google 일정을 조회하지 않는다. 변경된 개인 일정·증분 Google 페이지·병합된 대기열을 처리하고 호출 수와 실행 기한을 제한한다. 달력의 기존 500ms 유휴 tick이 큰 일정 데이터를 반복 복사하던 작업도 제거했다. 운영 Google API 지연·대규모 계정 부하는 실측 전이다. 큰 응답은 실패로 표시하며 무제한 메모리 사용을 허용하지 않는다.

새 유료 서비스·상시 서버·런타임 외부 라이브러리는 추가하지 않았다. 기존 플랜 한도 내 추가 고정 요금 없이 운영하는 구성이며 사용량은 기존 계정에 합산된다. 5분 Cron tick은 30일 약 8,640회이고 Webhook·수동 요청이 추가된다. 실제 요금·쿼터·OAuth Testing의 7일 refresh 만료 정책은 [설정 안내](google-calendar-setup.md)를 따른다.

## 아침에 필요한 설정과 미검증 범위

1. 프로젝트 관리자 경로에서 위 DB SQL을 적용하고 기존 데이터 보존·RPC 권한·초기 Cron 비활성을 재확인한다. 연결 도구의 장애가 해소되기 전에는 운영 웹을 먼저 전환하지 않는다.
2. Google Cloud 프로젝트에서 Calendar API·OAuth 동의 화면·웹 클라이언트·테스트 사용자를 설정한다. 실제 지원 이메일과 공개 개인정보처리방침 URL도 준비한다.
3. Supabase Secrets에 Google Client ID·Secret, 별도 토큰 암호화 키·worker secret을 등록한다. 비밀값은 채팅·GitHub에 보내지 않는다.
4. Vault에 worker URL·동일 worker secret을 설정하고 문서의 프로젝트 관리자 함수로 예약 작업을 활성화한다.
5. 웹 배포 후 S-NOTE 본인 계정에서 Google 동의를 완료하고 관리하는 시험 일정으로 실제 양방향·반복·삭제·오프라인 동기화를 검증한다.

Redirect URI는 `https://s-note.kr/api/google-calendar-callback`, Webhook은 `https://s-note.kr/api/google-calendar-webhook`이다. 나머지 정확한 값과 순서는 [Google Cloud·Supabase 설정](google-calendar-setup.md)에 있다.

실제 Google OAuth·전용 캘린더 생성·API 반영·refresh·Watch 실수신/장기 갱신·스마트폰 Google Calendar 앱은 **미검증**이다. 기존 네이티브 Android 앱에 새 OAuth 화면을 추가한 것은 아니며 기존 JSON·RPC 계약을 보존했다. 실제 저장 날짜가 없는 정비·명의이전·금융 만기·광고 만료 등은 임의로 생성하지 않고 비활성 항목으로 안내한다. Google 변경이 열린 S-NOTE 화면에 즉시 push된다고 보장하지 않으며 기존 화면 재조회 경로로 반영한다.

## 롤백

[데이터를 보존하는 중지 SQL](google-calendar-rollback.sql)로 Cron·연결·대기열·채널을 중단한 뒤 직전 웹/서버 코드를 복원한다. 새 테이블·매핑·기존 일정·업무 자료는 삭제하지 않는다. 현재 운영 DB는 미적용이므로 DB 롤백을 실행할 필요가 없다. 운영 절차는 [운영과 롤백](google-calendar-operations.md)에 있다.

## 변경 파일

아래 목록은 이 기능의 소스·검증·설정·문서다. Edge의 `generated/`는 검증한 공용 모듈을 빌드 스크립트로 복사하며 Git에는 넣지 않는다.

- `.gitignore`
- `assets/dealer-scheduler-store.js`
- `assets/dealer-scheduler.css`
- `assets/dealer-scheduler.js`
- `assets/feature-loader.js`
- `assets/google-calendar-settings.css`
- `assets/google-calendar-settings.js`
- `docs/google-calendar-internal-contract.md`
- `docs/google-calendar-operations.md`
- `docs/google-calendar-release-v2321.md`
- `docs/google-calendar-rollback.sql`
- `docs/google-calendar-setup.md`
- `docs/google-calendar-sources.md`
- `docs/google-calendar-test-matrix.md`
- `functions/_shared/api-security.js`
- `functions/_shared/google-calendar-engine.mjs`
- `functions/_shared/google-calendar-google.mjs`
- `functions/_shared/google-calendar-model.mjs`
- `functions/_shared/google-calendar-proxy.mjs`
- `functions/_shared/google-calendar-repository.mjs`
- `functions/_shared/google-calendar-runtime.mjs`
- `functions/api/google-calendar-callback.js`
- `functions/api/google-calendar-webhook.js`
- `functions/api/google-calendar-worker.js`
- `functions/api/google-calendar.js`
- `index.html`
- `scripts/build-google-calendar-function.mjs`
- `snote-app-cloud.js`
- `snote-app-core.js`
- `supabase/config.toml`
- `supabase/functions/google-calendar-sync/.env.example`
- `supabase/functions/google-calendar-sync/index.ts`
- `supabase/migrations/20261208162944_google_calendar_integration.sql`
- `tests/api-security.test.mjs`
- `tests/google-calendar-app.browser.cjs`
- `tests/google-calendar-cloud-bridge.test.cjs`
- `tests/google-calendar-db-store.test.cjs`
- `tests/google-calendar-engine.test.cjs`
- `tests/google-calendar-google.test.cjs`
- `tests/google-calendar-model.test.cjs`
- `tests/google-calendar-proxy.test.cjs`
- `tests/google-calendar-repository.test.cjs`
- `tests/google-calendar-runtime.test.cjs`
- `tests/google-calendar-scheduler-store.test.cjs`
- `tests/google-calendar-ui.browser.cjs`
- `tests/google-calendar.sql.cjs`
- `tests/google-calendar.workerd.cjs`

# Google 캘린더 연동 재개 · v2.351

운영 v2.350의 검색창·모바일·공유 차량·문서·권한 기능을 보존하면서 기존 Google Calendar 초안을 통합했다. 관리자·딜러·경리는 각자 별도 Google 계정으로 자신의 일정만 연결한다. S-NOTE 로그인 이메일과 Google 이메일이 같을 필요는 없다. 운영자 전용 콘솔은 달력 대상이 아니다.

## 완료한 구축

- 설정의 Google 연결·계정 변경·연동 해제·이메일/상태/마지막 동기화·수동 동기화·3가지 동기화 방향·업무 종류 선택. 경리는 개인 달력/프로필 진입 경로를 사용한다.
- 기본 대상은 앱이 생성하는 **S-NOTE 업무 일정** 보조 캘린더다. 기존 기본 캘린더 전체를 읽지 않는다.
- 신규/수정/삭제·종일/시간·반복/예외·장소·알림·지원 색상 변환, Seoul/UTC, 이벤트 ID 매핑·ETag/CAS·중복 방지·충돌 보존.
- 서버 대기열·OAuth 갱신·검증된 Watch/Webhook·증분 cursor·Watch 재등록·지수 재시도·보완 동기화.
- HTTP410 후 durable 전체 스냅샷을 이어 읽고, 마지막 페이지에서 원본 Google mirror의 누락만 안전하게 정리한다. 원래 S-NOTE 일정/업무/다른 계정/로컬 수정은 보호한다. 가져오기 활성화로 방향을 바꿀 때 cursor도 안전하게 초기화한다.
- 업무 일정은 실제 존재하는 매입/계약/판매/출고 날짜와 개인 일정으로 제한한다. 존재하지 않는 정비·광고·금융 날짜를 만들지 않는다. Google 수정이 차량·계약·회계 원본을 변경하지 않는다.
- Google 설정이 없으면 **설정 필요**를 표시하고 연결/동기화를 활성 상태로 표시하지 않는다.

## DB와 서버 반영

- 검증한 [SQL](../supabase/migrations/20261208162944_google_calendar_integration.sql) SHA256: `a3c05a36c1d1f3d844e7bdf5d696f764e189c300ff19bf81d031653e20991ecc`.
- 실제 운영 마이그레이션 이력: `20261212143057 / google_calendar_integration`. 초안 파일의 생성 시각과 적용 이력 시각은 다르다.
- 전용 비공개 스키마에 12개 테이블: connections, account_calendars, oauth_states, event_details, schedule_exceptions, event_mappings, sync_state, sync_queue, sync_logs, webhook_channels, instance_ranges, instance_cache.
- 실제 서버에서 27개 함수 본문 지문·RLS/ACL·고정 search_path·사용자/worker RPC 경계를 읽어 대조했다. 기존 17개 일정의 전체 행 해시와 기존 4개 일정 RPC 본문 해시가 적용 전후 동일했다.
- 기존 private actor/verified_session의 실제 정의도 활성 세션·사용자·상사·역할 검사와 대조했다.
- Edge `google-calendar-sync` **버전2** 배포 후 6개 파일이 검토한 소스와 동일함을 확인했다. 무인증 worker 호출은 HTTP403으로 거부됐으며 작업을 실행하지 않았다.
- 기존 pg_cron/Vault를 사용하고, 검토한 SQL이 사용 가능한 pg_net0.20.4를 활성화했다. 5분 작업은 **비활성**이다. 현재 Vault의 worker URL/secret 항목은 없다.
- Security Advisor의 기존 WARN은 동일하다. INFO는 direct grants가 없는 비공개 RLS 테이블 12개만큼 증가했다(60→72).

## 보안

최소 scope `openid`, `email`, `https://www.googleapis.com/auth/calendar.app.created`를 요청한다. 클라이언트에 Google Secret·서비스 키·토큰을 넣지 않는다. 토큰은 서버 AES-GCM 암호화, OAuth는 일회용 state/브라우저 결합·PKCE·nonce·계정/세대 fencing을 사용한다. 사용자별 `(company_id, owner_id)`로 묶고 관리자도 다른 직원의 개인 연결을 조작하지 않는다. 기존 유효 세션 검증과 멤버십을 매 요청 확인한다. 연결 해제는 토큰/자동 작업을 중지하며 기존 일정을 지우지 않는다. 민감한 업무 본문은 기본 전송하지 않는다.

Google 전용 서버 코드에는 기존 Supabase JWT 키 우선·named 기본키 fallback을 추가했다. secret API 키를 JWT로 보내지 않으며, 잘못되거나 모호한 keyset은 안전하게 거부한다. 기존 앱의 Supabase 인증 설정은 바꾸지 않는다.

## 검증

다음 숫자는 서로 겹치는 범위가 있으므로 합산하지 않는다.

- 프런트엔드 집중 회귀157개, 관리자/딜러/경리·로그아웃/계정 전환 합성 Chromium,1440/390/320px.
- 기존 v2.350 검색창5개 화면 폭 및 검색/초기화/Escape/복귀 보존.
- 최종 backend125개, 기존 격리 SQL26개, 실제 worker+격리SQL 전체 재조회4개, 최종 SQL→운영 코드 store7개 통과.
- 독립 보안 직접 실행205개와 live authorization helper 검토 통과. 별도 named-key/Edge entry22개 통과.
- 최신 Pages/workerd 빌드와 4개 경로의 인증·Origin·callback/cookie·Webhook·worker 거부·정적 파일 격리 통과.
- 실제 운영 DB/Edge 구조·소스·무인증 거부를 확인했다. 실제 고객/Google 계정으로 테스트 데이터를 쓰지 않았다.

## 아직 필요한 입력과 미검증

사용자는 Google Client ID/Secret을 아직 발급하지 않았다고 확인했다. Google Cloud 프로젝트·Calendar API·OAuth 웹 클라이언트·동의 화면/시험 사용자 설정 후 [Secrets](https://supabase.com/dashboard/project/rmlycycleuscfqywbihj/functions/secrets)에 등록해야 한다. 이미 있는 암호화/worker Secret은 보존하고, 없는 항목만 운영자가 설정한다. Management API의 이름만 조회한 요청은 HTTP401이라 현재 내부 Secret 존재 여부는 재확인하지 못했다. 값을 조회하거나 로그로 출력하지 않았다.

- Origin: `https://s-note.kr`
- Redirect: `https://s-note.kr/api/google-calendar-callback`
- Google Secret 이름: `GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET`
- 암호화/작업 키 및 서버 URL: [설정 안내](google-calendar-setup.md)의 전체 환경값 목록.
- worker Secret과 같은 값을 Vault에 설정한 뒤 통제된 시험을 마치고 Cron을 활성화한다. 현재 비활성 상태를 성공한 자동 동기화로 보고하지 않는다.

실제 Google 동의·캘린더 생성/재사용·토큰 갱신/만료·등록/수정/삭제·반복 예외·실제 Webhook/Watch·정기 실행·스마트폰 표시는 **미검증**이다. 두 개의 통제 가능한 Google/S-NOTE 계정으로 교차 노출과 왕복을 확인해야 한다. External/Testing 토큰은 일반적으로7일 만료이므로 일반 서비스 전 앱 게시/필요한 Google 검증을 확인한다. 정책 URL이나 연락처를 임의로 만들지 않는다.

## 성능·비용·롤백

변경분·대기열과 제한된 batch를 사용하며 Google 요청을 화면 로딩에서 기다리지 않는다. 기존 무료 인프라의 할당량을 사용하고 새 유료 서버/SDK는 추가하지 않았다. 실제 호출량은 연결 계정 수·이벤트 수·재시도에 따라 달라지므로 활성화 후 관측한다.

문제 시 웹은 운영 v2.350 `d0f2ca85424057d4ab45d63f7eef918cf50c17b4`로 되돌리고 Cron을 중지한다. [롤백 SQL](google-calendar-rollback.sql)과 [운영 절차](google-calendar-operations.md)를 따라 데이터·매핑·암호화키는 보존한다. 테이블/기존 일정은 초기화하지 않는다. 이전 Edge버전1은 새 전체 재조회 계약과 다르므로 연결/작업을 중지한 뒤 호환성을 검토하고 되돌린다.

## 변경 파일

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
- `docs/google-calendar-release-v2351.md`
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
- `tests/google-calendar-edge-env.test.cjs`
- `tests/google-calendar-engine.test.cjs`
- `tests/google-calendar-full-sync.sql.cjs`
- `tests/google-calendar-google.test.cjs`
- `tests/google-calendar-model.test.cjs`
- `tests/google-calendar-proxy.test.cjs`
- `tests/google-calendar-repository.test.cjs`
- `tests/google-calendar-runtime.test.cjs`
- `tests/google-calendar-scheduler-store.test.cjs`
- `tests/google-calendar-ui.browser.cjs`
- `tests/google-calendar.sql.cjs`
- `tests/google-calendar.workerd.cjs`

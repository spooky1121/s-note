# PC 날씨와 캘린더 변경 알림 · v2.355

관리자 PC 대시보드의 날씨 카드는 보였지만, 날씨 컨트롤러가 관리자 역할을 허용하지 않아 요청을 시작하지 않았다. 기존 관리자·딜러 공통 대시보드와 같은 역할을 허용하도록 고쳤다. 경리 화면과 모바일 날씨 숨김은 유지한다. 운영 공개 날씨 API에서도 기상청의 정상 관측값을 확인했다.

캘린더는 사용자·상사별 비공개 Realtime 채널로 변경 번호만 받는다. Google webhook이 검증된 뒤 서버가 동기화하고, 실제 일정이 바뀌면 현재 달력과 일정 목록을 갱신한다. S-NOTE 일정 저장은 서버 작업을 바로 깨워 Google로 보낸다. Google의 알림 전달과 서버 처리에 지연이 있을 수 있어 즉시 완료 시간을 보장하지 않는다.

서버는 변경 없는 업무 일정의 매핑을 항목마다 읽던 요청을 묶음 조회로 바꾼다. 실제 전송·삭제 직전에는 매핑과 작업 권한을 다시 확인한다. 대량 응답은 작은 묶음으로 재시도하고, 오래된 기록 전체를 먼저 읽느라 현재 일정 처리가 막히지 않도록 사전 조회량을 제한한다. 모의 지연 검사에서 반복되던 제한 시간 초과를 재현하고 개선을 검증했다. 운영 서버는 이 최적화 배포 전에도 초기 처리 후 정상 완료됐으며, 모의 지연 결과를 운영 영구 장애로 표현하지 않는다.

초기 달력 조회에 변경 번호를 포함해 조회와 구독 사이의 변경을 놓치지 않는다. 알림을 합쳐 처리하며, 동일 변경 번호나 단순 동기화 상태 변경은 달력 전체 조회를 만들지 않는다. 연결 복구와 화면 복귀 시 가벼운 변경 번호 확인으로 누락된 알림을 보완한다. 화면이 숨겨지거나 다른 메뉴·계정으로 바뀌면 구독과 백그라운드 확인을 중단한다. 기존 월·선택 날짜·편집 중인 입력은 유지하며 갱신 중 빈 화면을 표시하지 않는다.

원본 일정 테이블을 클라이언트에 공개하지 않는다. 기존 RPC의 로그인 세션·활성 직원·상사·담당자 검사를 유지하며, Realtime 수신 권한도 같은 검사를 사용한다. 채널에는 제목·메모·고객 정보·인증정보가 실리지 않는다. 새로운 유료 서비스나 라이브러리는 추가하지 않는다. 추가 사용량은 실제 변경 알림과 화면에 달력이 보일 때의 분당 경량 확인 요청이다.

DB 변경은 `supabase/migrations/20261212162049_calendar_private_live_revision.sql`에 별도로 추가한다. 운영 적용 이력은 `20261212163224 / calendar_private_live_revision`이다. 기존 적용 마이그레이션을 수정하거나 운영 일정을 삭제·초기화하지 않는다. 변경 번호 테이블, 수신 권한, 변경 감지 트리거, 경량 조회 RPC, 기존 목록 응답의 변경 번호와 서버 작업 깨우기를 추가한다. 기존 Android용 RPC와 저장 형식은 유지한다.

서버 자동 작업은 기존 Supabase Vault·pg_net·Cron을 사용한다. Google webhook을 기본으로 처리하고 5분 간격 보완 작업 및 Watch 갱신을 활성화한다. 사용자별 OAuth 연결과 기존 암호화 키는 유지한다.

테스트·배포 결과와 소스 해시는 작업 영수증에 기록한다. PC 역할별 실제 브라우저와 모바일 숨김, 일정 변경·동시 요청·권한 격리·구독 복구·중복 및 불필요 조회를 모의 API/격리 DB에서 검증한다. 실제 사용자의 Google 앱에서 생성·수정·삭제하는 전 과정은 별도 사용자 확인이 필요하며 모의 검증을 실제 성공으로 간주하지 않는다.

롤백은 웹을 v2.354 `cb98e3c2de7f8424dc6558b92806dc24bf080479`로 되돌린다. 추가 RPC·응답 필드는 구버전과 호환되므로 DB를 즉시 삭제할 필요는 없다. 서버 알림만 중지할 때는 `docs/sql/calendar-private-live-rollback.sql`로 새 변경 감지 트리거·수신 정책·변경 번호만 제거하고 기존 enqueue/list_v3 정의를 복원한다. 이 롤백은 검증용 격리 DB에서만 실행했으며 운영에서는 실행하지 않았다. 기존 일정·연결·매핑·Secret은 삭제하지 않는다. 자동 보완 작업만 중지하려면 프로젝트 SQL 운영자로 `select public.snote_google_calendar_configure_cron(false);`를 실행한다.

변경 파일 19개:

- `assets/dealer-scheduler-store.js`
- `assets/dealer-scheduler.js`
- `assets/feature-loader.js`
- `assets/google-calendar-settings.js`
- `assets/workspace-refine.js`
- `docs/sql/calendar-private-live-rollback.sql`
- `docs/weather-calendar-live-v2355.md`
- `functions/_shared/google-calendar-engine.mjs`
- `index.html`
- `snote-app-cloud.js`
- `supabase/migrations/20261212162049_calendar_private_live_revision.sql`
- `tests/calendar-live.browser.cjs`
- `tests/calendar-live.sql.cjs`
- `tests/dealer-scheduler-store.test.cjs`
- `tests/google-calendar-business-batch.test.cjs`
- `tests/google-calendar-cloud-bridge.test.cjs`
- `tests/google-calendar-engine.test.cjs`
- `tests/weather-dashboard.browser.cjs`
- `tests/weather-lazy-workspace.test.cjs`

검증 결과: 서버 Node 181건 및 worker·PostgreSQL 회귀 9건, 화면 관련 Node 75건, 추가 SQL 10건, 실시간 UI 브라우저 6개 시나리오와 날씨 역할·화면 크기 9개 조합을 통과했다. 독립 검토에서도 권한·충돌·수정/삭제·페이지네이션·구독 수명·큰 응답·느린 조회를 재검증했다. 범위가 겹치는 검사를 하나의 총계로 합산하지 않는다.

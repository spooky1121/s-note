# Google 캘린더 검증 항목

이 문서는 실제 Google 인증정보를 입력한 뒤의 개통 시험과 격리 테스트를 구분한다. 로컬·모의 API 성공은 실제 Google 계정 연결이나 운영 Google Calendar 앱 시험의 성공을 뜻하지 않는다.

## 실행 기록

2026-12-09 KST, Node.js 24 환경에서 다음 합성 테스트를 직접 실행했다. Google 계정이나 운영 일정은 사용하지 않았다.

| 명령 | 결과 | 범위 |
| --- | --- | --- |
| `node tests/google-calendar-model.test.cjs` | 29/29 통과 | 날짜·시간대·종일·반복 규칙 보존·원본 메모 보존·개인정보·업무 투영·hash |
| `node tests/google-calendar-google.test.cjs` | 12/12 통과 | OAuth/PKCE/OIDC·토큰 암호화·refresh·ETag·증분·watch 요청·오류/기한 |
| `node tests/google-calendar-engine.test.cjs` | 33/33 통과 | 생성 불확실성·페이지 재개·중복/유실 응답·부분 변경·충돌 선택·반복 예외·watch·lease |
| `node tests/google-calendar-repository.test.cjs` | 15/15 통과 | Auth 검증 순서·사용자/서비스 RPC 분리·JSON/크기·기한·오류정보 차단 |
| `node tests/google-calendar-proxy.test.cjs` | 12/12 통과 | callback 코드·쿠키·redirect 격리, 정책·telemetry, 크기·전체 기한 제한·안전한 실패 |
| `node tests/google-calendar-runtime.test.cjs` | 15/15 통과 | 합성 서명 OAuth·state 재사용·계정 구분·역할/CAS·worker/webhook·복구 refresh·해제 |

이 결과는 아래 전체 항목이 모두 통과했다는 뜻이 아니다. DB/RLS·실제 Edge 전체 동작·브라우저 UI와 운영 배포 결과는 해당 검증 기록과 함께 확인한다.

최종 통합 실행은 Google 단위 테스트 8개 파일, API 보안, 기존 일정·차량 달력·격리·범위·계약·지연 로더 회귀를 묶어 **250/250** 통과했다. Node의 파일 단위 집계와 혼동하지 않도록 `--test-isolation=none`으로 실행했다.

| 추가 실행 | 결과 | 범위 |
| --- | --- | --- |
| `NODE_PATH=<PGlite 설치 경로> node tests/google-calendar.sql.cjs` | 26/26 통과 | 격리 PostgreSQL의 실제 SQL·RLS·세션·CAS·계정 전환·반복 예외·revoke fence·backoff·재적용·Cron |
| `NODE_PATH=<PGlite 설치 경로> node tests/google-calendar-db-store.test.cjs` | 7/7 통과 | 실제 SQL 결과를 운영 달력 store에 전달, 개수·잘림·기간·긴 원문·Google 캐시·예외 ACK 전환·격리 |
| Wrangler `pages functions build` | 통과 | 실제 Pages 라우터 빌드 |
| `NODE_PATH=<Miniflare 설치 경로> node tests/google-calendar.workerd.cjs <위 빌드의 index.js>` | 통과 | workerd에서 실제 라우터·4개 프록시·콜백 POST/쿠키·Webhook·worker 거부·정적 파일 격리 |

workerd의 테스트 HTTP 전송이 `Sec-Fetch-Mode`를 바꾸므로 외부 OAuth 탐색 허용 조건은 원본 보안 정책의 단위 테스트로 별도 검증했다. 모의 응답을 실제 Google OAuth로 간주하지 않는다. 이 환경의 개발용 의존성은 `/workspace/work/deps/node_modules`(PGlite), 기존 Wrangler의 `node_modules`(Miniflare), 기존 `tests/encar`(Playwright)를 사용했고 런타임 의존성은 추가하지 않았다.

운영에는 새 Edge 함수 버전 1만 배포했다. 실제 인증 없는 worker HTTP 403 응답은 확인했다. **운영 DB는 연결 도구 오류로 미적용, 운영 웹은 v2.320 유지** 상태다. 상세 이력과 남은 절차는 [구축 보고](google-calendar-release-v2321.md)를 따른다.

프런트엔드 검증도 합성 사용자 세션과 모의 Calendar 응답으로 실행했다.

| 범위 | 결과 | 한계 |
| --- | --- | --- |
| Chrome 실제 앱 화면 | 딜러 1440px·대표 1440px·경리 390px·이전 계정의 늦은 응답 차단, 4개 흐름 통과 | 실제 Google 동의·운영 DB 응답 검증을 대신하지 않음 |
| 설정·rich 일정 편집 화면 | 1440/390/320px, 긴 제목·메모·빈 날짜에서 닫기·유휴 snapshot 복사 0회 통과 | 합성 자료 기반 |
| Store/cloud bridge | 54개 회귀 항목 통과 | 실제 Android 기기 시험 아님 |
| 기존 차량 달력·범위·격리 | 43개 회귀 항목 통과 | Google 원격 동작 시험 아님 |

## 실제 인증정보 입력 전의 검증

다음은 합성 계정·격리 PostgreSQL·모의 Google 응답으로 검증할 대상이다. 최종 통과 여부와 실행 명령은 해당 코드 검증 기록을 함께 확인한다.

| 범위 | 확인할 결과 |
| --- | --- |
| 설정 누락 | 연결·수동 동기화가 준비된 것으로 표시되지 않으며 임의 OAuth 정보나 토큰을 만들지 않음 |
| OAuth state/PKCE/nonce | 만료·재사용·계정/상사 변경·위조 요청 차단 |
| 계정 구분 | S-NOTE 사용자와 Google `sub` 별도 관리, 이메일만으로 다른 계정 재연결 처리하지 않음 |
| 토큰 | 암호화 저장·정상 refresh·refresh token 응답 생략 시 기존 값 유지·재연결 오류 상태 |
| 전용 캘린더 | 같은 연결의 ID 재사용, 생성 결과 불확실 때 무조건 중복 생성하지 않음 |
| 일정 기본 | 신규·제목·시간·종일·내용·장소·알림·색상·삭제의 필드 변환 |
| 반복 | 반복 master·개별 변경/취소·원래 발생 시각 식별, 지원하지 않는 표현을 조용히 손실시키지 않음 |
| 시간대 | Asia/Seoul 자정·UTC 날짜 경계·윤년·다른 IANA 시간대 변환 |
| 동기화 방향 | 양방향/각 단방향에서 허용된 변경만 적용 |
| 중복 | 동일 ID 재시도·manual/worker 동시 요청·중복 webhook·재연결·전체 재대조 후 중복 없음 |
| 충돌 | local revision·Google ETag와 기준 hash로 동시 변경 감지, 안전하지 않은 자동 덮어쓰기 없음 |
| Push | channel/resource/token 검증, 초기 알림 race·중복·만료·갱신·중지 |
| 증분 | 모든 페이지 처리 후 Sync Token 확정, HTTP 410에서 기존 자료를 삭제하지 않고 재대조 |
| 오류 복구 | 429·일시적 5xx·네트워크 실패의 재시도·지수 백오프·작업 lease 만료 |
| 업무 자료 | 허용한 실제 날짜만 투영, Google 변경이 차량/계약/회계/고객 원본을 수정하지 않음 |
| 개인정보 | 기본 전송에 주민번호·연락처·주소·계좌·금액·마진·원본 업무 메모 없음 |
| 다중 사용자 | 같은/다른 상사·관리자/경리/딜러·비활성/이동/로그아웃 뒤의 접근 격리 |
| 해제 | 작업·토큰 사용 중단, 기존 일정/캘린더 자동 삭제 없음 |
| 화면 | PC·모바일 설정과 상태 표시, 비밀정보 없음, 기존 달력 배치·입력 초안 유지 |
| 성능 | 상태 조회를 진입/필요 시에만 수행, 전체 일정의 초기 로딩 차단이나 새 지속 polling 없음 |
| 호환 | 기존 일정 RPC·과거 자료·알 수 없는 차량 JSON 필드·기존 Android 데이터 계약 보존 |

## 인증정보를 입력한 뒤 해야 할 실제 시험

아래 항목은 실제 자격증명·사용자 동의 없이 **미검증**이다. 운영자 본인이 관리하는 전용 시험 일정으로 실행한다. 고객 일정이나 업무 원본을 일괄 삭제하는 시험은 하지 않는다.

1. OAuth 테스트 사용자/운영 게시 상태에서 Google 계정 연결과 정확한 callback 복귀.
2. **S-NOTE 업무 일정** 보조 캘린더 생성 및 개인 기본 캘린더 보존.
3. S-NOTE 일정 등록·수정·삭제가 Google에 반영되는지 확인.
4. Google 일정 등록·수정·삭제가 S-NOTE에 반영되는지 확인.
5. 각 단방향 설정에서 반대 방향을 쓰지 않는지 확인.
6. 종일·기간·시간대·반복·반복 예외·알림·색상·장소의 실제 API 결과 확인.
7. 양쪽 동시 수정 충돌 표시와 사용자 확인 흐름.
8. 실제 Google refresh, 사용자가 권한 철회한 뒤의 재연결 상태.
9. 실제 webhook 수신 헤더 검증, channel 만료 전 갱신과 보완 동기화.
10. 브라우저를 닫은 상태에서 Cron/worker가 동작하는지 확인.
11. 연결 해제·같은 계정 재연결·다른 Google 계정 변경 후 매핑과 전용 ID 확인.
12. 실제 iOS/Android 브라우저 및 Google Calendar 앱에 전용 캘린더를 표시하고 동기화 확인.
13. 기존 네이티브 Android 앱에서 변경 전 자료 조회·편집 시 웹이 추가한 미지원 필드가 보존되는지 확인.

실제 Google API와 스마트폰 앱의 UI·조직 정책·동의 화면은 모의 API가 보증하지 않는다. 테스트 결과에는 사용한 환경·시각·대상·성공 범위와 미검증 범위를 기록하고 인증정보는 남기지 않는다.

업무 날짜별 기대값과 현재 지원하지 않는 항목은 [업무 일정 원본](google-calendar-sources.md)을 기준으로 한다. 운영 작업·중단 절차는 [운영과 롤백](google-calendar-operations.md)을 따른다.

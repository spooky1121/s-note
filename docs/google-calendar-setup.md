# Google 캘린더 연동 설정

이 기능은 기존 S-NOTE 로그인과 별도로 Google 계정을 연결한다. 기본 대상은 연결한 Google 계정에 생성하는 **S-NOTE 업무 일정** 전용 캘린더다. 개인 기본 캘린더나 다른 캘린더 전체를 대상으로 사용하지 않는다.

운영 웹사이트는 `https://s-note.kr`, 기존 Supabase 프로젝트는 `rmlycycleuscfqywbihj`이다. 새 Google 인증정보가 없는 상태에서는 연결·실제 Google 동기화가 검증된 것으로 표시하지 않는다. 비밀값을 입력하고 사용자 본인이 Google 동의를 완료해야 사용할 수 있다.

## 아침에 준비할 값

| 항목 | 준비 위치 | 입력 위치 |
| --- | --- | --- |
| Google OAuth Client ID | Google Cloud의 웹 애플리케이션 OAuth 클라이언트 | Supabase Edge Functions → Secrets |
| Google OAuth Client Secret | 같은 OAuth 클라이언트 | Supabase Edge Functions → Secrets |
| 토큰 암호화 키 | 신뢰할 수 있는 PC에서 새로 생성한 base64 32바이트 | Supabase Edge Functions → Secrets |
| 작업 호출용 비밀값 | 암호화 키와 별도로 생성한 긴 무작위 값 | Supabase Edge Functions → Secrets 및 Cron 구성용 Vault |
| 지원·개발자 연락 이메일 | 실제 운영 연락처 | Google Auth Platform → Branding |
| 공개 개인정보처리방침 URL | 실제 정책을 공개한 HTTPS 주소 | Google Auth Platform → Branding |
| 연결 시험용 Google 계정 | 본인이 관리하는 계정 | External/Testing인 경우 Test users |

이미 서버에 구성된 암호화 키·작업 비밀값은 유지하고 비어 있는 항목만 입력한다. 배포 보고서에 준비됐다고 표시된 내부 키를 아침에 다시 생성하거나 덮어쓰지 않는다.

값을 채팅·GitHub·브라우저 소스·스크린샷에 붙여 넣지 않는다. 빈 예시는 [.env.example](../supabase/functions/google-calendar-sync/.env.example)에 있다. 이 파일에 실제 값을 넣은 상태로 커밋하지 않는다.

## 1. Google Cloud 프로젝트와 API

기존 Google Cloud 프로젝트를 재사용하거나 새 프로젝트를 선택한다. 기존 Google Vision API 키는 Calendar OAuth Client ID·Secret을 대신하지 않는다.

1. **APIs & Services → Library**에서 **Google Calendar API**를 활성화한다.
2. **Google Auth Platform**의 Branding, Audience, Data Access, Clients 설정을 연다. 화면 이름이 다른 경우 **APIs & Services → OAuth consent screen / Credentials**에 해당한다.
3. 앱 이름을 S-NOTE로 정하고 실제 지원 이메일·개인정보처리방침·서비스 홈페이지를 등록한다. 사용하는 도메인의 소유권을 확인한다.
4. 여러 일반 Google 계정을 연결하려면 Audience를 External로 설정한다. Internal은 해당 Google Workspace/Cloud Identity 조직의 내부 사용자만 대상으로 할 때 사용한다.
5. Testing 상태에서는 연결 시험에 사용할 Google 계정을 Test users에 추가한다. 시험 사용자는 실제로 관리하는 본인 Google 계정을 사용한다.

현재 저장소에서는 Google 동의 화면용 공개 개인정보처리방침 페이지를 확인하지 못했다. 실제 정책 URL을 준비해야 하며 존재하지 않는 `/privacy` 주소나 임의의 연락처를 대신 입력하지 않는다. 공개 운영에 필요한 도메인 소유권·앱 게시·검증은 Google 콘솔에서 완료한다.

## 2. 최소 권한

기본 요청 범위는 다음 세 가지다.

```text
openid
email
https://www.googleapis.com/auth/calendar.app.created
```

`calendar.app.created`는 앱이 만든 보조 캘린더와 그 안의 일정만 다룬다. 전체 `calendar`, 전체 일정 읽기 권한, 연락처·Gmail 권한을 추가할 필요가 없다. 전체 캘린더 목록을 읽는 `calendarList.list`는 이 권한으로 허용되지 않는다. 따라서 전용 캘린더 ID를 서버에 보존하고 같은 Google 계정을 재연결할 때 재사용한다.

Google Cloud Data Access 화면에 표시되는 현재 scope 분류를 확인한다. 민감하거나 제한된 scope를 사용하는 외부 운영 앱에는 검증이 필요할 수 있으며, 좁은 scope라는 이유만으로 검증 면제를 단정하지 않는다. Testing과 Google의 검증·공개 게시 상태는 서로 다르다.

External + Testing 상태에서 Calendar scope를 요청한 refresh token은 Google 정책상 일반적으로 **7일 후 만료**된다. 이름·이메일·프로필 scope만 사용하는 예외에는 해당하지 않는다. 장기 운영 전에는 OAuth 앱의 게시·검증 상태를 준비한다. Google Workspace 조직 정책으로 접근이 막힌 경우 해당 조직 관리자 확인이 필요하다.

## 3. OAuth 클라이언트와 정확한 주소

OAuth 클라이언트 유형은 **Web application**으로 생성한다. 현재 구현은 서버에서 authorization code를 교환하는 방식이며 Supabase Auth의 Google 로그인 공급자 설정과 별개다.

| Google 설정 | 값 |
| --- | --- |
| Authorized JavaScript origins | `https://s-note.kr` |
| Authorized redirect URI | `https://s-note.kr/api/google-calendar-callback` |
| 홈페이지 origin | `https://s-note.kr` |

Redirect URI는 스킴·호스트·경로·끝 슬래시까지 서버 환경값과 정확히 일치해야 한다. Origin 칸에는 `/api/...` 경로를 넣지 않는다. `http://`, 와일드카드, 임의의 미리보기 주소를 운영 클라이언트에 추가하지 않는다.

`s-note.pages.dev`와 `www.s-note.kr`은 이 운영 OAuth redirect가 아니다. 별도 환경을 실제 운영할 때만 다른 OAuth 클라이언트와 그 환경의 검증된 URI를 명시적으로 구성한다. 현재 운영 연동은 `s-note.kr`에서 연결한다.

## 4. Supabase 서버 비밀값

프로젝트 [Edge Functions 설정](https://supabase.com/dashboard/project/rmlycycleuscfqywbihj/functions)에서 `google-calendar-sync` 함수가 사용하는 Secrets에 다음 값을 등록한다.

| 환경변수 | 값 또는 형식 |
| --- | --- |
| `GOOGLE_CALENDAR_CLIENT_ID` | 위 웹 애플리케이션 Client ID |
| `GOOGLE_CALENDAR_CLIENT_SECRET` | 같은 클라이언트의 Secret |
| `GOOGLE_CALENDAR_ENCRYPTION_KEY` | base64로 인코딩한 32바이트 AES-GCM 키 |
| `GOOGLE_CALENDAR_WORKER_SECRET` | 서버 작업 전용의 별도 무작위 비밀값 |
| `GOOGLE_CALENDAR_PUBLIC_ORIGIN` | `https://s-note.kr` |
| `GOOGLE_CALENDAR_REDIRECT_URI` | `https://s-note.kr/api/google-calendar-callback` |
| `GOOGLE_CALENDAR_WEBHOOK_URL` | `https://s-note.kr/api/google-calendar-webhook` |

암호화 키와 worker 비밀값을 만들 때 신뢰할 수 있는 로컬 터미널에서 아래 명령을 각각 실행할 수 있다. 생성 결과는 각각 해당 Secret 칸에만 보관한다.

```sh
openssl rand -base64 32
openssl rand -hex 32
```

두 결과를 같은 값으로 재사용하지 않는다. Google Client Secret을 암호화 키로 사용하지 않는다. 암호화 키를 잃으면 저장된 암호화 토큰을 복호화할 수 없으므로 안전하게 별도 보관한다. 운영 연결이 있는 상태에서 원래 키를 계획 없이 덮어쓰지 않는다.

`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`는 Edge Functions 런타임에서 제공한다. 서버 키를 프런트엔드에 추가하지 않는다. Pages 프록시는 기존 Supabase 연결 구성을 유지하며 새 Google Client Secret·토큰 암호화 키를 Pages나 브라우저에 넣지 않는다.

기존 단일 키 변수가 있으면 우선 사용한다. 기존 키 변수가 없는 런타임에서는 `SUPABASE_SECRET_KEYS`와 `SUPABASE_PUBLISHABLE_KEYS` JSON 사전의 `default` 키를 사용한다. 형식이 잘못됐거나 `default`가 없으면 설정 오류로 중단하며 임의의 이름을 선택하지 않는다. `sb_secret_...` 서버 REST 요청은 `apikey` 헤더만 사용하고, 로그인 사용자 요청은 사용자 JWT를 `Authorization`에 유지한다. 이 기능을 위해 프로젝트의 기존 키를 폐기하거나 교체할 필요는 없다.

## 5. 서버 주소와 백그라운드 작업

서버 모듈의 원본은 `functions/_shared/google-calendar-*.mjs`다. 배포 자료를 만들 때 먼저 아래 명령을 실행한다. 외부 런타임 패키지를 설치하지 않는다.

```sh
node scripts/build-google-calendar-function.mjs
```

그런 다음 Supabase 배포 도구에 `supabase/functions/google-calendar-sync/index.ts`와 생성된 `generated/` 모듈을 함께 전달한다. 함수 이름은 `google-calendar-sync`, entrypoint는 `index.ts`, 공통 JWT 옵션은 `verify_jwt=false`다. 경로별 인증을 구현한 함수 안에서 다시 검사한다. 생성물을 따로 수작업 수정하거나 비밀값을 포함하지 않는다. 현재 배포 상태와 DB·웹 반영 여부는 [구축 보고](google-calendar-release-v2321.md)에서 확인한다.

| 용도 | 실제 주소 |
| --- | --- |
| 로그인한 사용자의 연결·설정·상태 요청 | `POST https://s-note.kr/api/google-calendar` |
| Google OAuth callback | `GET https://s-note.kr/api/google-calendar-callback` |
| Google 일정 변경 알림 수신 | `POST https://s-note.kr/api/google-calendar-webhook` |
| 서버 전용 작업 함수 | `POST https://rmlycycleuscfqywbihj.supabase.co/functions/v1/google-calendar-sync/worker` |
| 선택적인 Pages worker 프록시 | `POST https://s-note.kr/api/google-calendar-worker` |

실제 동기화 실행은 Supabase Edge Function `google-calendar-sync`가 담당한다. Pages 경로는 같은 서버로 전달하는 얇은 프록시다. Google OAuth callback과 webhook은 공개 수신 경로지만 각각 일회용 OAuth state 또는 검증된 watch channel 정보가 필요하다. 사용자의 일반 API 요청은 기존 S-NOTE 인증을 다시 확인한다.

Cron은 기존 Supabase `pg_cron`·`pg_net`·Vault를 사용해 **5분 간격**으로 worker를 호출한다. 요청 헤더 `X-Snote-Calendar-Worker`에는 Edge Secret과 동일한 서버 작업 비밀값을 사용한다. Cron 명령에 비밀값을 평문으로 붙여 넣지 않고 Vault에서 읽는다. worker URL은 위의 Supabase 주소를 사용한다.

프로젝트 관리자 전용 `snote_google_calendar_configure_cron(true/false)` 함수·Vault 항목·상태 조회와 일시중지 절차는 [운영과 롤백](google-calendar-operations.md)에 정리한다. Google 비밀값이 없으면 설정이 준비된 것으로 표시하거나 실제 Google 작업을 성공으로 처리하지 않는다.

## 6. 계정 연결과 첫 확인

1. S-NOTE에서 사용할 계정으로 로그인하고 **설정 → Google 캘린더 연동**을 연다.
2. 서버 설정이 준비됐는지 확인한 뒤 Google 계정 연결을 누른다. S-NOTE 로그인 이메일과 다른 Google 계정도 선택할 수 있다.
3. Google 화면에서 표시되는 앱·계정·권한을 확인하고 동의한다.
4. 전용 캘린더 이름·연결 이메일·연동 방향·선택된 일정 종류·마지막 동기화 상태를 확인한다.
5. 관리하는 시험 일정 한 건으로 양방향 등록·수정·삭제를 확인한다. 이 단계부터 실제 Google 일정에 변경이 생긴다.
6. Google Calendar 앱에서 전용 캘린더가 표시·동기화 대상으로 선택되어 있는지 확인한다. 전용 캘린더가 있다고 스마트폰 앱 표시가 자동으로 켜졌다고 단정하지 않는다.

기본 방향은 양방향이다. 단방향을 선택하면 반대편 변경을 원본 업무자료에 적용하지 않는다. 연결 해제는 동기화와 토큰 사용을 중단하며 기존 S-NOTE 일정과 Google 캘린더를 자동 삭제하지 않는다.

현재 선택 가능한 업무 종류는 개인 일정, 실제 매입일, 계약 일정, 판매일, 고객 인도일이다. 다른 업무 날짜가 실제 데이터에 없으면 임의로 채우지 않는다. 경리 계정은 본인 개인 일정을 대상으로 하며 딜러의 업무 일정을 가져오지 않는다. 지원 필드·미지원 날짜·개인정보 전송 범위는 [업무 일정 원본](google-calendar-sources.md)을 확인한다. 개인 일정의 내용·장소 전송은 기본적으로 꺼져 있다.

## 7. 비용과 사용량

2026-12-09에 확인한 공식 문서 기준이며 실제 Google Cloud·Supabase·Cloudflare의 현재 플랜과 합산 사용량을 확인한다. 이 기능을 위해 새 유료 서비스나 별도 상시 서버에 가입할 필요는 없다.

- Google Calendar API의 Standard Tier는 Google Cloud 청구가 발생하지 않고 쿼터 초과 요청이 제한된다. 현재 공식 문서는 프로젝트당 분당 10,000회·사용자당 분당 600회를 제시한다. 실제 프로젝트 콘솔의 Quotas를 우선한다.
- Google은 Scaled Tier에 대해 2027-04-01부터 적용하는 과금 정책을 안내하고 있다. 이 통합을 위해 Scaled Tier나 새 결제 플랜을 자동 신청하지 않는다. API가 무조건 영구·무제한 무료라고 가정하지 않는다.
- Supabase Edge Functions는 Free 월 500,000회, Pro 월 2,000,000회가 포함되며 기존 조직 사용량과 합산된다. Pro 초과 사용량은 현재 공식 가격 기준 백만 회 패키지당 $2다.
- 5분마다 하나의 worker tick을 호출하면 30일 기준 약 8,640회다. 여기에 webhook·사용자 요청과 실제 처리량이 추가된다. worker tick 한 번이 사용자별 전체 재동기화를 뜻하지는 않는다.
- Supabase DB·egress·로그 저장량도 기존 플랜 한도를 사용한다. 프로젝트 중지·서비스 장애 중에는 서버 동기화도 중단될 수 있다.
- Cloudflare Pages 정적 파일 요청은 무료이며 Functions는 Workers 사용량에 합산된다. Workers Free는 현재 하루 100,000회·요청당 CPU 10ms 한도다. 이 연동 때문에 플랜을 자동 업그레이드하지 않는다.

## 8. Android와 실제 기기

기존 별도 Android 프로젝트는 WebView 앱이 아닌 Kotlin 네이티브 작업판이다. 웹의 Google 연결 설정 UI가 기존 APK에 자동으로 추가됐다고 표시하지 않는다. 기존 `cars`·사용자 권한·저장 RPC·알 수 없는 JSON 필드 보존 계약을 유지하는 것이 데이터 호환 범위다.

Google 계정 연결 후 스마트폰의 Google Calendar 앱이 같은 전용 캘린더를 표시하는 기능은 별도다. 실기기 로그인·스마트폰 캘린더 표시·네이티브 APK의 새 연결 UI는 실제로 시험하기 전에는 미검증이다. 추후 네이티브 OAuth를 추가할 때는 Google 정책에 따라 시스템 브라우저/Custom Tabs를 사용하며 앱이 제어하는 임베디드 WebView에 Google 로그인을 넣지 않는다.

## 공식 문서

- [Calendar API 개요](https://developers.google.com/workspace/calendar/api/guides/overview)
- [Calendar API scope](https://developers.google.com/workspace/calendar/api/auth)
- [OAuth 웹 서버 흐름](https://developers.google.com/identity/protocols/oauth2/web-server)
- [OAuth 정책](https://developers.google.com/identity/protocols/oauth2/policies)
- [Refresh token 만료 정책](https://developers.google.com/identity/protocols/oauth2#expiration)
- [민감한 scope 검증](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification)
- [Calendar API 쿼터와 요금제 안내](https://developers.google.com/workspace/calendar/api/guides/quota)
- [Supabase Edge Functions 한도](https://supabase.com/docs/guides/functions/limits)
- [Supabase Edge 호출 과금](https://supabase.com/docs/guides/platform/manage-your-usage/edge-function-invocations)
- [Supabase Cron](https://supabase.com/docs/guides/cron)
- [Cloudflare Pages Functions 요금](https://developers.cloudflare.com/pages/functions/pricing/)

# Google 캘린더 운영과 롤백

설정 값과 Google Cloud 화면 순서는 [설정 안내](google-calendar-setup.md)를 따른다. 비밀값이 없는 상태에서 실제 OAuth·캘린더 생성·운영 동기화를 성공으로 기록하지 않는다.

## 운영 경계

- 연결·매핑·대기열·watch channel은 S-NOTE 사용자와 상사에 귀속된다. 같은 상사 관리자라는 이유로 다른 직원의 개인 연결을 읽거나 바꾸지 않는다.
- Google access/refresh token은 서버에서만 사용한다. refresh token은 별도 서버 키로 암호화한다. 설정·상태 응답과 로그에 원문 토큰을 반환하지 않는다.
- Google에서 바꾼 자동 업무 일정은 일정 표시 계층에서만 처리한다. 차량 매입·판매 상태, 계약서, 회계·고객 원본에 역으로 쓰지 않는다.
- 업무 일정의 제목·설명은 허용된 투영 필드만 사용한다. 고객 연락처·주소·주민번호·계좌·차량 금액·마진·원본 메모를 자동으로 복사하지 않는다.
- 바로가기는 운영 origin의 S-NOTE 페이지를 열며 기존 로그인·상사·담당자 접근 권한 검증을 통과해야 한다. 링크 자체가 접근 권한이나 비밀 토큰이 되지 않는다.
- 연동 해제·배포 롤백만으로 기존 일정이나 캘린더를 삭제하지 않는다.

구체적인 업무 날짜와 허용 필드는 [업무 일정 원본](google-calendar-sources.md)을 따른다. 현재 DB에서 확인되지 않은 날짜를 만들어 내거나 Google 편집을 차량·고객 자료로 역전파하지 않는다.

## DB와 접근 권한

연동 자료는 공개 테이블 대신 `snote_google_calendar_private` 스키마에 둔다. 연결·일회용 OAuth 시도·일정 확장 정보·이벤트 매핑·증분 cursor·작업 대기열·로그·watch channel·반복 발생일 캐시를 분리한다. 공개 API의 사용자 RPC는 자신의 현재 상사·활성 세션을 다시 검증하고 안전한 상태 정보만 반환한다. worker RPC는 service role만 실행한다. Google 토큰과 sync token, 검증 토큰은 일반 사용자 응답에 포함하지 않는다.

기존 일정 RPC의 인터페이스를 유지하고 Google 반복 규칙·예외 등은 별도 확장 자료로 보존한다. 기존 차량·회계 데이터의 구조를 바꾸기 위해 Google 연동 테이블을 사용하지 않는다. 정확한 테이블·RPC 계약은 [내부 계약](google-calendar-internal-contract.md), 추가 SQL은 [마이그레이션 디렉터리](../supabase/migrations/)의 `google_calendar_integration` 마이그레이션을 확인한다.

| private 테이블 | 역할 |
| --- | --- |
| `connections` | 사용자·상사별 현재 연결, 방향·선택 항목, 암호화된 인증정보 |
| `account_calendars` | 같은 Google 계정으로 돌아올 때 재사용할 전용 캘린더 식별 |
| `oauth_states` | 만료되는 일회용 OAuth 시도·PKCE·브라우저·원래 로그인 세션 결합 |
| `event_details` | 기존 일정 자료와 분리한 시간대·종료시각·Google 반복 규칙 등 확장 값 |
| `schedule_exceptions` | 반복 일정의 개별 수정·취소 |
| `event_mappings` | 내부 source와 Google ID, ETag·버전·hash·충돌·일정 전용 override |
| `sync_state` | 증분 Sync Token·페이지 token·보완 동기화 시각 |
| `sync_queue` | 병합된 작업·lease·재시도 시각 |
| `sync_logs` | 개인정보를 제외한 결과·오류 메타데이터 |
| `webhook_channels` | 채널·리소스·검증 토큰 hash·실제 만료 시각 |
| `instance_ranges` | 월별 반복 발생일 조회 범위·완료/대기 상태 |
| `instance_cache` | Google에서 확정한 반복 발생일·개별 예외 표시 캐시 |

## 상태 확인

사용자는 **설정 → Google 캘린더 연동**에서 연결 이메일, 전용 캘린더, 활성 상태, 방향, 일정 종류, 마지막 동기화와 오류 상태를 확인한다. 설정이 빠진 상태와 사용자 인증이 만료된 상태를 구분한다.

| 상태/상황 | 운영 조치 |
| --- | --- |
| 서버 설정 필요 | Edge Secrets의 변수 이름·형식·동일 프로젝트를 확인한다. 사용자에게 OAuth 재연결만 반복시키지 않는다. |
| 인증 재연결 필요 | 사용자가 Google 연결을 다시 승인한다. 비밀번호나 토큰을 채팅으로 받지 않는다. |
| 동기화 대기/처리 중 | worker·Cron 상태와 대기열의 지연 여부를 확인한다. 수동 동기화를 반복해서 별도 중복 작업을 만들지 않는다. |
| API 429 또는 일시적 5xx | 저장된 재시도 시각과 지수 백오프를 따른다. 즉시 전체 재조회나 무제한 반복 호출을 하지 않는다. |
| OAuth `invalid_grant` | 사용자 revoke·Testing 7일 만료·조직 정책 등 실제 원인을 확인하고 재연결한다. 실패 토큰을 계속 재사용하지 않는다. |
| Google Calendar API 미활성/권한 부족 | API 활성화·OAuth scope·동의 화면·선택 계정을 확인한다. 쿼터 오류로 오인해 반복하지 않는다. |
| Sync Token HTTP 410 | snapshot 세대를 시작하고 페이지별 수신 ID를 저장한다. 마지막 페이지 완료와 새 token 저장의 같은 트랜잭션에서 누락된 Google 유래 복사본만 삭제 표시한다. 기존 S-NOTE 원본·업무 자료·다른 계정 자료는 보존하며, 미전송 수정·충돌 자료는 삭제 충돌로 남긴다. mapping은 유지한다. |
| ETag/일정 버전 충돌 | 양쪽 변경을 자동으로 덮어쓰지 않고 충돌 상태를 확인한다. 수신 이벤트가 원본 업무 상태를 바꾸지 않았는지도 확인한다. |
| 전용 캘린더를 찾을 수 없음/생성 결과 불확실 | 저장한 ID와 연결 계정을 확인한다. 생성 응답 유실에 대해 캘린더를 무조건 재생성하지 않는다. |
| Google 알림 누락 | 주기적 보완 동기화와 마지막 완료 시각을 확인한다. webhook 수신만으로 동기화 완료를 표시하지 않는다. |

## Webhook과 worker

Google webhook은 변경된 일정 본문을 전달하지 않는다. 서버는 저장한 channel ID·resource ID·검증 토큰과 일치하는 알림만 동기화 작업으로 합친다. 알림이 중복·역순으로 오더라도 작업을 중복 생성하지 않으며, 잘못된 토큰이나 중단된 연결의 알림은 데이터를 읽거나 쓰는 계기가 되지 않는다.

`google-calendar-sync`는 Google의 callback/webhook과 서버 worker를 받으므로 배포 시 Supabase의 공통 JWT 검사 `verify_jwt`를 끄고, 함수 안에서 경로마다 사용자 세션·일회용 OAuth state·watch channel·worker 비밀값을 검증한다. 공통 JWT 검사를 끈 사실이 일반 사용자 API의 인증 생략을 허용하지 않는다. Google 요청에 Supabase 사용자 JWT를 요구하면 callback/webhook이 입구에서 차단된다.

Watch channel은 Google 응답의 실제 만료 시각을 기준으로 갱신한다. 자동 갱신 API가 있는 것으로 가정하지 않는다. 새 channel 등록과 이전 channel 정리 사이에는 중복 알림이 올 수 있다. 최초 `sync` 알림이 watch 응답보다 먼저 도착하는 경우도 고려한다.

Google의 복잡한 반복 규칙은 원문 규칙과 예외를 보존하고 Google이 계산한 발생일을 월별로 캐시한다. 아직 조회하지 못한 범위는 동기화 대기로 표시한다. 데이터가 없는 일정으로 오인하거나 기존 단순 반복 규칙으로 조용히 바꾸지 않는다.

한 번의 worker가 모든 일정을 오래 붙잡고 처리하지 않는다. 변경분·작업 batch·기한을 제한하고 남은 작업은 다음 호출에서 이어 처리한다. 새 Sync Token은 마지막 페이지를 성공적으로 처리했을 때만 확정한다. 사용자 화면의 초기 로딩 중 전체 Google 일정을 불러오지 않는다.

전체 재대조 중 요청·페이지 반영·마지막 DB 저장이 실패하면 기존 snapshot과 마지막 완료 페이지부터 재개한다. 부분 수신만으로 누락을 판단하지 않으며 최종 삭제 표시와 token 확정은 함께 성공하거나 함께 롤백된다. Google의 삭제 tombstone은 시간이 지나면 응답에서 사라지므로 `showDeleted`만으로 전체 재대조를 대신하지 않는다. 개인 일정 수신을 새로 허용하면 수신이 꺼진 동안 지나간 페이지를 다시 읽는다.

Supabase Edge Functions의 현재 Free wall-clock 제한은 150초, CPU 2초, 메모리 256MB다. `pg_cron`은 DB 예약만 담당하며 실제 Google 통신은 Edge Function으로 넘긴다. Cron 권고인 동시 8개·작업 10분 이하는 시스템 전체를 위한 상한이며, 이 기능의 worker는 더 짧은 batch로 동작해야 한다.

## 화면 성능

Google 설정 UI는 필요할 때 불러오며 로그인·첫 화면의 필수 요청으로 Google 통신을 기다리지 않는다. 상태 조회는 짧게 캐시하고 작업 후 확인도 횟수 제한과 backoff를 사용한다. 화면 숨김·메뉴 이동·인증 변경 시 확인 작업을 멈춘다. 개인 일정의 변경·미전송 자료만 source 페이지로 읽고 Google 변경분은 Sync Token으로 처리한다.

기존 달력의 유휴 확인 루프도 같은 서울 날짜·같은 인증 문맥이고 실제 자료 변경이 없으면 큰 snapshot을 복사·직렬화하지 않는다. 실제 변경 알림·화면 재표시·크기 변경·서울 자정 갱신은 유지한다. 정확한 프런트엔드 회귀·브라우저 결과는 최종 테스트 기록과 함께 확인한다.

## 예약 작업 구성

운영 worker 주소는 아래와 같다.

```text
https://rmlycycleuscfqywbihj.supabase.co/functions/v1/google-calendar-sync/worker
```

Cron의 서버 요청은 Vault에서 읽은 `X-Snote-Calendar-Worker` 비밀값을 전달한다. 같은 값을 Edge Secret `GOOGLE_CALENDAR_WORKER_SECRET`에도 등록한다. 브라우저나 일반 사용자 API에는 이 값을 제공하지 않는다.

Supabase 프로젝트의 Vault 화면에서 다음 두 이름을 구성한다. 이미 같은 이름의 항목이 있으면 중복 생성하지 않고 해당 항목을 갱신한다. 비밀값 자체를 SQL 문서나 쿼리 예시에 복사하지 않는다.

| Vault 이름 | 값 |
| --- | --- |
| `snote_google_calendar_worker_url` | 위의 정확한 Supabase worker URL |
| `snote_google_calendar_worker_secret` | Edge Secret의 `GOOGLE_CALENDAR_WORKER_SECRET`과 동일한 값 |

DB 마이그레이션은 이름이 `snote-google-calendar-sync`이고 일정이 `*/5 * * * *`인 Cron 작업을 준비한다. 초기에는 비활성이다. 비밀값·Edge 배포·사용자 연결 준비 후 **Supabase 프로젝트 관리자**가 SQL Editor에서 활성화한다. 이 권한은 S-NOTE의 일반 상사 대표자 권한과 다르다.

```sql
select public.snote_google_calendar_configure_cron(true);
```

일시중지는 다음과 같다.

```sql
select public.snote_google_calendar_configure_cron(false);
```

현재 작업 상태와 최근 실행 결과는 비밀값·요청 본문 없이 확인한다.

```sql
select jobid, jobname, schedule, active
from cron.job
where jobname = 'snote-google-calendar-sync';

select d.status, d.start_time, d.end_time
from cron.job_run_details d
join cron.job j using (jobid)
where j.jobname = 'snote-google-calendar-sync'
order by d.start_time desc
limit 10;
```

설정이 빠졌을 때 `dispatch()`는 실제 외부 작업을 성공으로 꾸미지 않는다. Vault 입력이나 Cron 활성화만으로 Google 계정 동의가 완료된 것은 아니다. 연결 계정과 마지막 성공 동기화도 별도로 확인한다.

## 안전한 롤백

1. 새 연결 생성을 중단하고 예약 worker 호출을 일시중지한다. 배포 실패나 오류가 있다고 데이터 테이블을 먼저 삭제하지 않는다.
2. 영향받는 연결은 비활성화해 새 queue·watch 작업을 중단한다. 진행 중인 worker의 현재 claim이 끝나거나 만료되도록 한다.
3. 필요한 경우 저장된 channel ID·resource ID로 watch를 정리하고 Google token revoke를 수행한다. 이 조치는 계정 연결 해제이며 캘린더·일정 삭제가 아니다.
4. 직전 검증된 Git 커밋으로 웹/서버 코드를 되돌린다. 기존 일정 RPC·기존 `cars` JSON·Android 저장 계약을 제거하지 않는다.
5. 새 테이블·매핑·tombstone·암호화 토큰은 보존한다. Google에서 가져온 사용자 일정을 자동 삭제하거나 옛 일정 값으로 일괄 덮어쓰지 않는다.
6. 원인 수정 후 같은 연결과 전용 캘린더 ID를 확인하고 재개한다. Google 계정·상사·일정 mapping이 맞는지 확인한 뒤 증분 또는 안전한 재대조를 수행한다.

코드 롤백이 DB 마이그레이션의 자동 역실행이나 Google 원격 변경 취소를 뜻하지 않는다. 원격 Google 일정에 이미 반영된 사용자의 편집은 보존된다. 운영 DB 복원·데이터 삭제·전용 캘린더 삭제는 별도 명시적인 복구 작업으로 취급한다.

## 키와 계정 변경

Google 계정 변경은 새 동의가 완료된 계정으로 연결을 바꾼다. 이전 계정의 전용 캘린더를 새 계정의 것으로 간주하지 않는다. 같은 계정 재연결은 Google `sub`와 저장된 캘린더 ID로 식별하며 표시 이메일만으로 계정을 같은 것으로 판단하지 않는다.

암호화 키를 잃었거나 계획 없이 바꾸면 기존 암호화 토큰을 복구하지 못할 수 있다. 키 변경 전에는 기존 연결 처리와 복호화/재암호화 또는 새 인증 계획을 세운다. 단순 오류 복구를 위해 service role·암호화 키·worker secret을 프런트엔드에 노출하지 않는다.

사용자가 Google 계정에서 직접 권한을 철회하려면 [Google 계정의 연결 관리](https://myaccount.google.com/connections)를 사용한다. Google에서 철회한 사실은 다음 안전한 동기화 요청에서 재연결 상태로 표시될 수 있다.

연동 해제는 원격 통신 전에 로컬 연결·queue·OAuth 시도·watch 검증을 먼저 중단하고 Google 토큰 폐기를 시도한다. Google 장애로 폐기 응답을 확인하지 못해도 로컬 인증정보를 삭제하며 자동 동기화는 재개하지 않는다. 이 경우 원격 권한 철회 성공을 보장하지 않는다. 사용자는 위 Google 연결 관리에서 남은 앱 권한을 직접 철회할 수 있고, 원격 watch는 로컬에서 거부되며 Google 만료 시각에 끝난다.

## 로그와 확인 자료

정상 로그는 작업 종류·결과 코드·시각·시도 횟수·연결의 내부 ID 등 필요한 메타데이터만 기록한다. OAuth code/state 원문, channel token, access/refresh token, 전체 이벤트 제목·내용·참석자·고객정보, 요청 URL query나 인증 헤더를 로그로 남기지 않는다.

모의 테스트와 운영 테스트 결과는 [검증 항목](google-calendar-test-matrix.md)에서 구분한다. 실제 Google 인증정보나 실기기 없이 통과했다고 기록하지 않는다.

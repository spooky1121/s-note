# Bravi 차량 선택 자료 교체 — v2.339

제조사·차명·등급·트림 선택 자료를 Bravi API의 전체 스냅샷으로 교체한다. 사용자는 이전 분류의 교체와 영구 삭제를 명시적으로 승인했다. 기존 차량에 저장된 문자열·분류 참조와 상사·회원·차량·고객·계약·회계·사진 자료는 변경하지 않는다.

이 기능은 **수동 수집·검증·게시하는 스냅샷**이며 자동 갱신이나 차량 조회 때마다 실행하는 실시간 API 연동이 아니다. 다음 갱신에는 새 버전·해시와 동일한 검증 절차가 필요하다.

## 기준 자료와 원본 보존

| 항목 | 검증한 값 |
| --- | --- |
| 분류 버전 / 공급자 | `bravi-20261210-v1` / `bravi_encar_api` |
| 원본 | `https://api2.bravi.co.kr/catalog-flat`, 15페이지 |
| 전체 / 제조사 / 차명 그룹 / 모델 | 14,797행 / 77개 / 1,127개 / 1,861개 |
| 매물 수 0인 분류 | 7,244행, 모두 포함 |
| 런타임 | [`assets/vehicle-catalog.json`](../assets/vehicle-catalog.json), 8,982,429 UTF-8 바이트 |
| 공개 검증 목록 | [`assets/vehicle-catalog.manifest.json`](../assets/vehicle-catalog.manifest.json) |

차명 그룹은 제조사·차명 그룹 코드 조합, 모델은 제조사·차명 그룹·모델 코드 조합의 수다. 수집기 결과와 별도 직접 수집 두 차례의 14,797개 원본 객체가 모두 일치했다.

| 대상 | SHA-256 |
| --- | --- |
| 원본 `catalog-flat.raw.json` | `f75a9867b5e4db3775a4095478a2d61db105b9864f87baefae75c301b039bca3` |
| 런타임 JSON 파일 바이트 | `b74c0ee0931ea2ebecb7191fdaffb24e908762dee6316d4cd7402880caf59314` |
| 공개 manifest 파일 자체 | `35bfca581d2466d85c284a40f61edf0f4fd50265a0be456a21bcee22aa14fd87` |

원본 검증 파일은 `/workspace/work/bravi-taxonomy-v2339/full-api-verified-importer/catalog-flat.raw.json`이다. 원본 19개 필드를 모두 보존하고 `id`, `researchId`만 추가한다. 원본은 `manufacturer`, `model_group`, `model`, `badge_group`, `badge`, `badge_detail` 각각의 `_code`, `_value`, `_eng_name` 18개와 `listing_count`다. 영문명·TAB·문자열 코드·`null`을 보존하고 화면 표시에서만 공백을 정리한다. 새 참조의 `sourceRecord`에는 원본 값이 남는다.

두 ID는 같다. 위 순서의 코드 6개를 문자열 또는 `null` 그대로 compact JSON 배열로 UTF-8 직렬화한 SHA-256 앞 24자에 `bravi-`를 붙인다. 런타임은 ID 사전순, DB `ordinal`은 그 배열 순서다. 6개 코드 중복·ID 충돌·상위 이름 불일치는 거부한다. 다섯 표시명만으로 합치거나 매물 수 0인 행을 제거하지 않는다. 동일 표시명은 화면 구분 순번으로 식별한다.

선택 자료는 새 파일만 사용한다. 이전 research·회사 직접 입력·CSV·IndexedDB·보유 차량 문자열을 fallback으로 합치지 않는다. 기존 수기 차량의 문자열이나 참조를 추정하여 새 분류로 덮어쓰지 않는다.

## 런타임·권한 계약

[`assets/vehicle-catalog.js`](../assets/vehicle-catalog.js)는 분류 기능 첫 사용 시 manifest와 런타임을 읽고 바이트 수·해시·버전·공급자·행 수·필드·전체 ID·중복·정렬을 검증한 뒤 공개한다. 동시 요청은 공유하고 오류 후 재시도한다. 부분 자료나 이전 목록으로 자동 복귀하지 않는다. Bravi 인증정보를 브라우저에 제공하거나 로그인 선로딩을 추가하지 않는다.

새 `public.snote_vehicle_catalog_manifest()`는 `dataset_version`, `manifest_sha256`, `entry_count` **3필드만** 반환한다. 여기의 `manifest_sha256`은 기존 DB 계약상 런타임 JSON 파일의 해시이며 공개 manifest 파일 자체의 해시가 아니다. 전체 `entries`를 중복 다운로드하지 않는다. 대조는 계정·회사 문맥에 묶고 늦은 응답으로 다른 문맥을 완료 처리하지 않는다.

소스 마이그레이션은 [`20261210123944_vehicle_catalog_manifest.sql`](../supabase/migrations/20261210123944_vehicle_catalog_manifest.sql), 실제 적용된 운영 MCP migration version은 **`20261210131902`**다. 함수 정의 MD5와 ACL 일치를 확인했다. 공개 함수는 `security invoker`, private `catalog_manifest()`는 빈 `search_path`의 검사된 `security definer`다. 기존 `member(false)`가 실제 활성 소속을 확인한다. `authenticated`에 필요한 함수 실행·스키마 사용만 허용하며 테이블·백업·관리 권한이나 기존 다른 RPC는 변경하지 않는다.

## 실행 상태와 게시 순서

**v2.339 운영 배포·활성화·이전 분류 삭제를 완료했다.** [PR #233](https://github.com/spooky1121/s-note/pull/233)의 서명 커밋 `77d9c32be7c3609d56747d4c50873a6b3a638ed3`과 검증 트리가 일치하며 Pages preview·main 검사가 성공했다. 새 목록 활성화와 영구 삭제의 운영 MCP 기록은 `20261210134159`다. 서버에는 Bravi 데이터셋 하나와 14,797개의 고유 분류만 남아 있고, 원문 8,982,429바이트와 SHA-256이 배포본과 일치한다. 이전 글로벌·수기·public·백업 분류 행은 모두 0이며 보호 트리거 6개가 활성화되어 있다. 보안 점검 결과와 업무 데이터는 이 작업으로 변경하지 않았다.

1. 전체 원본·파일·단위·SQL·브라우저 검증을 확정한다. 신규 RPC와 staging은 기존 active를 유지하며 먼저 적용한다.
2. Cloudflare Pages preview와 main 배포 성공을 확인한다.
3. 승인된 소유자 전용 정리 SQL로 새 버전 활성화와 이전 분류 삭제를 한 트랜잭션으로 커밋한다.
4. 서버 버전·해시·건수, 이전 분류 0행, 보안 점검, 공개 파일·manifest 일치를 readback한다.

최종 공개 manifest·런타임 파일 표시, 서버 버전·SHA·건수, 이전 행 0건 및 보안 상태를 확인했다. 자세한 실행 기록은 PR #233의 운영 검증 항목에 남겼으며 인증정보나 회사·회원별 원문은 포함하지 않는다.

검증 결과는 수집기 43건, adapter 18건·builder 17건(합계 35건), 실제 전체 자료 PGlite 왕복 12건, 메타데이터 RPC 12건, 삭제 SQL 11건, 가상 자료 Chrome 7그룹 통과다. 실제 14,797행 Chrome 검증은 1,830 ms·heap 증가 24,848,248바이트였으며 **네트워크 시간은 제외**한다. 민감 자료 노출 검사는 0건이다.

## 영구 삭제 범위와 복구 한계

[`scripts/purge-replaced-vehicle-catalog.sql`](../scripts/purge-replaced-vehicle-catalog.sql)은 자동 migration이 아닌 DB 소유자 전용 일회성 템플릿이다. 검증한 버전·해시·행 수 placeholder를 바인딩하고 새 원본·staged 행 전체 일치, 권한·함수·트리거·외래키 경계를 검사한다. 분류 전용 7개 테이블을 잠그고 다음 상태로 만든다.

- `snote_catalog_private.datasets`, `catalog_entries`: 검증한 새 버전과 14,797행만 유지.
- `snote_catalog_private.active_dataset`: 새 버전 활성화.
- `snote_catalog_private.legacy_entries`, `legacy_backup_manifest`, `custom_entries`, `public.zc_vehicle_taxonomy`: 이전 분류·백업·회사 직접 입력 자료 삭제.

임시 해제한 4개 행 변경 방지 트리거는 커밋 전에 복구한다. 검증 실패 시 활성화·삭제·트리거 변경을 함께 롤백한다. 실제 차량·고객·계약·회계·회원·사진 자료는 수정하지 않는다.

브라우저도 새 파일 검증 후 `zerocar-office-v13-taxonomy`, `snote-research-20261107-custom-taxonomy` 두 분류 IndexedDB와 `snote-company-taxonomy-pending:research-20261107-v1:<회사 UUID>:<계정 UUID>` 형식의 이전 pending 키만 삭제한다. 전체 저장소를 비우지 않는다. 다른 탭이 삭제를 막으면 완료 처리하지 않고 재시도할 수 있다.

**영구 삭제 커밋 후에는 이전 DB 행이 없어 active 포인터만 되돌릴 수 없다.** 승인된 이전 회사 직접 입력 분류는 별도 백업을 만들지 않으며 사후 복구할 수 없다. 이전 글로벌 정적 자료를 다시 게시하려면 이전 Git 원본을 명시적으로 검증하고 별도 버전으로 restaging해야 한다. 이전 캐시·CSV·차량 문자열을 자동 복원하지 않는다.

[신규 manifest rollback](../supabase/rollbacks/20261210123944_vehicle_catalog_manifest.sql)은 추가한 두 함수만 제거하며 데이터를 복구하지 않는다. 삭제 후 `20261107002437_researched_vehicle_catalog_replacement.sql`을 수동 재실행하지 않는다. 이전 첫 백업·불변 트리거 전제 때문에 실패할 수 있다. 신규 manifest 마이그레이션은 이전 백업 생성 절차와 독립적이다.

## 다음 스냅샷

수집기 [`fetch-bravi-vehicle-catalog.py`](../scripts/fetch-bravi-vehicle-catalog.py)는 `BRAVI_API_USERNAME`·`BRAVI_API_PASSWORD` 환경변수 또는 숨김 입력을 사용한다. 비밀번호·토큰을 명령 인자·소스·문서·로그·결과 파일에 넣지 않는다. 환경변수를 안전하게 설정한 뒤 존재하지 않는 비공개 출력 디렉터리에 수집한다.

```bash
python3 scripts/fetch-bravi-vehicle-catalog.py --transport curl --no-prompt --output-dir /private/new-bravi-snapshot
python3 scripts/build-bravi-vehicle-catalog.py /private/new-bravi-snapshot/catalog-flat.raw.json --expected-total 14797 --output /private/review/vehicle-catalog.json --manifest-output /private/review/vehicle-catalog.manifest.json
```

수집은 모든 페이지가 검증돼야 원본·수집 manifest를 함께 게시한다. 빌드는 오프라인이다. 예시 건수는 이번 고정 원본의 값이며 다음 수집의 검증 건수에 맞춰 검토한다. 빌더 버전은 소스 상수이므로 다음 게시에 새 버전을 부여하고 클라이언트·공개 manifest·DB 버전·해시를 함께 확정한다. 활성 버전을 덮어쓰지 않고 같은 검증·게시·readback 절차를 따른다.

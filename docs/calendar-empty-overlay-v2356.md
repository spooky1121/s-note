# 달력 전체가 비어 보이는 오류 · v2.356

Google에 업무 일정이 처음 연결될 때 ‘별도 변경 없음’을 JSON `null`로 저장했다. 기존 매핑을 갱신하는 경로는 SQL NULL로 정규화했지만 최초 INSERT는 다르게 처리했다. 달력 조회가 JSON `null`을 실제 업무 일정 변경값으로 포함했고, 화면의 엄격한 응답 검증이 그 항목을 거부하면서 정상적인 개인 일정도 함께 보이지 않았다.

운영에서 신규 업무 매핑 12개와 개인 매핑 8개의 빈 표현만 SQL NULL로 바로잡았다. 기존 일정 17개와 상세 정보 1개의 전후 전체 행 지문이 동일했고, 사용자가 새로고침 후 일정이 다시 보인다고 확인했다. 일정 원본과 Google 일정은 복구 작업으로 수정·삭제하지 않았다.

재발 방지는 별도 마이그레이션 `20261213024642_calendar_overlay_null_normalization.sql`로 적용했다. 운영 적용 이력은 `20261213025643 / calendar_overlay_null_normalization`이다. 매핑을 INSERT하거나 변경할 때 JSON `null`만 SQL NULL로 정규화하고, 조회에서도 빈 JSON 값을 실제 변경으로 내보내지 않는다. 기존 빈 표현 정리는 반복 실행해도 같은 결과를 낸다. 정상적인 변경 객체·삭제 표시·동시 수정의 버전 검사는 유지한다. 기존 적용 마이그레이션과 화면의 실제 잘못된 응답 검증을 완화하지 않는다.

실제 격리 PostgreSQL의 최초 동기화 RPC 응답을 운영 화면 store에 넣어 오류를 재현하고 수정 후 통과 여부를 검사한다. 모의 Google 데이터로 최초 INSERT·후속 UPDATE·유효한 변경과 삭제·계정 격리·원본 보존을 검증한다. 운영 사용자의 실제 Google 앱에서 직접 수정·삭제하는 전 과정은 별도 실사용 검증 범위이며, 이 회귀 검증으로 성공 처리하지 않는다.

새로운 서비스·라이브러리·권한 확대는 없다. 작은 값 비교를 기존 매핑 쓰기에 추가하며, 달력 조회의 빈 값 조건만 강화한다. Edge와 클라이언트의 동기화 로직·캐시는 바꾸지 않는다.

롤백은 웹만 v2.355로 되돌릴 수 있다. 데이터 보존을 위한 빈 값 정규화는 유지하는 것이 안전하다. DB 전체 롤백이 꼭 필요하면 `docs/sql/calendar-null-overlay-rollback.sql`로 기존 list_v3 정의를 복원하고 새 정규화 트리거·함수만 제거한다. 이미 정리한 빈 표현은 되돌리지 않는다. 정상 일정과 실제 변경 객체, Google 연결, 매핑 기록, 비밀키는 삭제하지 않는다.

검증 결과: 실제 운영 engine/repository → 격리 PostgreSQL → 기존 화면 store 경로 7건, 독립 보존·권한·롤백 검사 7건을 통과했다. 변경 마이그레이션을 적용한 상태로 기존 기간·반복·예외·긴 설명·목록 상한·Google 반복·연동 중지/계정 격리 회귀 7건도 통과했다. 독립 검토와 작성자 검사의 중복 범위를 총계로 합산하지 않는다. 운영 함수 원문·권한·트리거와 원본 행 지문도 대조했다.

변경 파일:

- `supabase/migrations/20261213024642_calendar_overlay_null_normalization.sql`
- `tests/google-calendar-overlay-null.sql.cjs`
- `docs/sql/calendar-null-overlay-rollback.sql`
- `docs/calendar-empty-overlay-v2356.md`
- `index.html`의 버전 정보만 변경

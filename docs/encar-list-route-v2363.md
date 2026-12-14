# 엔카 공개 매물 목록 첫 경로 (v2.363)

차량번호만 눌러도 S-NOTE가 가진 차량 자료(제조사·차종 그룹·연식·주행거리)로 엔카 공개 목록을 먼저 찾는다. 사용자 입력이나 URL은 추가하지 않는다.

## 흐름

1. 화면(`assets/encar-id.js`)은 기존 요청에 선택 항목 `hints:{make,group,year,km}`만 더한다. 값은 `context.car`의 `make`(없으면 `brand`/`manufacturer`), `group`(없으면 `model`), `year` 앞 4자리, `km`(쉼표 제거)에서 가져온다. 연식과 주행거리가 모두 있을 때만 보낸다. 진단(simple) 요청에는 보내지 않는다.
2. `functions/api/encar-id.js`는 로그인·직원 확인 뒤 hints를 검증한다. 형식이 틀리면 400이다. hints는 pending key에 포함되어 다른 힌트의 요청과 합쳐지지 않는다. hints가 없으면 기존과 같은 경로만 쓴다.
3. 첫 경로: `https://api.encar.com/search/car/list/general?q=(And.Hidden.N._.Manufacturer.<허용 제조사>._.Year.range(<연식-1>01..<연식+1>12)._.Mileage.range(<km-100>..<km+100>).)&sr=|ModifiedDate|0|60&count=true`. 허용 목록에 없는 제조사는 조건에서 빼고 연식·주행거리만 쓴다. 차량번호·VIN·차종 그룹·인증·자유 문구는 외부로 보내지 않는다.
4. `ServiceCopyCar==='ORIGINAL'`만 남기고 제외 ID, ±100km 밖, ±1년 밖은 버린다. 정렬 순서: ① 공백·기호를 뺀 `Model`에 group 포함, ② `FormYear`가 연식과 같음, ③ 주행거리 차이가 작음. 최대 6개.
5. 후보마다 `https://fem.encar.com/cars/detail/{Id}` HTML의 `__PRELOADED_STATE__`를 `JSON.parse`로만 읽는다. 다음을 모두 확인한다: `cars.base.vehicleNo`(공백·하이픈 정규화) 전체 번호 일치, `vehicleId`(숫자)가 Id와 같음, `manage.dummy===false`, `advertisement.status==='ADVERTISE'`. 동시 2개, 상세 확인 단계 6초, 이 경로 전체 10초다. readside API는 쓰지 않는다.
6. 하나만 확인되면 `provider:'encar'`로 응답한다. 저장 버튼은 기존 확인·저장 절차에 `provider:'encar'`로 저장한다. 두 개 이상 확인되면 409 `ENCAR_AMBIGUOUS`로 막고 해외 경로로 넘기지 않는다. 그 밖의 경우(차단·후보 없음·불일치·종료·시간 초과·예외)는 남은 45초 예산으로 기존 해외 검색을 hints 없이 그대로 실행한다.
7. 요청은 두 호스트만 쓰고 `redirect:'error'`, `credentials:'omit'`, 목록 1MiB·상세 3MiB 상한, 취소 연동이다. 401·403·429를 받으면 새 상세 요청을 멈춘다.

## 새 서버 모듈 `functions/_shared/encar-id-list.mjs` export

| 이름 | 인자 | 반환 |
|---|---|---|
| `findEncarListAdvertisement` | `{ plate, hints, excludeIds = [], signal, deadlineAt, fetchImpl = fetch }` | `{status:'found', plate, id, provider:'encar', sourceUrl, counts}` 또는 `{status:'ambiguous'\|'not_found'\|'blocked'\|'skipped'\|'aborted', code, counts}` (일반 실패는 throw하지 않음) |
| `normalizeEncarListHints` | `value` (요청의 hints, 없으면 `undefined`) | `null` 또는 고정된 `{make?, group?, year?, km?}`. 형식 오류는 `INVALID_REQUEST` throw |
| `encarListUsable` | `hints` | year·km가 정수면 `true` |
| `encarListMake` | `make` | 허용된 엔카 제조사 이름 또는 `''` |
| `buildEncarListUrl` | `hints` | 목록 URL 또는 `''` |
| `rankEncarListResults` | `(results, hints, excludeIds = [])` | `[{id, model, year, distance}]`, 최대 6개 |
| `readEncarPreloadedState` | `html` | 파싱된 객체 또는 `null` |
| `verifyEncarDetailState` | `(state, { id, plate })` | `{code:'FOUND'\|'ENCAR_PLATE_MISMATCH'\|'ENCAR_ID_MISMATCH'\|'ENCAR_DUMMY'\|'ENCAR_NOT_ADVERTISING'\|'ENCAR_STATE_MISSING'}` |
| `normalizeEncarPlate` | `value` | 공백·하이픈을 지운 번호 |
| `ENCAR_LIST_LIMITS` | — | `{candidates:6, concurrency:2, listMs:4000, verifyMs:6000, totalMs:10000, listBytes, detailBytes, kmWindow:100, yearWindow:1, resultCount:60}` |

`createEncarIdHandler`에는 테스트용 `listLookup` 주입 인자가 추가됐다. 기본값은 `findEncarListAdvertisement`다.

## 검증

`tests/encar-id-list.test.mjs` 12개(합성)는 다음을 다룬다:
- 힌트 형식과 목록 URL에 번호·VIN·그룹이 들어가지 않는지
- 정렬 우선순위, 복제·제외·범위 밖 제거
- 공백·하이픈·3자리 번호와 2자리 부분 일치 거절, 숫자 vehicleId, dummy·종료
- 동시 2개·후보 6개 상한, 모호·차단·취소·시간 제한
- 핸들러: 첫 경로 성공 시 `encar`, 실패·예외 시 hints 없는 기존 경로, 모호 409, 잘못된 hints 400, 서로 다른 hints의 pending 분리, 진단 경로 영향 없음

기존 `encar-id-api.test.mjs` 71개도 통과한다. 실제 엔카 응답 형식과 제조사 이름 표기(특히 `쉐보레(GM대우)`, `르노코리아(삼성)`, `KG모빌리티(쌍용)`)는 실광고 표본으로 재검증이 필요하다.

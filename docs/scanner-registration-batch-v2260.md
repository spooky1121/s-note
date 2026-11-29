# 경리 스캐너 등록증 번호 분석·여러 장 스캔 · v2.260

기준 main은 `66a4f87cbbdceb024131c0e64f92ac725788d66c`이다. 경리/관리자의 기존 스캐너 화면을 확장한다. 딜러 차량등록의 Google OCR 경로와 운영자 자체 OCR 시험실은 변경하지 않는다.

## 등록증 분석과 보관

- 새로 저장한 문서는 기존 Google Vision 분석으로 종류와 방향을 확인한다. **자동차 등록증이며 방향이 확실한 경우에만** 원본을 올바른 방향으로 돌린 파생 이미지의 상단 30%를 JPEG로 잘라 `/api/scanner-registration`에 보낸다. 번호 분석을 위해 원본 전체를 다시 Google에 보내지 않는다.
- `자동차등록번호` 항목명과 같은 행의 오른쪽 글자 위치·신뢰도를 함께 검사한다. 두 자리·세 자리 번호와 지역명이 붙는 구형 번호를 지원한다. 불확실한 한글·낮은 신뢰도·잘못된 형식·복수 후보는 임의 보정하지 않고 **차량번호 확인 필요**로 표시한다.
- 확정 번호는 이번 로그인 썸네일 아래와 보관 목록에 표시한다. 목록에는 **분류**를 추가하며 행을 누르면 기존 이미지 확대 팝업으로 연다.
- 새 다운로드 이름은 확정된 등록증에만 `스캔-YYYYMMDD자동차등록증<차량번호>.jpg`를 적용한다. 날짜는 원래 스캔 저장 시각의 **한국 시간(Asia/Seoul)** 기준이다. 실제 다운로드도 회전된 전체 이미지를 JPEG로 인코딩하며 PNG 파일의 확장자만 바꾸지 않는다.
- 저장 원본의 바이트·파일명·SHA256·리비전과 기존 업로드 ACK는 바꾸지 않는다. 번호가 미확정이면 새 번호 파일명을 만들지 않는다. 분석용 상단 이미지도 별도 보관하지 않는다.
- 분류·회전·번호 상태는 원본 ID/리비전/SHA에 연결한 별도 메타데이터에 보관한다. 기존 이력 전체를 자동 분석하지 않으며 과거 문서는 선택 후 **문서 분석**으로 요청한다. 실패·확인 필요 상태를 새로고침만으로 반복 과금하지 않고 명시적인 재시도로 처리한다.

## 권한과 요청 범위

- 두 분석 API 모두 기존 로그인·상사·경리/관리자 권한과 현재 문서의 활성 상태를 확인한다. 분석 전후와 저장 시 원본 동일성을 다시 확인하며 로그아웃·상사 전환·삭제 후 늦게 온 응답은 화면에 적용하지 않는다.
- 번호 API는 인증된 같은 출처의 multipart `companyId,id,revision,file`만 받는다. JPEG 형식·최대 5MB·회전 후 원본 너비와 정확한 상단 30% 높이를 검사한다. 임의 URL이나 Storage 경로는 받지 않는다. 브라우저가 보낸 파생 이미지의 픽셀 자체가 원본에서 유래했는지 서버가 증명하는 방식은 아니다.
- 같은 원본의 진행 중 번호 요청을 공유한다. Google 호출 동시 제한과 기존 오류 처리를 유지한다. 브라우저·일반 로그·관측에는 OCR 원문, 주소, 번호가 포함된 파일명이나 제공자 오류 본문을 남기지 않는다. 저장하는 판독 자료는 확정 번호와 정해진 분석 상태뿐이다.
- 메타데이터 준비에는 `supabase/migrations/20261129043250_scanner_analysis_metadata.sql`이 필요하다. 기존 원본 테이블·업로드 계약을 수정하지 않는 추가 마이그레이션이며 공개 클라이언트의 직접 읽기·쓰기를 허용하지 않는다.

## 여러 장 스캔

- **Windows 연결 도우미 1.2.0**과 WIA 자동급지장치(ADF)를 지원하는 스캐너에서 여러 장을 연속 처리한다. 최대 **10장·장당 5MB·전체 30MB**, 앞면 스캔이다. 평판 유리는 한 장씩 사용한다.
- 페이지별 미리보기와 순서를 확인하고 **전체 저장**을 눌러야 업로드한다. 장별 크기·SHA256을 검증하며 네트워크 오류·응답 불확실 시 같은 파일·요청 ID로 재시도하고 이미 완료한 페이지는 다시 저장하지 않는다. 서버가 저장을 명확히 거절한 경우에는 기존 정책에 따라 파일을 다시 선택하거나 재스캔해야 할 수 있다.
- 급지 중지는 이미 받은 페이지를 남긴다. 용지 없음·걸림·장수/용량 제한도 완료 페이지를 확인할 수 있게 안내한다. 닫기·취소·로그아웃·권한 회수·만료는 보관 중인 임시 바이트를 정리한다.
- 기존 1.1.0 도우미의 한 장 스캔은 유지한다. 여러 장 기능은 기존 도우미를 종료하고 1.2.0 설치 파일로 업데이트해야 사용할 수 있다. 설치·장치 범위는 [Windows 연결 안내](scanner-connector-windows.md)를 따른다.

## 검증과 한계

고객 자료 대신 생성 이미지·합성 계정·격리 PostgreSQL을 사용했다.

- 격리 SQL 메타데이터 **14개**, 기존 분석 API **13개**, 신규 번호 API **12개**, 번호 파서 **16개**를 통과했다. 권한·상사 분리·삭제/리비전 변경·확정 번호 충돌·원본/ACK 불변·재시도·동시 요청·잘못된 이미지/응답을 포함한다.
- 실제 Pages 빌드와 native Worker에서 **6개 그룹**을 통과했다. 이 시험의 Supabase·Google 통신은 가상 응답이며 실제 운영 DB를 사용하지 않는다.
- 연결 도우미의 가상 장치 HTTP 프로토콜 **49개**와 Windows x64 자체 포함 크로스 빌드를 검증했다. 실제 복합기의 ADF·드라이버·Wi-Fi 연결 및 사용자 PC 설치·자동 시작은 별도 현장 확인 대상이다. 모든 프린터의 스캔/자동급지를 보장하지 않는다.
- 실제 Google에는 **합성 문서만 총 5회** 호출했다. 1800×2400 등록증 분류·정방향 판정과 대응하는 1800×720 상단 이미지의 `123 가 4567` → `123가4567` 추출이 성공했다. 처음 공백 없이 렌더링한 번호는 Google이 한 글자를 누락했으며 파서는 번호를 추측하지 않고 확인 필요로 처리했다. 신뢰도 기준이나 형식 검사를 완화하지 않았다.
- 위 결과는 제한된 합성 사례의 기능 검증이며 실제 등록증의 정확도 수치가 아니다. 실제 Google 시험은 제공자 호출과 파서를 직접 실행한 것이며 운영 사이트의 실제 계정·저장소를 이용한 종단 시험은 아니다.

최종 브라우저 회귀와 배포 확인은 별도 결과 증적에 기록한다. 작업 환경 증적은 `/workspace/work/scanner-registration-batch-v2260/`의 `plate-server-summary.json`, `plate-workerd-results.json`, `live-synthetic-confirmed-results.json`에서 확인한다.

## 로컬 재검증

Node 24 이상을 사용한다. 격리 SQL 시험에는 PGlite 0.5.14, Worker 시험에는 Wrangler 4.152.0의 Miniflare가 필요하다. 아래 시험은 Google 키나 운영 DB가 필요하지 않다. API 시험 파일은 전역 통신 대역이 겹치지 않게 각각 실행한다.

```sh
npm install --prefix /tmp/snote-v2260-tests --no-save @electric-sql/pglite@0.5.14 wrangler@4.152.0
export NODE_PATH=/tmp/snote-v2260-tests/node_modules
node --test tests/scanner-registration-v2260.test.mjs
node tests/scanner-analysis-metadata.sql.cjs
node --test --test-isolation=none tests/scanner-analysis-api-v2257.test.mjs
node --test --test-isolation=none tests/scanner-registration-api-v2260.test.mjs
node --test tests/scanner-device-batch-v2260.test.cjs
node --test tests/scanner-metadata-client-v2260.test.cjs
npx --prefix /tmp/snote-v2260-tests wrangler pages functions build functions --outfile /tmp/snote-v2260-worker.mjs
node tests/scanner-analysis-v2257.workerd.cjs /tmp/snote-v2260-worker.mjs
dotnet run --project tools/scanner-connector/ScannerConnector.Tests/ScannerConnector.Tests.csproj --configuration Release
```

브라우저 시험은 저장소의 기존 Playwright 의존성과 Chromium을 준비한 뒤 `node tests/scanner-registration-batch-v2260.browser.cjs`로 실행한다. Windows 네이티브 이미지 변환·패키징은 기존 `scanner-connector.yml` 워크플로에서 검증하며, 실제 설치 파일은 해당 CI 산출물의 해시를 기준으로 확인한다.

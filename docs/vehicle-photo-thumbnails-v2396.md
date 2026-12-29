# 차량 사진 썸네일

S-NOTE와 CNOTE는 같은 비공개 저장소와 데이터베이스를 사용한다. 마이그레이션은 S-NOTE에서 한 번만 적용한다.

## 저장과 표시

- 실차 사진 업로드와 첨부 등록이 확정되면 브라우저가 가운데를 기준으로 400×250 WebP를 만든다. 별도 비공개 테이블에 최대 64 KiB까지 저장한다. 원본을 덮어쓰지 않으며 등록증과 성능점검기록부는 제외한다.
- 목록이 조회하는 첨부 정보에는 준비 여부만 추가된다. 화면에 보이는 차량부터 필요한 사진을 요청한다. 목록의 썸네일과 상세보기의 원본은 별도 요청으로 관리하고 로그아웃, 권한 변경, 원본 삭제 시 이전 결과를 폐기한다.
- 기존 업로드는 원래 등록자가 자신의 목록을 열 때 필요한 원본만 한 번 사용해 썸네일을 채운다. 수신자나 다른 직원이 열람하는 상황에서는 조회만 한다. 썸네일이 생성되지 않았거나 표시할 수 없을 때는 원본을 쓴다.
- 실차 사진이 없으면 기존 차종 카탈로그를 사용한다. 카탈로그 이미지는 첨부, 서류 수, 고객 전송 대상으로 취급하지 않는다.
- 원본을 삭제하면 외래 키에 의해 썸네일도 삭제된다. 휴지통에서 복원하거나 파일 경로가 바뀌면 이전 썸네일을 사용하지 않는다. 경로 변경 시 이전 버전은 접근할 수 없으며 원본 항목을 삭제할 때 함께 정리된다.

## 적용 순서

1. S-NOTE의 `20261229052918_login_company.sql`, `20261229053117_vehicle_photo_thumbnails.sql`, `20261229053125_company_listing_photo_thumbnails.sql`을 공용 DB에 차례대로 적용한다.
2. 두 앱에서 새 코드가 동작하면 일반 재고, 공유 차량, 상사매물과 상세 화면을 확인한다. 로그인 상태에서만 접근하며 공유를 해제하면 접근할 수 없어야 한다.
3. 되돌릴 때는 두 앱을 이전 버전으로 복원한 뒤 `supabase/rollbacks`의 파일을 053125, 053117, 052918 순서로 실행한다. 원본은 유지되며 생성된 썸네일은 사라진다.

## 로컬 검증

기존 테스트용 Playwright와 Chromium을 사용한다. `NODE_PATH`에는 PGlite가 설치된 node_modules를 지정한다. 두 앱 비교 시 `CNOTE_ROOT`에 CNOTE 작업 디렉터리, `CAR_FIXTURES`에 WebP 폴더를 지정한다. 별도 지정이 없으면 S-NOTE와 합성 그림만 사용한다.

```sh
node tests/vehicle-photo-thumbnails.sql.cjs
node --test tests/company-listing-photo-thumbnails.sql.test.cjs tests/company-listing-thumbnail-api.test.mjs tests/company-listing-document-api.test.mjs
node tests/vehicle-thumbnail-upload.browser.cjs
node tests/vehicle-thumbnail-list.browser.cjs
node tests/received-share-thumbnails.browser.cjs
node tests/vehicle-model-images.browser.cjs
```

가상 재고 4대 기준 원본 합계는 3,942,194바이트였다. 목록용 WebP 합계는 22,506바이트였고 JSON으로 받은 응답 본문은 30,020바이트였다. S-NOTE와 CNOTE의 1440px, 390px 화면 모두 목록에서 원본 0건, 해당 차량 확대나 상세보기에서 원본 1건을 확인했다. 운영 데이터나 실제 네트워크 지연을 측정한 결과는 아니다.

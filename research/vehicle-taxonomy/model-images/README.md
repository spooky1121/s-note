# S-NOTE 차종별 대표 사진

차종 DB `bravi-20261210-v1`의 14,797개 등급 중 2,626개에 사진을 연결했다. 330개 제조사별 모델 코드에 해당한다. 차종이 여러 엔진·하이브리드 모델로 나뉘더라도 세대와 차체가 같으면 대표 사진을 공유할 수 있다. 사진의 색상, 휠, 세부 옵션, 연식별 사양까지 보증하지 않는다.

| 상태 | 사진 수 | 연결 기준 |
| --- | ---: | --- |
| matched | 313 | 차종·세대·차체에 맞는 개별 등급만 연결 |
| conditional | 8 | 연식, 세대 또는 차체 확인 필요. 후보 모델 코드만 보관 |
| hold | 1 | 2세대 트랜짓 커넥트. 현재 DB에 있는 1세대에는 연결하지 않음 |

## 목록 표시

- 사진 원본은 비공개 `snote_catalog_private.model_image_webp`에 저장한다. `model_images`는 파일명, 해시, 제조사, 모델 코드, 세대, 상태와 검토 사유를 보관한다.
- `model_image_entries`는 데이터셋 버전과 등급별 `research_id` 조합으로 유일하다. `active_model_images` 뷰는 활성 버전, 확정 매칭, 원본이 모두 있는 경우만 반환한다. `image_sha256`으로 원본과 조인한다.
- v2.391부터 사진이 없는 차량의 목록에 표시한다. 활성 상사 회원만 호출할 수 있는 `snote_vehicle_model_images`가 현재 카탈로그와 확정 연결을 조회한다. 목록에서는 차종·세대·등급 정보만 최대 16개씩 보내고, 식별자가 없을 때는 일치하는 모든 등급이 같은 사진으로 연결된 경우에만 표시한다. 원본 테이블은 공개하지 않는다. 직접 등록한 사진이 있으면 우선한다. 대체 이미지를 매물 원본으로 복사하거나 후보 코드를 이용해 차명만으로 추정하면 안 된다.
- v2.392부터 이전 분류 ID와 한글·영문 차명이 섞인 차량은 제조사, 세대, 차체를 대조한다. 같은 세대의 부분변경 사진은 검토한 조합에만 허용한다. 테슬라 모델 3·Y·S, 기아 스포티지 NQ5·모하비 HM·레이 TAM 승용이 해당한다. 목록과 확대 화면에 ‘참고 이미지’로 표시하며 실차 사진과 등급별 확정 연결은 변경하지 않는다. 장축형과 밴 등 다른 차체는 제외한다.
- 확정 사진과 같은 세대의 참고 사진이 모두 없으면 같은 모델의 다른 세대, 유사한 차체 순으로 대체 사진을 선택한다. 차종 정보도 없는 수기 차량에는 기본 세단을 쓴다. 이 단계는 목록 표시용이며 차량 서류, 실제 사진, 카탈로그의 연결 상태는 그대로 유지된다. 새 원본을 등급에 연결하면 다음 조회부터 해당 사진이 우선한다.
- v2.394부터 대체 사진은 목록과 확대 화면에서 별도 문구 없이 표시한다. 같은 세대 사진에는 ‘참고 이미지’ 표시를 유지한다. 목록의 실차 사진은 기본 이미지와 같은 8:5 크기에 맞춰 가운데를 보여 주고, 확대 시 전체 원본을 표시한다.
- 차종 DB 버전이 변경되면 이전 연결이 새 버전에 자동으로 적용되지 않는다. 새 카탈로그의 세대·등급 분류와 해시를 검토해야 한다.

## 재현과 확인

저장소 루트에서 원본 ZIP과 별도 출력 폴더를 지정한다. 빌드 명령은 네트워크에 접속하지 않는다.

```sh
python3 scripts/build-vehicle-model-images.py 차량이미지_WebP_400_322대.zip /tmp/snote-model-images
```

`matches.csv`에서 `badge_rule`은 +로 시작하면 등급명 포함, !로 시작하면 제외하는 정규식이다. `badge_detail`은 세부 등급과 완전히 일치해야 한다. 하이루프, 리무진, 휠체어 리프트 같은 별도 차체는 등급과 세부 등급 양쪽에서 제외한다. 원본 SHA-256과 크기, 카탈로그 해시, 등급 중복, 누락을 검사한다.

마이그레이션 `20261228124114_vehicle_model_images.sql`이 적용된 DB용으로 메타데이터와 연결을 담은 `00-matches.sql`, 원본을 담은 `01-webp.sql`부터 `09-webp.sql`까지를 생성한다. 순서대로 적용된 상태이며 재실행 시 같은 연결과 원본은 중복되지 않는다. 원본 ZIP과 생성 SQL에는 전체 이미지가 들어 있으므로 웹 정적 자산에 넣지 않는다.

최종 결과는 `review.csv`, `bindings.csv`, `expected.json`에서 확인할 수 있다. 원본 322장의 총 용량은 5,157,146바이트다. 이미지의 SHA-256 목록과 전체 등급별 연결 해시를 DB에서 다시 계산해 일치함을 확인했다.

## 외형을 확인할 때 참고한 공개 자료

- [쉐보레 스파크 부분변경](https://www.yna.co.kr/view/AKR20180523077600003) · [기아 3세대 K5 헤드램프](https://www.hyundaimotorgroup.com/ko/story/CONT0000000000001174)
- [트래버스 부분변경 헤드램프](https://www.top-rider.com/article/view/trd202202080004) · [현대 더 뉴 스타리아](https://www.hyundaimotorgroup.com/ko/tv/CONT0000000000207377)
- [아우디 Q5 2세대 부분변경](https://www.etnews.com/20210609000077) · [아우디 Q5 3세대](https://www.audi-mediacenter.com/en/press-releases/the-new-audi-q5-suv-proven-concept-in-its-third-generation-16232/download#page=3)
- [현대 아이오닉 하이브리드](https://www.hyundai.com/contents/repn-car/catalog/ioniq-hybrid-catalog.pdf#page=10) · [포르쉐 718 박스터](https://newsroom.porsche.com/dam/jcr%3A978756a4-bb53-4139-a491-e6e9500b23dc/S16_0015_en.pdf#page=3)
- [폭스바겐 5세대 폴로](https://www.volkswagen-newsroom.com/en/vehicle-data-polo-5-profile-20046) · [KGM 뉴 토레스](https://www.newswire.co.kr/newsRead.php?no=1034812&picno=597423) · [국내 RS5 스포트백](https://www.vwgk.co.kr/mediaCntr/press-releasesView?idx=295)

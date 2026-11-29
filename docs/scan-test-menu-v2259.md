# 운영자 스캔 테스트 페이지 · v2.259

운영자 메뉴와 페이지 제목을 **스캔 테스트**로 통일하고, 구현한 자체 OCR 실험실을 연결한다. 원본 등록증 사진과 차량번호·VIN·차명·모델연도 입력 카드를 제공한다. 운영자 로그인과 권한 검증을 재사용하고 딜러 화면·기존 Google Vision 경로는 유지한다.

사용자는 아직 자체 서버가 없어 페이지부터 확인하기로 했다. 현재 CPU 모델은 개발환경에서 검증된 상태이며 운영 호스팅은 연결하지 않는다. 페이지에서 사진 미리보기·확대·직접 입력을 사용할 수 있다. 미설정 응답 `OCR_SETUP_REQUIRED`는 **‘자체 OCR 서버 연결 전입니다. 사진 미리보기와 직접 입력을 확인할 수 있습니다.’**로 표시한다. 자동 판독 성공을 꾸미거나 Google로 전송하지 않는다.

운영자 페이지를 공개하는 것과 CPU 서버 배포·연결은 별도다. 추가 서버·요금제 가입·Cloudflare 비밀값·운영 DB 설정은 변경하지 않는다. 향후 CPU 서비스가 준비되면 기존 중계 API의 서버 간 연결을 설정해 같은 화면에서 판독한다.

관련 검증은 서버 미설정 전용 UI 단위 시험, PC/모바일 메뉴·제목·사진/입력 카드·연결 안내·수동 입력·재시도 브라우저 시험, 기존 OCR UI 회귀다. 기존 실제 모델·오프라인 API 검증은 [자체 OCR 보고서](operator-self-ocr-v2258.md)에 구분해 기록되어 있다.

공식 Cloudflare 자료 기준으로 Python 모델 서비스는 [Containers](https://developers.cloudflare.com/containers/) 같은 CPU 실행 환경에 연결할 수 있다. Containers는 Workers 유료 플랜과 사용량 과금 대상이며, 현재 계정 요금제와 실제 Containers 실행은 확인하지 않았다. [공식 요금](https://developers.cloudflare.com/containers/platform/pricing/).

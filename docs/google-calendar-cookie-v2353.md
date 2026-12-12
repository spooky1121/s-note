# Google 연결 쿠키 전달 · v2.353

운영 Edge의 응답에서 앱 연결 쿠키와 Cloudflare `__cf_bm` 보안 쿠키가 각각 별도 Set-Cookie 헤더로 반환됐다. Pages 프록시가 Headers.get() 결과를 단일 필드로 복사하여 두 쿠키를 합쳤고, 외부 Domain/Expires 속성이 앱 쿠키와 섞여 브라우저가 연결 쿠키를 거부했다. 이 때문에 Google 동의 후 `GOOGLE_OAUTH_BROWSER_REQUIRED`가 표시됐다.

운영 확인은 code/state/사용자 인증 없이 빈 callback 요청으로 진행했고, 쿠키 개수·이름·속성만 보관했다. 실제 보안 쿠키 값은 기록하지 않았다. 과거 단일 쿠키 합성 응답 테스트에는 이 중간 서버 헤더가 없어 결함을 발견하지 못했다.

## 변경

Pages 프록시에서 여러 Set-Cookie를 getSetCookie/getAll로 읽고, 해당 API가 없는 경우에도 Expires의 쉼표와 따옴표를 구분한다. 정확히 하나의 `__Secure-snote_gcal`만 허용하고 43~128자의 URL-safe 확인값 또는 빈 삭제값을 검사한다. 다른 쿠키와 모든 원본 속성은 전달하지 않는다.

브라우저에는 S-NOTE 자체의 canonical `Path=/api/`, HttpOnly, Secure, SameSite=Lax, Max-Age600 또는0만 보낸다. 외부 Domain과 Cloudflare 쿠키를 전달하지 않는다. 성공한 connect 응답에 유효한 연결 쿠키가 없으면 Google 페이지로 이동할 인증 URL을 전달하지 않는다.

들어오는 중복 쿠키·state/PKCE/nonce·유효 S-NOTE 세션·상사/담당자 검사는 유지한다. 제3자 쿠키 허용이나 브라우저 보안 완화를 요구하는 수정이 아니다. v2.352의 한 번만 사용하는 로그인 복귀 처리도 유지한다.

## 검증 범위

혼합 헤더의 실제 HTTPS Chromium 재현에서 수정 전 거부와 수정 후 정상 저장/왕복, 헤더 순서·생성/삭제·native API/combined fallback·Expires/quoted value·잘못되거나 중복된 앱 쿠키를 검사한다. Workers 실제 Headers와 현재 Pages/workerd 경로도 확인한다. 실제 Google 동의의 최종 성공은 웹 배포 후 새 연결 요청으로 재시험한다.

이 변경은 Pages 프록시와 테스트·릴리스 정보만 바꾼다. DB 마이그레이션이나 Edge 재배포는 필요하지 않으며 현재 검증한 Edge버전6을 유지한다. 기존 일정·인증 토큰·암호화키·Secret은 바꾸지 않는다.

롤백은 웹을 v2.352 `7456fd8f9a93abca002ca2b44d89d3314655fa8e`로 되돌린다. 데이터나 Secret 삭제는 하지 않는다. 이 롤백은 확인된 쿠키 전달 문제를 다시 포함하므로 필요하면 Google 연결 시작을 일시 중지한다.

# 아침결 배포와 복구

[작업 원칙](AGENTS.md) · [화면 기준](design.md) · [기능 명세](FEATURES.md) · [회귀 검사](docs/reader-quality.md)

기본 범위는 로컬 검증까지다. 커밋·푸시·배포·실제 알림은 사용자가 명시한 범위에서만 진행한다. 배포 확인에 실제 발송이나 기사 재생성을 사용하지 않는다.

## 1. 변경과 검증

작업 시작 전 [원본 GitHub](https://github.com/boclair98/achim-gyeol)의 `main`을 기준으로 삼는다. `git status -sb`와 `git fetch origin main`으로 변경을 확인하고, 로컬 작업이 없고 단순히 뒤처진 경우 `git merge --ff-only origin/main`으로 갱신한다. 작업 중인 파일과 분기된 커밋은 보존한다.

[CI](.github/workflows/ci.yml)와 같은 Node 22, pnpm 11.16.0, JDK 21, Maven을 사용한다. 운영 DB·발송 키가 없는 환경에서 재현 테스트의 실패를 먼저 확인한 뒤 수정하고 다음 검사를 실행한다.

| 위치 | 순서대로 실행할 명령 |
| --- | --- |
| 저장소 루트 | `git diff --check HEAD`, `node scripts/check-container-images.mjs`, `node --test scripts/guide-links.test.mjs scripts/morning-operations.test.mjs` |
| `backend` | `mvn --batch-mode clean verify` |
| `frontend` | `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm test:unit`, `pnpm build`, `pnpm exec playwright install chromium webkit`, `pnpm test:e2e` |
| `frontend` 두 터미널 | 첫 창에서 `node tests/static-server.mjs`를 실행하고 둘째 창에서 `node scripts/load-smoke.mjs http://127.0.0.1:4173 100 10`을 실행한다. 검사 후 첫 창에서 종료한다. |

- [배포 설정](coders.yaml)은 `standalone`이다. [플랫폼](PLATFORM.md)의 기본 로그인 동작을 가정하지 않는다. 공개 서비스는 `web` 하나로 유지하고 [관리자 권한](backend/src/test/kotlin/kr/briefly/web/AdminAuthorizerTest.kt), [기기 식별](backend/src/test/kotlin/kr/briefly/web/RequesterIdentityTest.kt), [개인화 응답 캐시 제외](frontend/tests/offline.test.mjs)를 확인한다.
- 변경분·새 파일·공개할 이력에 인증값, 기기 정보, 백업, 개인 메일, 테스트 캡처가 들어가지 않았는지 확인한다. 기존 VAPID 및 서버 비밀값을 보존한다.

## 2. 데이터 변경이 있다면

1. [Flyway 이력](backend/src/main/resources/db/migration/)에 새 버전으로 추가한다. 기존 행의 기본값·제약, 외래 키, 인덱스, 잠금 범위와 직전 앱 버전의 읽기·쓰기 호환성을 검토한다.
2. [암호화 백업](docs/BACKUP_AND_RESTORE.md)의 최근 성공 시각과 복구 가능 여부를 확인한다. 복구 시험은 격리한 PostgreSQL에서만 한다. 발송과 수집을 끄고 외부 연결을 차단한다.
3. 변경 전후 Flyway 상태와 [스키마 검증](backend/src/main/resources/application.yml), 발행본·기사 ID·출처·정정 이력·활성 구독 수를 비교한다. 누락이나 예기치 않은 변화가 있으면 전환을 멈춘다.

## 3. 승인된 운영 반영과 확인

1. 직전 정상 배포와 커밋을 기록한다. [배포 절차](README.md#githubcoders-배포-절차)에 따라 자동 배포 설정을 먼저 확인한다. 원본 `main`과 실제 [조직 포크](https://github.com/coders-kr/achim-gyeol)의 전체 SHA 및 CI 결과를 대조하고 기존 Coders `morningnews`에 반영한다. 이미 시작된 배포를 중복 요청하지 않는다.
2. 대상 배포가 `ready`인지 확인하고 [운영 모니터](.github/workflows/production-monitor.yml)의 홈 응답, `/actuator/health`의 `UP`, `/api/briefings/today`의 발행일과 기사 목록을 대조한다. 빈 목록을 정상 발행으로 기록하지 않는다.
3. 실제 발행일로 전체·받은 뉴스, 공유 제목, 원문, 목록 복귀, 메일 미리보기를 확인한다. 360·390·768·1440px에서 확인한 주소와 결과, 미검증 항목을 남긴다.
   - 자동 배포와 수동 요청을 겹치지 않는다. 배포 ID와 사이트의 응답을 비교한다. 배포 응답에 커밋이 없다면 이를 기록하고 서비스 워커·메타데이터·실제 API 동작으로 교체 여부를 검증한다.
   - 이전 창의 신고 내용이나 설정 입력을 지우도록 강제로 새로고침하지 않는다. 이전 창을 닫고 다시 방문한 상태와 새 프로필에서 각각 확인한다. 운영 편집실에서는 로그인 전 화면만 확인하고 발송과 기기 삭제, 정정 검사는 격리한 환경에서 수행한다.
4. [평일 07:30 KST 발송](.github/workflows/morning-briefing.yml)과 [누락 복구](.github/workflows/delivery-guardian.yml)를 유지한다. 준비·제공자 접수·실패·대기와 실기기 수신을 구분한다.

## 4. 실패 시

전환 전이면 기존 정상 배포를 유지한다. 전환 뒤 오류가 발생하면 영향 경로와 시각을 기록하고 현재 DB와 호환되는 직전 정상 버전으로 복구한 뒤 3절의 조회를 반복한다. DB를 임의로 되돌리거나 발송 이력을 지우지 않는다. 발행·알림 사고는 [사고 대응 절차](docs/INCIDENT_RESPONSE.md)에 따라 처리한다.

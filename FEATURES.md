# 아침결 기능과 합격 기준

[작업 규칙](AGENTS.md) · [화면 설계](design.md) · [회귀 검사 기록](docs/reader-quality.md) · [배포·복구](DEPLOY.md)

독자가 알림에서 발행일을 확인하고 한 편을 읽은 뒤 같은 자리로 돌아오는 흐름을 우선한다. 기능을 바꿀 때 아래 표에서 영향을 받는 동작과 실패 사례를 먼저 고른다.

## 발행본을 빠르게 읽고 근거를 대조할 때

1. **홈에서 고르기** — 전체 뉴스 링크에 실제 기사 수와 발행본의 예상 읽기 시간을 표시한다. 시간이 없거나 0이면 생략한다. 넓은 지면에서 제목 뒤에 붙이는 문장은 검증된 본문에서 고른다. [추가 문장 검사](frontend/tests/full-article.test.mjs)로 출처 중복과 정정, 수치 경고, 예외 조건을 확인한다.
2. **제목만 보기** — 받은 뉴스와 공개 뉴스에서 제목, 분야, 정정·주의 및 읽음 표시를 남기고 목록 사진을 요청하지 않는다. 본문에는 원래 사진을 표시한다. 이 기기에서 두 경로의 선택을 공유하며 저장소가 막혀도 기사에서 돌아올 때는 유지한다. [목록 검사](frontend/tests/e2e/edition-layout.spec.ts)
3. **문장별 근거에서 돌아오기** — 본문의 근거 버튼과 연결된 인용에만 복귀 버튼을 둔다. 근거 순서가 달라도 실제로 누른 본문 버튼에 초점을 돌려준다. URL과 탐색 기록을 변경하지 않는다. [근거 검사](frontend/tests/e2e/received-accuracy.spec.ts)
4. **지난 뉴스와 관심 분야** — 미리보기를 펼친 뒤 Tab으로 추가 제목을 읽을 수 있어야 한다. 필터를 해제하면 검색창으로 돌아온다. 관심 분야 전체를 해제한 경우 이유를 알려주고 하나 이상 선택해야 저장할 수 있다. 읽기 분량과 알림 동의는 별개다. [보조 화면 검사](frontend/tests/e2e/support-polish.spec.ts)

## 독자가 확인할 수 있는 동작

| 화면과 행동 | 합격 기준과 예외 | 관련 검사 |
| --- | --- | --- |
| 홈에서 주요 뉴스 열기 | 한국 시간의 발행일과 전날 보도 기준일을 구분한다. 실제 핵심 기사를 최대 세 건 표시한다. 최신 판이 비었으면 이전 공개판의 실제 날짜를 표시한다. | [홈과 신고](frontend/tests/e2e/home-and-reports.spec.ts) |
| 전체 뉴스와 받은 뉴스에서 검색하기 | `/briefing/`은 12건씩, `/briefing/delivery/`는 전체를 표시한다. 더 보기를 누르기 전에도 해당 판의 모든 기사에서 제목·분야·요약을 검색한다. 분야와 정렬을 유지하고 핵심 기사와 관심 분야 기사를 중복 표시하지 않는다. | [검색과 정렬](frontend/tests/e2e/edition-reading.spec.ts) · [더 보기](frontend/tests/e2e/daily-letter.spec.ts) |
| 기사 링크를 열고 돌아오기 | 날짜와 기사 ID를 보존하고 이전 `#news-ID` 링크도 연다. 직접 열었던 기사가 첫 12건 밖에 있으면 해당 행까지 표시한다. 목록에서 열어 다음 기사로 이동했어도 처음 누른 행의 위치와 초점을 복원한다. | [기사 이동](frontend/tests/e2e/received-sections.spec.ts) · [복귀 위치](frontend/tests/e2e/received-polish.spec.ts) |
| 큰 글자로 읽고 원문 확인하기 | 사진을 못 불러와도 제목과 본문을 읽을 수 있다. 문장 근거와 관련 보도를 구분하고 정정된 수치에 이전 근거를 연결하지 않는다. 원문 이동 후에도 기사 주소를 유지한다. | [근거와 정정](frontend/tests/e2e/received-accuracy.spec.ts) · [기사 화면](frontend/tests/e2e/received-briefing.spec.ts) |
| 지난 뉴스에서 날짜 저장과 검색하기 | `/archive/` 미리보기는 날짜당 최대 다섯 제목이다. 검색은 공개된 전체 기사 제목에 발행일·분야 조건을 적용한다. 저장함에서 더 보기를 누르면 실제로 보이는 첫 추가 결과로 이동한다. 저장소 차단 시 영구 저장을 약속하지 않는다. | [지난 뉴스](frontend/tests/e2e/archive-search.spec.ts) · [서버 조회](backend/src/test/kotlin/kr/briefly/ArchiveLookupTest.kt) |
| 연결이 끊긴 뒤 다시 읽기 | 날짜를 지정하면 같은 날짜의 유효한 저장본만 안내와 함께 표시한다. 없으면 재시도와 지난 뉴스 경로를 제공한다. 잘못된 응답이 정상 저장본을 덮지 않도록 검증한다. 기기·인증 요청은 공용 캐시에서 제외한다. | [응답 검증](frontend/tests/daily-letter.test.mjs) · [오프라인](frontend/tests/offline.test.mjs) |

## 입력과 저장

- **읽기 설정** — [설정 화면](frontend/components/PreferenceCenter.tsx)에서 관심 분야를 하나 이상 선택한다. 분량은 빠르게·기본·깊게 중에서 고른다. 온라인 조회 중에는 먼저 편집할 수 있고 저장은 조회가 끝난 뒤 가능하다. 조회가 실패하고 수신 동의를 직접 바꾸지 않았다면 기기 저장 결과를 알리고 재연결을 안내한다. [지연·실패·중복 저장 검사](frontend/tests/e2e/reader-settings-state.spec.ts)
- **알림** — [기기 알림](frontend/components/PushControls.tsx)에서 등록·테스트·해지를 구분한다. 접속이나 읽기 설정 저장만으로 해지한 알림을 재등록하지 않는다. 권한 차단과 상태 조회 실패를 구분한다. 다른 기기가 남아 있는 경우와 마지막 기기를 해지한 경우를 모두 확인한다. [알림 검사](frontend/tests/e2e/notification-settings.spec.ts)
- **오류 신고** — [신고 양식](frontend/components/ReportIssue.tsx)에서 기사와 공백을 제외한 내용이 필요하다. 본문은 최대 600자다. 전송 중에는 중복 제출을 막는다. `POST /api/stories/{id}/feedback`의 204 응답에만 접수를 안내한다. 응답을 잃어도 입력을 유지하고 동일한 신고로 재시도한다. 성공·실패 후 Escape로 닫으면 신고 버튼에 초점이 돌아온다. [브라우저 검사](frontend/tests/e2e/home-and-reports.spec.ts) · [저장·중복 검사](backend/src/test/kotlin/kr/briefly/ArchiveLookupTest.kt)

## 기능을 추가하거나 고칠 때

1. **실패를 재현한다.** 시작 주소, 입력, 기대 결과를 적는다. 화면은 역할과 레이블을 기준으로 조작하고 API는 로컬에서 모의한다. 날짜·기사 ID·요청 본문과 응답 후 화면을 함께 검사한다.
2. **필요한 부분만 수정한다.** 새 양식은 레이블, 필수 값, 공백, 길이 경계, 연속 제출, 지연·실패 후 재시도와 키보드 복귀를 확인한다. 서버에도 입력 한도와 접근 범위를 적용한다. 비공개 판과 미래 판은 공개 조회에서 제외한다.
3. **같은 검사와 주변 흐름을 다시 실행한다.** 정적 빌드를 갱신한 뒤 [Playwright 설정](frontend/playwright.config.ts)의 세 프로필에서 확인한다. 기본 설정은 서비스 워커를 차단하므로 오프라인 전환은 별도 세션으로 확인한다. 실제 발행본으로 360·390·768·1440px에서 긴 제목, 글자 확대, 가로 넘침과 최소 44px 조작 영역도 살핀다.

## 기술 범위

[Next.js 정적 화면](frontend/next.config.ts), [Kotlin·Spring Boot 공개 API](backend/README.md), PostgreSQL·Flyway와 웹 푸시를 사용한다. 평일 오전 7시 30분은 한국 시간의 정기 알림 일정이다. [메일 미리보기](frontend/app/briefing/delivery/preview/page.tsx)는 발송 기능이 없다. 이번 지침 적용에 결제, 새 인증 서비스, 데이터베이스 이전, 실발송은 포함하지 않는다.

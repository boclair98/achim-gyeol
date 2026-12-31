# 아침결 개발 자료 적용표

[작업 규칙](../AGENTS.md) → [화면 기준](../design.md) → [기능별 합격 기준](../FEATURES.md) → [검증·배포·복구](../DEPLOY.md)

## 2026년 12월 31일 · 새해 지면

바이브 코딩 가이드의 일곱 분야 944개 문서와 루트 안내 두 개에서 관련 규칙을 검색했다. 아래 경로는 가이드 모음 기준이며, 원문과 검색 색인은 배포물에 포함하지 않는다.

| 참고한 문서 | 아침결 적용 지점 |
| --- | --- |
| `01-design-ui/hangul-typography/SKILL.md`, `wensity-typography/SKILL.md` | [제목·메타](../frontend/components/ReceivedBriefing.module.css), [한글 본문](../frontend/components/ArticleBody.module.css)에서 실제 굵기, 자간, 행간, 어절 보호와 확대를 확인한다. |
| `01-design-ui/design-spacing-rhythm/references-layout-and-type.md`, `references-responsive-accessibility.md`, `refactoring-ui/SKILL.md` | [첫 지면](../frontend/app/landing.css), [목차](../frontend/components/ArticleNavigation.module.css)와 하단 안내에서 간격, 터치 영역, 선택 상태를 다듬는다. |
| `01-design-ui/design-web-interface-guidelines/AGENTS.md`, `02-frontend/progressive-web-app/SKILL.md` | [공통 제호](../frontend/app/chrome.css)의 동작 줄이기와 [저장본 검증](../frontend/tests/offline.test.mjs)을 함께 확인한다. |
| `06-testing-quality/playwright-expert/SKILL.md`, `04-infra-devops/deploy-readiness/SKILL.md` | [화면 회귀 검사](../frontend/tests/e2e/edition-layout.spec.ts), [실제 발행본 대조와 이전 배포 확인](../DEPLOY.md)을 적용한다. |

## 이전 발송 목록

12월 20~21일의 바이브 코딩 자료 19종 발송 목록과 별도 한글 타이포 안내를 검토했다. 1~16번은 발송 목록에서 파일명만 확인했다. 해당 행은 아침결에서 그 주제를 다루는 방법이다. 17~19번은 전달 기록의 고정 커밋에서 원문도 확인했다. 아래에 연결한 프로젝트 문서와 검사에 적용한 범위를 기록했다. 외부 스킬을 자동 실행하거나 메일 원문을 저장하지 않는다.

## 발송 목록과 적용 위치

| 순서 | 파일 | 아침결에서 확인할 내용 |
| --- | --- | --- |
| 1 | `vibe-coding-design-web-interface-guidelines.md` | 모바일에서 제목을 생략하지 않고 원문과 목록 버튼의 크기와 초점을 확인한다. [기사 조작 검사](../frontend/tests/e2e/received-polish.spec.ts) |
| 2 | `vibe-coding-design-md-format.md` | 별도 대문자 사본 없이 [화면 기준](../design.md)에 참고 화면, 선택 이유, 적용 영역과 합격 기준을 기록한다. |
| 3 | `vibe-coding-agent-playbook-saas.md` | [작업 규칙](../AGENTS.md)에서 GitHub 동기화, 변경 전 실패 재현, 변경 후 검사 순으로 안내한다. |
| 4 | `vibe-coding-deploy-operations-runbook.md` | [운영 절차](../DEPLOY.md)에서 로컬 검사, 운영 승인, 이상 발생 시 복구를 나눈다. |
| 5 | `vibe-coding-design-system-zcode.md` | [색과 글꼴](../frontend/app/globals.css), [독자 화면](../frontend/components/ReceivedBriefing.module.css)의 기존 역할별 색상을 유지하고 본문 행간을 공유한다. |
| 6 | `vibe-coding-claude-code-nextjs-aws.md` | [Next.js 정적 빌드](../frontend/next.config.ts)와 [컨테이너](../frontend/Dockerfile)를 유지한다. 서비스가 Coders에서 동작하므로 AWS 전환은 제외한다. |
| 7 | `vibe-coding-reliability-operations-checklist.md` | [모니터](../.github/workflows/production-monitor.yml)와 [장애 대응](INCIDENT_RESPONSE.md)을 운영 점검에 연결한다. |
| 8 | `vibe-coding-hangul-typography.md` | [본문](../frontend/components/ArticleBody.module.css)과 [근거](../frontend/components/StoryNotes.module.css)에 자간 0과 행간 1.68을 적용한다. [글꼴 검사](../frontend/tests/e2e/edition-reading.spec.ts)로 실제 로딩을 확인한다. |
| 9 | `vibe-coding-micrographic-design.md` | 목록 번호·구분선·상태 문구와 발행일의 가독성을 확인한다. [목록](../frontend/components/NewsEditionIndex.tsx)의 읽음 표시에는 아이콘과 글자를 함께 쓴다. |
| 10 | `vibe-coding-database-migrations.md` | [Flyway 이력](../backend/src/main/resources/db/migration/)을 보존하고 변경할 때 이전 버전과의 호환성, 백업과 복구를 대조한다. |
| 11 | `vibe-coding-audit-db-schema.md` | [서버 통합 검사](../backend/src/test/kotlin/kr/briefly/ArchiveLookupTest.kt)와 [복구 지침](BACKUP_AND_RESTORE.md)에서 기사 ID·출처·정정 이력 보존을 확인한다. |
| 12 | `vibe-coding-enhance-web-forms.md` | [신고 양식](../frontend/components/ReportIssue.tsx)의 입력 설명에 실패 이유를 연결하고, 다른 기사 신고를 선택하면 첫 기사에 초점을 보낸다. [키보드 검사](../frontend/tests/e2e/home-and-reports.spec.ts) |
| 13 | `vibe-coding-security-testing.md` | [인증·기기 응답의 캐시 제외](../frontend/tests/offline.test.mjs), [요청자 구분](../backend/src/test/kotlin/kr/briefly/web/RequesterIdentityTest.kt)을 확인한다. |
| 14 | `vibe-coding-supabase-skill.md` | [기존 서버](../backend/README.md)의 PostgreSQL과 Spring 권한 경계를 유지한다. 새 Supabase 클라이언트·계정은 만들지 않는다. |
| 15 | `vibe-coding-use-design-md-ko.md` | 한글 어절 보호와 긴 문자열 줄바꿈, 글자 확대, SUIT의 굵기별 로딩을 [화면 검사](../frontend/tests/e2e/edition-reading.spec.ts)에 포함한다. |
| 16 | `vibe-coding-deploy-readiness.md` | [CI](../.github/workflows/ci.yml)에서 문서 링크를 검사한다. 발행·알림 점검과 배포 후 확인은 [운영 절차](../DEPLOY.md)를 따른다. |
| 17 | [vibe-coding-web-perf-cloudflare.md](https://github.com/cloudflare/skills/blob/0e09df4cdbd66350c9d4d3b07e888fc58b3d229b/skills/web-perf/SKILL.md) | 아래 목록 초기 표시 측정과 [로컬 부하 검사](../frontend/scripts/load-smoke.mjs)를 구별한다. |
| 18 | [vibe-coding-playwright-expert.md](https://github.com/Jeffallan/claude-skills/blob/8c285cb28d3fe4a2529282559729d45380229ffa/plugin/skills/playwright-expert/SKILL.md) | [읽기](../frontend/tests/e2e/edition-reading.spec.ts)와 [신고](../frontend/tests/e2e/home-and-reports.spec.ts)는 역할·이름으로 조작하고 모의 응답과 자동 대기를 쓴다. 실패 추적은 [Playwright 설정](../frontend/playwright.config.ts)에 남긴다. |
| 19 | [vibe-coding-stripe-integration.md](https://github.com/SkillMedev/full-stack-web-dev/blob/9a51571ec637b9ac8dd79f92d3ab74b740530466/skills/stripe-integration/SKILL.md) | 아침결은 무료이며 결제 요구사항이 없다. 결제 키, 결제창, 구독 과금, 웹훅은 적용 대상에서 제외한다. |

## 함께 받은 참고 자료와 선택 이유

- [디자인 문서 모음](https://github.com/ndjordjevic/agentic-ai-wiki/blob/HEAD/raw/github/voltagent-awesome-design-md.md)과 [한국어 기본값](https://skillmd.com/skills/cskwork/korean-frontend-defaults)을 대조했다. 한국어 기본값의 음수 자간보다 별도 한글 안내와 [CJK 가이드](https://github.com/heydamir/unslop/blob/main/skills/unslop/references/cjk.md)의 본문 자간 0을 우선했다. 이미 로컬에서 제공하는 SUIT 세 굵기를 유지한다. [Korean Typography](https://skillmd.com/skills/dohyeon-kr/korean-typography)는 원문을 확인하지 못해 발송 기록의 한글 지침만 참고했다.
- [스킬 목록](https://github.com/reason-machines/ai-agent-skills/blob/HEAD/skills/awesome-agent-skills/SKILL.md)과 [기능 출시 가이드](https://github.com/newmindsgroup/ai-agent-skills-library/blob/HEAD/dist/skills/saas-mvp-launcher/SKILL.md)는 새 도구를 설치하기 전에 독자에게 필요한 기능인지 판단하는 데 참고했다. [에이전트 지침 작성법](https://dev.to/koansak/how-to-write-agentsmd-and-claudemd-for-your-team-2026-1ca5)에 따라 공통 작업 순서는 한 곳에 두고 분야별 문서를 연결한다.
- [프런트엔드 테스트 지침](https://github.com/practicajs/the-frontend-testing-skill)을 참고해 재현 조건과 기대 결과를 먼저 작성하고 실패 원인을 검토한 뒤 수정한다. [배포 점검](https://github.com/tarunccet/pm-skills/blob/HEAD/pm-vibe-coding/skills/deploy-checklist/SKILL.md)과 [출시 점검](https://github.com/dangogit/ncode-saas-toolkit/blob/HEAD/plugins/ncode-saas-toolkit/skills/ncode-shipping-checklist/SKILL.md)에서 기존 서비스에 해당하는 환경 분리, 비밀값, 오류 복구를 골라 적용했다.

## 2026년 12월 30일 · 읽기와 운영에 적용한 일곱 분야

공통 자료의 분류에 따라 현재 동작과 맞닿는 항목을 골랐다. 적용의 근거는 이 저장소의 코드와 재현 결과다. 예시 계정과 설치 절차, 다른 프로젝트의 설정은 가져오지 않았다.

| 분야 | 이번에 적용한 조건 | 확인할 위치 |
| --- | --- | --- |
| 한국어 화면과 접근성 | 제목 세 건, 긴 글자와 확대, 초점 복귀와 용어 구분 | [홈](../frontend/components/BriefingApp.tsx) · [기사](../frontend/components/ArticleBody.tsx) |
| 프런트엔드 | 첫 진입과 재방문, 날짜 고정, 저장 시각, 이전 창과 새 캐시의 공존 | [발행본](../frontend/lib/use-received-edition.ts) · [워커](../frontend/public/sw.js) |
| 서버와 데이터 | 전체 제목 조회, 동시 신고, 수치 대조와 발행본 잠금 | [조회](../backend/src/main/kotlin/kr/briefly/service/BriefingService.kt) · [저장](../backend/src/main/kotlin/kr/briefly/service/NewsBriefingGenerator.kt) |
| 배포와 복구 | 중복 배포 방지, 같은 프로젝트와 공개 경로로 검증 | [배포](../DEPLOY.md) · [사고 대응](INCIDENT_RESPONSE.md) |
| 권한과 개인정보 | 기기 변경 후 이전 응답 차단, 관리자 연결 종료와 실제 작업 확인 | [설정](../frontend/components/PreferenceCenter.tsx) · [편집실](../frontend/components/OperationsConsole.tsx) |
| 테스트와 성능 | 문제를 재현한 뒤 수정, 시간 경계와 중복 시도, 확대와 오프라인 확인 | [브라우저](../frontend/tests/e2e/edition-recovery.spec.ts) · [발행 검증](../backend/src/test/kotlin/kr/briefly/DeliveryIntegrityTest.kt) |
| 작업 절차와 기록 | 보존할 계약과 완료 기준, 검증 환경과 한계를 분리 | [기능](../FEATURES.md) · [회귀 검사](reader-quality.md) |

## 2026년 12월 29일 로컬 확인

- 수정 전에 발행일·첫 문장의 음수 자간, 신고 실패 후 입력란에서 빠진 오류 설명, 다른 기사 신고 시 사라지는 키보드 초점을 검사로 재현했다. 수정 후 두 뉴스 경로에서 글자 크기 세 단계와 신고 양식 동작을 확인했다.
- 전체 검사 중 WebKit에서 저장함의 더 보기를 누른 뒤 새 결과에 초점이 가지 않았다. [버튼이 나타나는 즉시 누르는 검사](../frontend/tests/e2e/archive-search.spec.ts)를 추가하자 세 환경 모두에서 재현됐다. 이전 검색 결과의 초점 처리를 화면 표시 전에 끝내도록 고친 뒤 일반 조작과 즉시 조작을 세 환경에서 각각 다섯 번씩 실행해 30회 모두 통과했다.
- 공개 뉴스와 받은 뉴스에서 실제 9건의 순서와 4571번 기사의 사진, 큰 글자, 원문 이동, 목록 복귀를 360·390·768·1440px로 확인했다. 목록·다음·크게·원문은 가로세로 44px 이상이었다.
- Chromium에서 정적 빌드와 로컬 발행본 응답을 연결해 사진을 불러온 뒤 첫 조작 직전까지 관측했다. 8회 관측에서 첫 콘텐츠 표시는 56~124ms, 당시 가장 큰 콘텐츠 표시는 92~168ms였다. 입력 직후를 제외한 레이아웃 이동 점수의 합은 최대 0.0003이었다. 실제 이용자의 장기 측정값이나 운영 서버 지표로 사용하지 않는다.
- [링크 검사](../scripts/guide-links.test.mjs)는 README에서 시작해 네 문서와 이 표까지 갈 수 있는지, 연결한 내부 파일이 정확한 대소문자로 존재하는지 검사한다. 외부 사이트에는 접속하지 않는다.
- 로컬 정적 서버에 동시 10개씩 홈 요청 100건을 보냈다. 실패는 없었고 응답 시간 95번째 백분위수는 21ms였다.

### 수정 후 전체 재검사

GitHub main `d5cbd12`에 로컬 변경을 적용한 상태에서 린트와 정적 빌드, Maven 검증을 통과했다. 아래 합계는 마지막 실행 기준이다. 위 초점 반복 검사와 [이전 점검](reader-quality.md)의 수치는 더하지 않았다.

| 검사 | 통과 건수 |
| --- | ---: |
| 브라우저 3개 프로필에서 각각 144건 | 432 |
| 프런트엔드 단위 | 112 |
| 백엔드 단위·통합 | 160 |
| 발행 운영 절차·문서 링크 | 13 |
| 합계 | 717 |

브라우저는 데스크톱 Chromium, Android Chromium, iPhone WebKit 프로필을 사용했고 백엔드는 H2로 검사했다. 실기기와 운영 DB에서의 검증, GitHub Actions 실행, 운영 배포, 실제 신고와 알림 발송은 하지 않았다.

# nl-scenario-pipeline

자연어 시나리오를 시작점으로, 테스트 코드·실행·리포트까지 이어지는 자동화 파이프라인 PoC입니다.

루트 [`test-data/users-test-scenarios.csv`](test-data/users-test-scenarios.csv)를 두 패키지가 공유하며, 실행 방식만 다릅니다.

| 패키지 | 한 줄 요약 | README |
|--------|-----------|--------|
| [playwright-test-e2e](playwright-test-e2e/) | `executeScenario()` + Playwright Test — 회귀·CI·리포트·영상 | [README](playwright-test-e2e/README.md) |
| [playwright-mcp-e2e](playwright-mcp-e2e/) | CLI가 Playwright MCP를 직접 호출 — `rules` / `llm` 러너 | [README](playwright-mcp-e2e/README.md) |

```
nl-scenario-pipeline/
├── test-data/
│   ├── users-test-scenarios.csv      # 두 패키지 공유 시나리오 CSV
│   └── scenario-writing-guide.md     # CSV Step · Expected Result 작성 가이드 (QA용)
├── playwright-test-e2e/              # Playwright Test — 회귀·CI
├── playwright-mcp-e2e/               # Playwright MCP CLI 러너 (rules 기본)
├── docs/troubleshooting/             # PoC 구축 중 이슈·해결 기록
├── .cursor/mcp.json                  # Cursor용 Playwright MCP (test-e2e 탐색·작성)
└── README.md
```

## 프로젝트 비교

| | [playwright-test-e2e](playwright-test-e2e/) | [playwright-mcp-e2e](playwright-mcp-e2e/) |
|---|---------------------------------------------|-------------------------------------------|
| **실행** | `npx playwright test` | `npm run run` |
| **브라우저 API** | Playwright Test (`page`, `locator`) | Playwright MCP (`browser_*` 도구) |
| **Step 해석** | `executeScenario()` 코드 | `rules.js`(기본) 또는 `llm.js`(선택) |
| **MCP 역할** | Cursor에서 UI 탐색·작성 (선택) | CLI 러너가 MCP 서버를 직접 호출 |
| **Cursor 필요** | 탐색·작성 시만 | 불필요 |
| **OPENAI_API_KEY** | 불필요 | `llm` 모드만 필요 |
| **CI·회귀** | 적합 (리포트·영상·병렬) | `rules` 제한적 · `llm`은 비결정성 |
| **결과물** | `test-results/`, `playwright-report/` | `results/` (JSON 로그·스크린샷) |
| **시나리오 CSV** | [test-data/users-test-scenarios.csv](test-data/users-test-scenarios.csv) | 동일 (공유) |
| **CSV 작성 가이드** | [scenario-writing-guide.md](test-data/scenario-writing-guide.md) | 동일 (공유, `executeScenario` 기준) |

## PoC 현황

Agent Studio의 로그인·설정·조직 관리 화면으로 파이프라인을 검증 중입니다. 이 저장소가 검증하는 범위는 아래와 같습니다.

| 화면 | 기능 |
|------|------|
| 로그인 | 아이디·비밀번호로 접속 |
| 대시보드 | 로그인 후 진입. 우측 최상단 톱니바퀴에서 설정 메뉴를 연다 |
| 설정 메뉴 | `사이트 관리`, `조직 관리`, `권한 관리` |
| 조직 관리 | 왼쪽 조직 구조와 오른쪽 사용자 목록을 함께 관리. 사용자 검색·역할 필터·목록 `+ 추가` |
| 사용자 추가 | 이름, 아이디 중복확인, 비밀번호, 소속 조직, 역할을 입력하고 `저장` |
| 사용자 관리 | 사용자 카드의 ⋮ 메뉴에서 `수정`·`비활성화`·`삭제`. 비활성화와 삭제는 확인창을 거친다 |

현재 시나리오 흐름은 다음과 같습니다.

1. `{BASE_URL}/login`에서 로그인
2. 대시보드 우측 최상단 톱니바퀴 → `조직 관리`
3. 조직 관리 화면의 **사용자 목록** `+ 추가`로 `사용자 추가` 모달을 연 뒤 `저장`
4. 등록한 아이디로 검색 → 카드의 ⋮ 메뉴에서 정보 확인 → `비활성화` → `삭제` (`users_lifecycle`, Playwright Test만 지원)

조직 구조 쪽 `추가`는 사용자 등록에 사용하지 않습니다. 실제 URL·계정은 `.env`에만 두고, 시나리오 문구는 [scenario-writing-guide.md](test-data/scenario-writing-guide.md)를 따릅니다.

스테이징에서 마지막으로 통과한 날짜입니다.

| 시나리오 | 내용 | Playwright Test | MCP `rules` |
|----------|------|-----------------|-------------|
| `users_01_01` ~ `users_01_02` | 로그인, 조직 관리 이동 | 2026-12-29 | 2026-12-29 |
| `users_02_01` ~ `users_02_07` | 사용자 추가 유효성 검사 | 2026-12-29 | 2026-12-29 |
| `users_03_01` | 사용자 등록 (실행할 때마다 계정 1개가 남음) | 2026-12-29 (`users_lifecycle` 안에서) | 2026-12-23 |
| `users_03_02` ~ `users_05_01` | 정보 확인 → 비활성화 → 삭제 | 2026-12-29 (`users_lifecycle` 안에서) | 실행 차단 (`llm` 포함) |

`users_lifecycle`은 `users_03_01`부터 `users_05_01`까지 이어서 실행하는 통합 테스트입니다. 계정 1개를 등록한 뒤 스스로 삭제하며, 중간에 실패하면 그 계정이 남습니다.

## 주요 이슈와 해결

PoC 구축(2025.06~08) 중 Expected Result 문구 불일치로 검증이 건너뛰어지는 **False Pass**, 5워커 병렬 실행 시 공유 파일 동시 쓰기 **Race Condition** 등을 해결했습니다. 2026.12에는 `users_02_06`·`users_02_07`이 `qa0A`·`qa0@` 대신 `qa0`를 넣고 통과하던 아이디 부분 문자열 분기, CSV 문장이 쉼표에서 잘리거나 MCP 오류 응답을 놓쳐 메시지 확인 없이 통과하던 문제, `users_lifecycle`이 등록한 계정이 아닌 같은 이름의 사용자를 고를 수 있던 문제도 고쳤습니다. UI 셀렉터 불안정·민감 정보 분리·MCP 탐색/회귀 역할 분리 이슈도 함께 정리해 두었습니다.

상세: [docs/troubleshooting/](docs/troubleshooting/)

## Quick Start

**playwright-test-e2e** — 회귀 테스트

```bash
cd playwright-test-e2e
cp .env.example .env
npm install && npx playwright install
npx playwright test --grep "users_0[12]_"   # 계정을 만들지 않는 9개 시나리오
```

**playwright-mcp-e2e** — MCP CLI 러너

```bash
cd playwright-mcp-e2e
cp .env.example .env
npm install
npm run list
npm run run -- --scenario users_01_01

# (선택) llm 모드 — OPENAI_API_KEY 설정 후
npm run run:llm -- --scenario users_01_01
```

## Cursor + Playwright MCP

[`.cursor/mcp.json`](.cursor/mcp.json)은 **Cursor IDE**에서 Playwright MCP를 쓸 때의 설정입니다. 주로 [playwright-test-e2e](playwright-test-e2e/)에서 UI 탐색·시나리오 작성에 사용합니다.

[playwright-mcp-e2e](playwright-mcp-e2e/)는 Cursor 없이 터미널에서 MCP를 실행합니다.

탐색·작성 가이드: [playwright-test-e2e/docs/mcp-workflow.md](playwright-test-e2e/docs/mcp-workflow.md)

---

**마지막 업데이트**: 2026년 12월 29일

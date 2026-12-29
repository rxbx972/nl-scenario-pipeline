# playwright-test-e2e

[nl-scenario-pipeline](../README.md) 모노레포의 E2E 회귀 테스트 패키지입니다. 

루트 [`test-data/users-test-scenarios.csv`](../test-data/users-test-scenarios.csv)에 자연어로 적어 둔 Step·Expected Result를 `executeScenario()`가 해석해 Playwright Test로 실행하고, 리포트·실패 영상을 수집합니다.

| 도구 | 용도 |
|------|------|
| Playwright MCP (Cursor) | UI 탐색, 셀렉터·시나리오 작성 |
| Playwright Test | 자동화 실행, 리포트·영상 |

시나리오를 새로 만들거나 화면·셀렉터를 확인할 때는 Cursor Playwright MCP를 씁니다. 설계 배경은 [architecture.md](docs/architecture.md)를 참고하세요.

> **현황 (2026-12-29)**: Agent Studio 로그인부터 사용자 등록·비활성화·삭제까지 현행 화면에 맞춰 두었습니다.  
> **마지막 실행 (2026-12-29)**: `users_01_01` ~ `users_02_07` 9/9, `users_lifecycle` 통과. `users_03_01` 단독 실행은 2026-12-23이 마지막입니다.

## 대상 화면

Agent Studio는 AI 에이전트 운영 화면이고, 이 패키지는 그중 로그인과 설정 쪽 조직·사용자 관리를 검증합니다.

| 화면 | 기능 |
|------|------|
| 로그인 | `{BASE_URL}/login`에서 아이디·비밀번호로 접속 |
| 대시보드 | 로그인 후 진입. 우측 최상단 톱니바퀴로 설정 메뉴를 연다 |
| 설정 메뉴 | `사이트 관리`, `조직 관리`, `권한 관리` |
| 조직 관리 | 조직 구조와 소속 사용자 목록을 관리. 사용자 검색, 역할 필터, 목록 `+ 추가` |
| 사용자 추가 | 이름, 아이디 중복확인, 비밀번호, 소속 조직, 역할을 입력하고 `저장` |
| 사용자 관리 | 사용자 카드의 ⋮ 메뉴에서 `수정`·`비활성화`·`삭제`. 비활성화와 삭제는 확인창을 거친다 |

| 단계 | 현재 UI |
|------|---------|
| 로그인 | `{BASE_URL}/login` |
| 사용자 관리 이동 | 우측 최상단 톱니바퀴 → `조직 관리` |
| 사용자 등록 | 사용자 목록의 `+ 추가` → `사용자 추가` 모달 → 중복확인·소속 조직·역할 선택 후 `저장` |
| 정보 확인·비활성화·삭제 | 등록한 아이디로 검색 → 카드의 ⋮ 메뉴 → `수정` / `비활성화` / `삭제` |

조직 관리 화면에는 `추가` 버튼이 두 개 있습니다. 사용자 등록은 **사용자 목록** 쪽만 사용합니다. 실제 URL·계정은 `.env`에만 둡니다. CSV 작성 규칙은 [scenario-writing-guide.md](../test-data/scenario-writing-guide.md)를 참고하세요.


## Quick Start

```bash
cp .env.example .env   # BASE_URL, TEST_USER_* 입력
npm install
npx playwright install
npx playwright test --grep "users_0[12]_"   # 계정을 만들지 않는 9개 시나리오
```

## 프로젝트 구조

```
playwright-test-e2e/
├── tests/
│   ├── agent-studio-users-test.spec.js   # CSV 로드 · executeScenario() 패턴 매칭 · 시나리오 실행
│   └── helpers/
│       ├── load-scenarios.js             # 루트 CSV 로드 (따옴표·쉼표 파싱)
│       └── normalize-test-results.js     # test-results 폴더명 정규화
├── test-data/
│   ├── test-data.json                    # 검증 메시지 · 유효성 실패 입력값
│   └── load-test-data.js                 # .env + JSON 병합 로더
├── scripts/
│   ├── generate_unique_id.py             # TEST_USER_B_ID 자동 갱신
│   └── load_test_data.py                 # Python용 .env 읽기·쓰기 유틸
├── docs/
│   ├── architecture.md                   # 설계 · 데이터 흐름 · MCP+Test 하이브리드 · 아티팩트
│   ├── mcp-workflow.md                   # Cursor MCP 설정 · 시나리오 탐색·작성 흐름
│   └── CONTRIBUTING.md                   # 시나리오 추가 · 주요 함수 · UI 변경 점검
├── global-setup.js                       # 실행 전 TEST_USER_B_ID 생성
├── playwright.config.js                  # Playwright 실행 설정
├── package.json
└── .env.example                          # 환경 변수 템플릿
```

### 문서 (`docs/`)


| 문서                                      | 내용                                                                       |
| --------------------------------------- | ------------------------------------------------------------------------ |
| [architecture.md](docs/architecture.md) | CSV 분리 · `executeScenario` · `.env`/`test-data.json` 역할 · MCP+Test 하이브리드 |
| [mcp-workflow.md](docs/mcp-workflow.md) | Cursor Playwright MCP 설정 · UI 탐색 → CSV/`executeScenario` 반영 흐름           |
| [CONTRIBUTING.md](docs/CONTRIBUTING.md) | 새 시나리오 추가 절차 · 주요 함수 · 코딩 규칙 |


## 환경 설정

### 1. 의존성 설치

```bash
npm install
npx playwright install   # 브라우저 바이너리 (최초 1회)
```

### 2. `.env` 설정

```bash
cp .env.example .env
```


| 변수                                                                           | 설명                                                         |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `BASE_URL`                                                                   | 테스트 대상 URL                                                 |
| `TEST_USER_A_ID` / `TEST_USER_A_PASSWORD`                                    | 로그인용 계정                                                    |
| `TEST_USER_B_PASSWORD` / `TEST_USER_B_NAME` / `TEST_USER_B_INITIAL_PASSWORD` | 사용자 등록 테스트용                                                |
| `TEST_USER_B_ID`                                                             | 실행 시작 시 `globalSetup`이 `scripts/generate_unique_id.py`로 자동 갱신 |


> 민감 정보(URL·계정)는 `.env`, UI 메시지·입력값은 `test-data/test-data.json`에서 관리합니다.

### 3. Cursor + Playwright MCP (선택)

기존 시나리오만 실행한다면 이 단계는 **건너뛰어도 됩니다**. 새 시나리오 작성·UI 탐색이 필요할 때 [mcp-workflow.md](docs/mcp-workflow.md)를 따릅니다.

> 현 프로젝트에서 MCP는 시나리오 탐색·작성에만 사용합니다. 테스트 실행(`npx playwright test`)과는 별개입니다.

## 실행

```bash
npx playwright test --grep "users_0[12]_"              # 로그인·이동·유효성 검사 (계정을 만들지 않음)
npx playwright test --grep "users_02_01"               # 시나리오 1개
npx playwright test --grep "users_lifecycle"           # 등록 → 정보 확인 → 비활성화 → 삭제
npx playwright test --grep "users_0[12]_" --headed --reporter=list
npx playwright show-report
```

> **주의**: `--grep` 없이 실행하면 `users_03_01`과 `users_lifecycle`까지 실행되어 대상 서버에 계정이 만들어집니다.

- `users_03_01`: 삭제 단계가 없어 실행할 때마다 계정이 1개 남습니다.
- `users_lifecycle`: 계정 1개를 등록한 뒤 스스로 삭제합니다. 삭제 전에 실패하면 그 계정이 남습니다. 대상은 이번에 등록한 `TEST_USER_B_ID`로만 찾고, 확인창의 아이디까지 맞을 때만 비활성화·삭제합니다.

실패 시 `test-results/users-XX-YY-chromium/`에서 `video.webm`, `failed.png`, `error-context.md`를 확인합니다. 아티팩트 설정 상세는 [architecture.md#테스트-아티팩트](docs/architecture.md#테스트-아티팩트).

시나리오 목록: [`test-data/users-test-scenarios.csv`](../test-data/users-test-scenarios.csv) · CSV 작성 가이드: [scenario-writing-guide.md](../test-data/scenario-writing-guide.md) · 개발용 실행 옵션: [CONTRIBUTING.md#로컬-실행](docs/CONTRIBUTING.md#로컬-실행)

---

**마지막 업데이트**: 2026년 12월 29일
# Architecture

## 개요

루트 `test-data/users-test-scenarios.csv`의 Step을 **Playwright MCP 프로토콜**로 실행합니다. Playwright Test(`page`, `locator`)를 쓰지 않고 `browser_*` MCP 도구를 호출합니다.

```
루트 test-data/users-test-scenarios.csv
        │
        ▼
  load-csv + placeholders
        │
        ▼
  ┌─────────────────────────────────┐
  │  Step 실행기 (per Step)         │
  │  ┌──────────┐  ┌─────────────┐  │
  │  │ llm.js   │  │ rules.js    │  │
  │  │ OpenAI   │  │ 패턴 매칭    │  │
  │  └────┬─────┘  └──────┬──────┘  │
  │       └───────┬───────┘         │
  │               ▼                 │
  │     PlaywrightMcpClient         │
  │     (stdio → @playwright/mcp)   │
  └─────────────────────────────────┘
        │
        ▼
  browser_navigate / browser_click / browser_snapshot / ...
```

프로젝트·파일 구조는 [README.md](../README.md#프로젝트-구조)를 참고하세요.

## 실행 모드

기본값은 **`rules`** (`OPENAI_API_KEY` 불필요). Playwright MCP만으로 브라우저를 제어합니다.

### `rules` (기본)

`src/runners/rules.js`가 Step 텍스트 패턴을 MCP 호출에 직접 매핑합니다 (`browser_navigate`, `browser_click` 등).

| 시나리오 | 지원 범위 |
|----------|-----------|
| `users_01_01` | 전체 Step |
| `users_01_02` | 전체 Step. 톱니바퀴 → `조직 관리` → 사용자 목록 |
| `users_02_01` ~ `users_02_07` | 전체 Step. 사용자 목록 `+ 추가` 모달의 유효성 검사 |
| `users_03_01` | 전체 Step. 중복확인·소속 조직·역할 선택 후 저장 |
| `users_03_02` 이후 | **실행 차단** (`rules`·`llm` 모두) |

`users_03_02` 이후는 이미 등록된 사용자를 확인·비활성화·삭제합니다. 이 러너는 실행할 때마다 `TEST_USER_B_ID`를 새로 만들어 대상 계정이 없으므로, 다른 사용자를 바꾸지 않도록 브라우저를 열기 전에 오류로 끝냅니다(`config.js`의 `assertScenarioAllowed()`). 이 구간은 `playwright-test-e2e`의 `users_lifecycle`로 확인합니다.

그 밖의 미지원 Step은 오류로 끝나며, `rules.js`에 패턴을 추가해 지원합니다.

### `llm` (선택)

1. CSV Step·Expected Result를 OpenAI에 전달
2. MCP 도구 목록을 function calling으로 노출
3. LLM이 `browser_*` 도구 선택 → 러너가 MCP `callTool` 실행
4. 스냅샷을 LLM에 다시 전달 (최대 15라운드)

**`OPENAI_API_KEY` 필요** — MCP 자체가 아니라 Step 해석용 LLM 때문입니다.

**특징**
- 새 Step을 CSV만으로 시도 가능 (`rules.js` 분기 추가 없이)
- API 비용·비결정성 — 안정적 회귀에는 `rules` 모드 권장

## MCP 클라이언트

`src/mcp/client.js`가 `@modelcontextprotocol/sdk`의 `StdioClientTransport`로 `npx @playwright/mcp@latest` 서브프로세스를 띄웁니다. 루트 [`.cursor/mcp.json`](../../.cursor/mcp.json)이나 `config/mcp.json`은 **Cursor 참고용**이며, 러너는 아래 옵션을 코드에서 직접 전달합니다.

| 옵션 | 설명 |
|------|------|
| `--caps=testing` | `browser_verify_text_visible` 등 검증 도구 활성화 |
| `--headless` | 기본 headless (CLI `--headed`로 해제) |
| `--allowed-origins` | `BASE_URL`과 여기서 파생한 설정·API origin을 세미콜론으로 허용 (`config.js`) |

## 데이터 흐름

```
.env ──────────────┐
                   ├── load-test-data.js ──► testData
test-data/test-data.json┘

루트 test-data/users-test-scenarios.csv ──► load-csv.js
                              └── placeholders.js ──► rules.js / llm.js
```

실행 시작 시 `index.js`가 `generate_unique_id.py`로 `.env`의 `TEST_USER_B_ID`를 갱신한 뒤 위 흐름으로 Step을 실행합니다.

## 결과물

| 경로 | 내용 |
|------|------|
| `results/<scenario>/run-*.json` | Step별 pass/fail 로그 |
| `results/<scenario>/step-*-failed.png` | 실패 시 스크린샷 |

HTML 리포트·`globalTeardown`·실패 영상은 이 프로젝트에 없습니다. [playwright-test-e2e](../../playwright-test-e2e/)가 회귀·리포트·영상을 담당합니다.

## `rules` 패턴 확장

새 Step을 `rules`로 지원하려면 `src/runners/rules.js`에 `step.includes(...)` 분기를 추가합니다.

1. CSV Step 문구와 매칭할 키워드 결정
2. `runStepWithRules()`에 분기 추가 → `McpBrowser` 메서드 호출
3. `npm run run -- --scenario <id>`로 회귀 확인

계정을 바꾸지 않는 Step은 먼저 `llm` 모드로 시도한 뒤, 안정화된 패턴을 `rules.js`로 옮깁니다.

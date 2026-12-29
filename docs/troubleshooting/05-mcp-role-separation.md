# MCP 역할 분리 — 탐색 vs 회귀 실행

> **문서 시점**: 2025.06 ~ 2025.08 파이프라인 PoC 설계·검증. 2026.12 MCP `rules` 러너를 현행 등록 흐름에 맞춤  
> **현재 코드**: `playwright-test-e2e`(회귀) + `playwright-mcp-e2e`(MCP CLI, `rules` 기본) + Cursor MCP(탐색)

---

## 1. 문제 개요

### 배경

자연어 CSV 시나리오를 자동 실행하는 방법으로 **Playwright MCP를 직접 러너로 쓰는 방안**(`playwright-mcp-e2e`)과 **Playwright Test + `executeScenario()`**(`playwright-test-e2e`)을 동시에 검토했다.

### 핵심 질문

> "Cursor + Playwright MCP로 시나리오를 실행하면, 테스트 자동화 파이프라인이 완성되는가?"

### 증상 (MCP 단독 실행 시)

| 항목 | 내용 |
|------|------|
| `rules` 모드 (2025) | 정의된 Step 패턴만 실행 — `users_01_01` 전체, `users_01_02` 일부만 지원 |
| `llm` 모드 | 미지원 Step 탐색 가능하나 **비결정성** — 동일 시나리오 재실행 결과 변동 |
| CI 회귀 | HTML 리포트·영상·병렬 워커 등 Playwright Test 대비 인프라 부족 |
| Cursor 의존 | IDE 세션 기반 탐색은 팀원·CI에서 재현 어려움 |

---

## 2. 원인 분석

### 2.1 도구별 성격 차이

```
Playwright MCP                    Playwright Test
─────────────────                 ─────────────────
browser_* 도구 (프로토콜)          page / locator (코드 API)
LLM·rules로 Step 해석             executeScenario() 결정론적 분기
탐색·대화형에 강함                 CI·병렬·리포트에 강함
비결정성 (llm 모드)               동일 입력 → 동일 결과
```

### 2.2 PoC 비교 결과

| | `playwright-test-e2e` | `playwright-mcp-e2e` |
|---|----------------------|----------------------|
| 실행 | `npx playwright test` | `npm run run` |
| Step 해석 | `executeScenario()` | `rules.js` / `llm.js` |
| 회귀 적합성 (2025-08-04) | **9/9 통과**, 21.9s, 영상·리포트 | `rules` 제한적, `llm` 비결정 |
| 회귀 적합성 (2026-12-23) | **10/10**, 10.3s (`users_lifecycle` 제외) | `rules`: `users_01_01` ~ `users_03_01` |
| OPENAI_API_KEY | 불필요 | `llm`만 필요 |
| Cursor | 탐색·작성 시만 (선택) | 불필요 |

### 2.3 잘못된 가정

| 가정 | 실제 |
|------|------|
| "MCP = 테스트 실행기" | MCP는 **브라우저 조작 프로토콜** — 러너·assertion·리포트는 별도 |
| "자연어면 LLM이 알아서 검증" | Expected Result 키워드 불일치, 입력값 부분 문자열 분기 시 False Pass ([01-false-pass.md](./01-false-pass.md)) |
| "AI 주도 = 전 구간 AI" | 작성·탐색은 MCP, **회귀는 결정론적 코드**가 안정적 |

---

## 3. 해결 방안

### 3.1 선택한 아키텍처: 하이브리드 역할 분리

```
[작성·탐색]  Cursor + Playwright MCP
                  │  browser_snapshot, browser_generate_locator
                  │  UI 확인 · 셀렉터 초안 · CSV 문구 검증
                  ▼
         users-test-scenarios.csv + test-data.json
                  │
                  ▼
         executeScenario() 분기 반영 (spec)
                  │
[회귀·CI]         ▼
         npx playwright test ──► test-results/ · playwright-report/
```

| 레이어 | 도구 | 책임 |
|--------|------|------|
| 탐색·작성 | Playwright MCP (Cursor) | UI 구조 파악, 셀렉터·시나리오 초안, 실패 디버깅 |
| 시나리오 | 루트 CSV | 자연어 Step · Expected Result |
| 실행·검증 | Playwright Test | 결정론적 패턴 매칭, assertion, 아티팩트 |
| MCP CLI | `playwright-mcp-e2e` | 같은 CSV를 MCP로 실행. `rules`는 정의된 Step만, `llm`은 탐색용 |

회귀의 기준 실행기는 계속 Playwright Test다. MCP `rules`는 2026.12에 로그인부터 사용자 등록(`users_03_01`)까지 맞춰, 같은 시나리오를 MCP 경로로도 재현할 수 있게 했다.

### 3.2 MCP 워크플로우 (작성 시)

[playwright-test-e2e/docs/mcp-workflow.md](../../playwright-test-e2e/docs/mcp-workflow.md)에 정리된 5단계:

1. `test-data.json`에 검증 메시지 추가 (필요 시)
2. CSV에 Step·Expected Result 초안
3. MCP로 브라우저에서 Step 수행·`browser_snapshot` 확인
4. `executeScenario()`에 분기·셀렉터 반영
5. `npx playwright test --grep "시나리오ID"` 회귀 확인

### 3.3 검토했으나 채택하지 않은 대안

| 대안 | 미채택 이유 |
|------|------------|
| MCP `llm` 모드만으로 회귀 | 비결정성·API 비용·CI 부적합 |
| MCP `rules`만으로 전 시나리오 | 패턴 추가마다 `rules.js` 유지보수 — 결국 `executeScenario()`와 동형. `users_03_02` 이후는 실행 차단 |
| Playwright Test 없이 MCP만 | 리포트·병렬·영상·워커 제어 미비 |

### 3.4 보안: MCP allowed-origins

Stage로 나가는 요청만 허용하도록 MCP origin을 제한한다. `playwright-mcp-e2e` `config.js`는 `BASE_URL` origin과, 호스트에서 파생한 설정·API origin을 **세미콜론**으로 이어 `--allowed-origins`에 넘긴다. 쉼표로 나누면 페이지가 차단된다.

로그인·조직 관리는 화면 origin 외에 설정 화면과 API origin도 호출한다. `BASE_URL`만 허용하면 이후 요청이 막힌다.

```text
--allowed-origins
https://studio.example.com;https://studio-api.example.com;https://settings.example.com;https://settings-api.example.com
```

Cursor용 [`.cursor/mcp.json`](../../.cursor/mcp.json)은 탐색 세션 설정이다. 실제 호스트는 문서에 적지 않고, 필요하면 `.env`의 `BASE_URL`과 같은 기준으로 제한한다.

### 3.5 2026.12 MCP 러너에서 맞춘 동작

| 항목 | 내용 |
|------|------|
| 도구 인자 | `browser_click` / `browser_type`은 `target` 사용 (`ref` 아님) |
| 로그인 필드 | 비밀번호도 스냅샷상 textbox. 아이디 다음 비밀번호 순으로 입력 |
| 설정 메뉴 | 글로벌 네비게이션의 마지막 버튼 → `조직 관리` |
| 사용자 추가 | `사용자 목록` 이후의 `추가` → 모달 필드 입력 |
| 지원 범위 | `rules`: `users_01_01` ~ `users_03_01`. `users_03_02` 이후는 `rules`·`llm` 모두 실행 차단 |
| 아이디 실패 입력 | `(대문자 포함)` / `(특수문자 포함)` / `(3자 미만)` 라벨. 필드 값은 완전 일치 ([01-false-pass.md](./01-false-pass.md) §5) |

---

## 4. 해결 전후

### Before (단일 MCP 실행기 가정)

```
CSV ──► Playwright MCP (rules/llm) ──► 결과?
         ↑ 비결정 · 패턴 한계 · CI 미비
```

### After (하이브리드)

```
CSV ──► MCP (탐색·작성) ──► spec + CSV 정비
              │
              ▼
         Playwright Test (회귀) ──► 10/10 PASS · 리포트 · 영상

CSV ──► playwright-mcp-e2e rules ──► users_01_01 ~ users_03_01
```

실무 회귀는 `playwright-test-e2e`로 확정한다. `playwright-mcp-e2e`는 같은 CSV를 MCP로 실행하는 경로이며, 계정을 바꾸지 않는 미지원 Step만 `llm`으로 탐색한다. 등록된 사용자를 바꾸는 `users_03_02` 이후는 두 모드 모두 실행을 차단한다.

---

## 5. 검증 결과

| 지표 | `playwright-test-e2e` | `playwright-mcp-e2e` |
|------|----------------------|----------------------|
| 회귀 통과 (2026-12-23) | 10/10, `users_lifecycle` 제외 | `rules`: `users_01_01` ~ `users_03_01` |
| 결정론 | ✅ `includes()` 분기 | `rules` ✅ / `llm` ❌ |
| CI·병렬 | ✅ workers·retry·리포트 | 제한적 |
| 탐색·작성 | Cursor MCP | CLI MCP (동일 프로토콜) |
| OPENAI_API_KEY | 불필요 | `llm`만 필요 |

---

## 6. 결론

1. **문제**: Playwright MCP를 테스트 **실행기**로만 쓰면 비결정성·패턴 커버리지·CI 인프라에서 한계.
2. **해결**: MCP = **탐색·작성**, Playwright Test = **회귀·CI** — 역할 분리.
3. **PoC 가치**: `playwright-mcp-e2e`로 MCP 단독 러너를 검증하고, `rules`는 등록 흐름까지 결정론적으로 맞춰 두었다.
4. **교훈**: "AI 주도 테스트 자동화"는 **어디에 AI를 쓰고 어디를 결정론적 코드로 고정할지** 설계 문제다. 회귀 실행은 후자가 맞다.

---

## 7. 관련 코드·문서

| 파일 | 역할 |
|------|------|
| `playwright-test-e2e/docs/architecture.md` | MCP + Test 하이브리드 설계 |
| `playwright-test-e2e/docs/mcp-workflow.md` | Cursor MCP 탐색·작성 흐름 |
| `playwright-mcp-e2e/docs/architecture.md` | `rules` / `llm` 모드 비교 · 지원 범위 |
| `playwright-mcp-e2e/src/config.js` | `--allowed-origins` 세미콜론 목록 |
| `playwright-mcp-e2e/src/mcp/browser.js` | MCP `target` 클릭·입력 |
| `README.md` (루트) | 두 패키지 비교표 |
| `.cursor/mcp.json` | Cursor용 Playwright MCP 설정 |

---

## 8. 체크리스트 — MCP 도입 시 역할 분리

- [ ] MCP로 **UI 탐색·셀렉터 확인·CSV 초안** — 실행기로 착각하지 않기
- [ ] 회귀·CI는 **Playwright Test**(또는 동등한 결정론적 러너) 사용
- [ ] Expected Result는 코드 분기와 1:1 매핑 ([01-false-pass.md](./01-false-pass.md))
- [ ] 입력값은 부분 문자열이 아니라 시나리오 라벨과 완전 일치로 확인
- [ ] `llm` 모드는 **탐색·PoC**에만 — 회귀 게이트에 넣지 않기
- [ ] `--allowed-origins`는 화면·설정·API origin을 세미콜론으로 제한
- [ ] MCP 세션 결과(셀렉터·분기)는 **spec·CSV·rules.js에 커밋** — 세션 자체는 재현 불가

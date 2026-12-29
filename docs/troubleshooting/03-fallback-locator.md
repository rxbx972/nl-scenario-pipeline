# UI 셀렉터 불안정 — 다중 fallback locator

> **문서 시점**: 2025.07 ~ 2025.08 `users_lifecycle` 시나리오 구현 기간. 2026.12 현행 조직 관리 UI 반영  
> **현재 코드**: 등록 흐름은 사용자 목록 `+ 추가` 모달. lifecycle은 2026-12-29에 목록 카드의 ⋮ 메뉴 기준으로 다시 작성했고 **fallback은 제거함**

---

## 1. 문제 개요

### 증상

`users_lifecycle`(등록 → 상세 확인 → 비활성화 → 삭제) 시나리오에서 **사용자 목록 행 클릭**, **상태 변경 버튼**, **상태 select** 단계가 간헐적으로 실패한다.

| 항목 | 내용 |
|------|------|
| 실패 지점 | 사용자 목록에서 특정 사용자 클릭, 상세 화면 [변경] 버튼, 상태 필드 select |
| 증상 | `locator.waitFor` 타임아웃, 클릭 대상 미발견 |
| 환경 | `data-testid` 미제공 Stage UI, 테이블·링크·드롭다운 혼재 DOM |

### 재현 조건

- 사용자 관리 목록·상세 화면에 **안정적인 단일 셀렉터**가 없음
- 동일 텍스트가 여러 DOM 계층(셀, 링크, 행)에 존재
- 상태 변경 UI가 `select` / `combobox` / 커스텀 드롭다운 등 **형태가 화면마다 상이**

---

## 2. 원인 분석

### 2.1 단일 locator의 한계

초기에는 `text="사용자명"` 또는 `tr:has-text(...)` 단일 선택자로 요소를 찾았으나, 아래 이유로 실패가 반복되었다.

| 원인 | 설명 |
|------|------|
| DOM 구조 다양성 | 사용자명이 `td`, `a`, `span` 등 태그에 따라 클릭 가능 영역이 다름 |
| 클릭 불가 요소 | 텍스트 노드는 보이나 클릭 이벤트는 상위 `tr`/`a`에만 연결 |
| 복수 [변경] 버튼 | 상세 화면에 필드별 [변경] 버튼이 여러 개 — 상태 변경용을 특정하기 어려움 |
| UI 컴포넌트 차이 | 상태 필드가 native `<select>`가 아닌 combobox일 수 있음 |

### 2.2 실패 메커니즘

```
Step: 사용자 목록에서 'auto테스트' 클릭
  → locator(`text="auto테스트"`) 1종 시도
  → 요소 없음 / 클릭 불가 / URL 미변경
  → 다음 Step 진행 불가 (연쇄 실패)
```

라이프사이클 시나리오는 **선행 Step 실패 시 후속 전체가 무의미**해지므로, 개별 locator의 복원력이 중요했다.

---

## 3. 해결 방안 (2025 lifecycle)

### 3.1 선택한 해결책: 우선순위 fallback locator 체인

단일 셀렉터 실패 시 **다음 전략을 순차 시도**하고, 각 시도마다 성공·실패를 로그로 남긴다.

**사용자 목록 행 클릭 (4단계 fallback)**

```javascript
let clickSuccess = false;

// 방법 1: 직접 텍스트
try {
  await page.locator(`text="${targetUserName}"`).first().click();
  clickSuccess = true;
} catch (e) { /* 방법 2로 */ }

// 방법 2: 테이블 셀
if (!clickSuccess) {
  await page.locator(`td:has-text("${targetUserName}")`).first().click();
  clickSuccess = true;
}

// 방법 3: 링크
// 방법 4: 행 전체 (tr:has-text)
```

**상태 [변경] 버튼 (4단계 fallback)**

| 순서 | 전략 |
|------|------|
| 1 | `활성`/`Active` 텍스트 인접 [변경] 버튼 |
| 2 | `select`·status 클래스 근처 [변경] 버튼 |
| 3 | 모든 [변경] 버튼 순회 — 부모 텍스트에 `상태` 포함 여부 |
| 4 | 마지막 [변경] 버튼 (상태 변경이 하단에 위치하는 UI 관례) |

**상태 select (3단계 fallback)**

| 순서 | 전략 |
|------|------|
| 1 | `select` 첫 번째 요소 + `selectOption` |
| 2 | `select[name*="status"]` 등 구체 속성 |
| 3 | `[role="combobox"]` 클릭 후 option 선택 |

### 3.2 검토했으나 채택하지 않은 대안

| 대안 | 미채택 이유 |
|------|------------|
| `data-testid` 개발팀 요청 | Stage 앱 수정 권한·일정 없음, PoC 범위 초과 |
| Page Object 전면 도입 | `executeScenario()` CSV 패턴 구조와 맞지 않음 |
| 고정 `waitForTimeout`만 증가 | 근본 원인(요소 미발견) 미해결, 실행 시간만 증가 |

### 3.3 디버깅 보조

모든 fallback 실패 시 **스크린샷 저장**으로 수동 분석 경로를 확보했다.

```javascript
if (!clickSuccess) {
  await page.screenshot({ path: 'debug-user-not-found.png' });
}
```

Playwright 기본 아티팩트(영상, `failed.png`)와 함께, Step별 커스텀 스크린샷으로 **어느 fallback에서 멈췄는지** 로그와 대조 가능.

---

## 4. 현행 UI에서 셀렉터가 흔들린 지점 (2026.12)

등록까지 다시 맞출 때, 단일 텍스트 매칭이 다시 실패했다. 대상은 lifecycle 테이블이 아니라 **조직 관리 화면과 사용자 추가 모달**이다.

| 지점 | 잘못된 단일 매칭 | 현재 기준 |
|------|------------------|-----------|
| 설정 메뉴 | 톱니바퀴·메뉴 텍스트만 검색 | `navigation "글로벌 네비게이션"` 안의 마지막 버튼, `menuitem` `조직 관리` |
| `추가` 버튼 | 화면의 첫 `추가` | **사용자 목록** 문단 다음의 `추가`. 조직 구조 쪽 `추가`는 사용하지 않음 |
| 사용자 추가 | 예전 `사용자 등록` 페이지·`등록하기` | 모달 제목 `사용자 추가`, 필드 `name` / `userId` / `password` / `passwordConfirm` |
| 저장 완료 | URL만 `/users` | 모달이 닫히고, 검색 유형을 `아이디`로 바꾼 뒤 새 아이디가 목록에 보이는지 확인 |
| MCP 메뉴 클릭 | 현재 줄 + 다음 줄에서 이름 검색 | **같은 줄**의 이름만 매칭. `사이트 관리` 다음 줄이 `조직 관리`라서 다음 줄까지 보면 다른 메뉴를 누름 |

사용자 목록은 테이블이 아니라 카드다. 상세 페이지도 없고, 카드의 ⋮ 메뉴에서 `수정`·`비활성화`·`삭제`를 실행한다. 2026-12-29에 `users_03_02` 이후를 이 구조로 다시 작성하면서 fallback 체인을 제거했다. 예전 코드는 이름 `auto테스트`로 사용자를 찾았는데, 로그인 계정과 이전 테스트 계정도 이름이 같아 엉뚱한 사용자를 바꿀 수 있었다. 지금은 등록한 아이디로만 찾고, 못 찾으면 바로 실패한다.

MCP 러너는 Playwright locator 대신 스냅샷 `ref`를 쓴다. `browser_click` / `browser_type`은 `target`을 요구하고, ref 형식은 `e15` 또는 `f1e515`일 수 있다.

---

## 5. 해결 전후

### 해결 전 (2025 lifecycle)

- 단일 locator → 사용자 클릭·상태 변경 단계 **간헐적 실패**
- 실패 원인 파악에 MCP 수동 탐색 반복 소요

### 해결 후 (2025 lifecycle)

- 4단계(클릭)·4단계(변경 버튼)·3단계(select) fallback으로 **DOM 변형에 대한 복원력 확보**
- 콘솔 로그 `방법 N 성공/실패`로 실패 지점 즉시 특정
- `users_lifecycle` 시나리오 **구현·실행 가능** (당시 범위 내)

### 해결 후 (2026 등록 흐름)

- 사용자 등록은 사용자 목록 `+ 추가` → 모달 → 중복확인 → 소속 조직·역할 → `저장`
- Playwright Test 10/10 (`users_lifecycle` 제외), MCP `rules` `users_01_01` ~ `users_03_01` 통과

---

## 6. 검증 결과

| 지표 | 결과 |
|------|------|
| 사용자 클릭 (2025) | fallback 체인으로 목록→상세 전환 성공 |
| 상태 변경 UI (2025) | select/combobox 혼재 환경에서 3단계 fallback 동작 |
| 디버깅 | 실패 시 `debug-*.png` + Playwright 영상으로 원인 추적 |
| 2025-08-04 회귀 | `users_lifecycle` **미포함**(별도 검증) |
| 2026-12-23 | 등록 흐름은 현행 모달 기준으로 통과. lifecycle은 현행 목록/상세 UI 미반영 |
| 2026-12-29 | lifecycle을 현행 UI로 다시 작성. 스테이징에서 테스트 계정 1개로 등록부터 삭제까지 통과 |

---

## 7. 결론

1. **원인**: `data-testid` 없는 Stage UI에서 단일 locator로는 DOM 변형을 커버할 수 없음.
2. **2025 해결**: 우선순위 fallback 체인 + 시도별 로그 + 실패 스크린샷.
3. **2026 교훈**: 같은 화면에 `추가`가 두 개이거나, 메뉴 이름이 인접 줄에 있으면 **범위와 같은 줄 매칭**이 먼저다. fallback을 늘리기 전에 클릭 대상의 부모 영역을 고정한다.
4. **장기**: `getByRole`·`data-testid` 협의가 근본 해결책. 계정을 바꾸는 단계에는 fallback을 쓰지 않는다.

---

## 8. 관련 코드 위치

| 파일 | 역할 |
|------|------|
| `playwright-test-e2e/tests/agent-studio-users-test.spec.js` | 사용자 목록 `+ 추가`, 모달 입력. lifecycle은 등록한 아이디로 카드를 찾아 ⋮ 메뉴 실행 |
| `playwright-mcp-e2e/src/mcp/browser.js` | 톱니바퀴, `조직 관리`, 사용자 목록 `추가`, 모달 입력 |
| `playwright-mcp-e2e/src/mcp/snapshot.js` | 같은 줄 `ref` 매칭, `사용자 목록` 이후 `ref` 검색 |
| `test-data/users-test-scenarios.csv` | 등록·유효성 Step. `users_03_02` 이후는 ⋮ 메뉴·확인창 문구 |

---

## 9. 체크리스트 — fallback locator 도입 시

- [ ] 실패하는 Step의 DOM을 MCP `browser_snapshot`으로 먼저 확인
- [ ] 같은 이름의 버튼이 여러 개면 **부모 영역**(예: `사용자 목록`)을 먼저 고정
- [ ] 클릭 가능한 요소 계층(텍스트 / 셀 / 링크 / 행)을 각각 locator 후보로 등록
- [ ] try/catch 또는 `clickSuccess` 플래그로 **순차 시도** (병렬 시도 지양)
- [ ] 각 시도에 `console.log('방법 N 성공/실패')` 추가
- [ ] 전체 실패 시 스크린샷·영상 경로 문서화
- [ ] MCP는 이름 매칭을 같은 줄에서 하고, `target`으로 클릭·입력
- [ ] 장기: 개발팀에 `data-testid` 또는 role 기반 마크업 협의

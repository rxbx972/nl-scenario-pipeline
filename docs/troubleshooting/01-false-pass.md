# 유효성 검사 False Pass — Expected Result 불일치 · 부분 문자열 분기

> **문서 시점**: 2025.06 ~ 2025.08 파이프라인 구축·정비, 2026.12 아이디 유효성 검사 재발 수정  
> **현재 코드**: `playwright-test-e2e` (`executeScenario()`) + `playwright-mcp-e2e` (`rules.js`)  
> **현재 UI**: 조직 관리 → 사용자 목록 `+ 추가` → `사용자 추가` 모달

---

## 1. 문제 개요

### 증상

유효성 검사를 검증하는 테스트인데도, **코드가 의도한 값·메시지를 확인하지 않은 채** 리포트에는 **PASS**로 표시된다. 이를 **False Pass(거짓 통과)** 라고 부른다.

이 저장소에서 False Pass는 네 형태로 나타났다.

| 시기 | 형태 | 결과 |
|------|------|------|
| 2025.06~08 | Expected Result 문구가 코드 분기와 맞지 않아 **검증 블록에 진입하지 않음** | assertion 0회로 통과 |
| 2026.12 | `users_02_06`(대문자)·`users_02_07`(특수문자)이 `qa0A`·`qa0@` 대신 `qa0`를 입력 | 의도한 아이디를 검사하지 않은 채 통과 |
| 2026.12 | CSV 문장이 쉼표에서 잘림 | 오류 메시지 검증이 실행되지 않은 채 통과 |
| 2026.12 | MCP가 도구 응답의 `isError`를 확인하지 않음 | 오류 메시지를 찾지 못해도 통과 |

> 2025 예시:  
> "필수 입력값을 비운 채 저장 버튼을 클릭하면 에러 메시지가 노출된다"  
> → 사람이 읽기에는 유효성 검사 의도가 분명하지만, 자동화 코드는 이 문장을 인식하지 못함.

### 위험성

| 구분 | 설명 |
|------|------|
| **False Pass** | 리포트·CI에는 PASS로 기록되나, 의도한 assertion이 실행되지 않거나 다른 값을 검사함 |
| **탐지 난이도** | Step(UI 조작)은 정상 실행되어 실패 로그·영상만으로는 놓치기 쉬움 |
| **영향 범위** | `users_02_*` 유효성 검사 시나리오 전반. 2026.12에는 `users_02_06`·`users_02_07` |

---

## 2. 실행 구조 (배경)

```
users-test-scenarios.csv
    Step              → UI 조작 분기 (step.includes(...))
    Expected Result   → 검증 분기 (expectedResult.includes(...))
           │
           ▼
    replacePlaceholders()  — {validation_messages.*}, {invalid_test_data.*} 치환
           │
           ▼
    executeScenario() / rules.js  — includes() 패턴 매칭
```

- **Step**: "사용자 목록 화면에서 `+ 추가` 버튼 클릭", "아이디 필드에 … 입력" 등 **행동** 기술
- **Expected Result**: "아이디 필드에 `qa0A`가 입력된다", "유효성 검사 오류 메시지가 노출된다: …" 등 **기대 결과** 기술
- 검증은 **Expected Result 문자열**을 기준으로 분기한다. Step 문구만으로는 유효성 검사 분기가 트리거되지 않는다.
- 현재 코드는 Expected Result에 맞는 검증 분기가 없으면 **실패**한다. 2025년의 "분기 미진입 → 조용히 통과"는 이 가드로 막혀 있다.

---

## 3. 원인 분석 — Expected Result 키워드 불일치 (2025)

### 3.1 코드 동작 (당시)

당시 `executeScenario()`는 Expected Result에 특정 키워드가 **포함(`includes`)** 되어야 해당 검증 블록이 실행됐다. 어느 분기에도 해당하지 않으면 유효성 검사 검증 없이 통과했다.

```javascript
// 2025년 expectedResult 기준 분기 (요약)
if (expectedResult.includes('유효성 검사 오류')) {
    if (expectedResult.includes('유효성 검사 오류 메시지가 4개 노출된다')) {
        // users_02_01: 4개 메시지 검증
    } else {
        // fallback: 느슨한 검증
    }
}
// ↑ 어느 분기에도 해당하지 않으면 유효성 검사 검증 없이 통과
```

**핵심**: 자연어 시나리오가 "사람에게 읽히는 문장"이어도, 코드가 정의한 **키워드 문자열**과 일치하지 않으면 검증 블록 자체에 진입하지 않는다.

### 3.2 인식 실패 케이스

| 기존 Expected Result (또는 Step) | 실패 이유 |
|----------------------------------|-----------|
| "에러 메시지가 노출된다" | `유효성 검사 오류` 키워드 없음 → **분기 미진입 (False Pass)** |
| "유효성 검사 오류 표시 아이콘이 4개 노출된다" | `유효성 검사 오류` 없음, 아이콘·시각적 표현만 기술 |
| "입력 필드 하단에 유효성 검사 문구가 표시된다" | 유사 표현이나 코드 정의 키워드와 불일치 |
| "입력창 하단에 빨간색으로 '이름은…' 문구 노출된다" | 시각적 설명 위주, 트리거 키워드 없음 |

> 구 버전 문서의 "인식 기준: `유효성 검사 결과`"는 **부정확**하다.  
> 실제 트리거는 Expected Result의 **`유효성 검사 오류`** (및 하위 패턴)이다.

### 3.3 False Pass가 발생하는 메커니즘 (2025)

```
Step: [저장] 클릭                 → step 분기 실행 ✅ (UI 조작 성공)
Expected Result: "에러 메시지 노출"
                                 → expectedResult 분기 없음 ❌ (검증 스킵)
Playwright 리포트: PASS           → assertion 없이 통과 처리됨 (False Pass)
```

Step은 정상 수행되므로 `npx playwright test` 결과는 **passed**로 나오지만, **유효성 검사 expect()는 한 번도 호출되지 않은** 상태다.

---

## 4. 해결 방안 — Expected Result 표준 명세 (2025)

### 4.1 Expected Result 표준 명세 정의

유효성 검사 시나리오의 Expected Result는 아래 규격을 따른다.

| 패턴 | 용도 | 예시 |
|------|------|------|
| `유효성 검사 오류` + `…4개 노출된다` + `{validation_messages.*}` × 4 | 빈 필드 (`users_02_01`) | `유효성 검사 오류 메시지가 4개 노출된다: '{validation_messages.name_required}', …` |
| `유효성 검사 오류` + `…노출된다` + `{validation_messages.키}` | 필드별 단일 메시지 | `유효성 검사 오류 메시지가 노출된다: '{validation_messages.name_min_length}'` |

**플레이스홀더 규칙**

- UI 실제 문구는 `test-data.json` → `validation_messages`에 저장
- CSV Expected Result에서는 `{validation_messages.키}`로 참조
- `replacePlaceholders()`가 실행 시점에 실제 문자열로 치환

```json
// test-data.json (현재 발췌)
"validation_messages": {
  "name_required": "이름을 입력해주세요",
  "name_min_length": "이름은 최소 2자 이상이어야 합니다",
  "name_charset": "이름은 한글과 영문만 입력 가능합니다",
  "id_format": "아이디는 4자 ~20자로 영문 소문자와 숫자만을 사용할 수 있습니다."
}
```

### 4.2 Before / After

| Before | After |
|--------|-------|
| "입력창 하단에 빨간색 오류 문구 노출됨" | `유효성 검사 오류 메시지가 노출된다: '{validation_messages.name_min_length}'` |
| "유효성 검사 오류 표시 아이콘이 4개 노출된다" | `유효성 검사 오류 메시지가 4개 노출된다: '{validation_messages.name_required}', '{validation_messages.id_required}', '{validation_messages.password_min_length}', '{validation_messages.password_confirm_required}'` |
| "필수 입력값을 비우면 에러 메시지가 노출된다" | `유효성 검사 오류 메시지가 4개 노출된다: …` (users_02_01 표준 문장) |

### 4.3 정비 후 CSV 예시 (현재)

현재 유효성 검사는 **사용자 추가 모달**에서 수행한다. 빈 필드는 blur만으로는 메시지가 나오지 않아, 값을 넣었다가 지운 뒤 확인한다.

**users_02_01 — 빈 필드**

```
Step:            사용자 추가 화면에서 모든 필수 입력 필드를 비워둔 상태로 확인
Expected Result: 저장 버튼이 비활성화되어 있다

Step:            유효성 검사 결과 확인
Expected Result: 유효성 검사 오류 메시지가 4개 노출된다:
                 '{validation_messages.name_required}', '{validation_messages.id_required}', …
```

**users_02_02 — 이름 최소 길이**

```
Step:            이름 유효성 검사 결과 확인
Expected Result: 유효성 검사 오류 메시지가 노출된다: '{validation_messages.name_min_length}'
```

**users_02_06 — 아이디 대문자**

```
Step:            '아이디' 필드에 {invalid_test_data.wrong_ids.wrong_id_2} (대문자 포함) 입력
Expected Result: 아이디 필드에 {invalid_test_data.wrong_ids.wrong_id_2}가 입력된다

Step:            아이디 유효성 검사 결과 확인
Expected Result: 유효성 검사 오류 메시지가 노출된다: '{validation_messages.id_format}'
```

### 4.4 정비 절차

1. 유효성 검사 관련 CSV 행 **전수 검토**
2. Expected Result를 표준 키워드 + `{validation_messages.*}` 형식으로 수정
3. `test-data.json`의 `validation_messages` 값이 **현행 UI 문구**와 일치하는지 확인
4. 입력 Step의 Expected Result가 **실제로 넣은 값**과 같은지 확인
5. `npx playwright test --grep "users_02"` 및 MCP `rules`로 회귀 실행

---

## 5. 원인 분석 — 아이디 부분 문자열 분기 (2026.12)

### 5.1 증상

`users_02_06`(대문자)과 `users_02_07`(특수문자)이 통과했지만, 확인해야 할 값은 `qa0A`·`qa0@`가 아니라 `qa0`였다.

| 시나리오 | 넣어야 할 값 | 실제로 넣은 값 |
|----------|--------------|----------------|
| `users_02_05` (3자 미만) | `qa0` (`wrong_id_1`) | `qa0` |
| `users_02_06` (대문자) | `qa0A` (`wrong_id_2`) | `qa0` |
| `users_02_07` (특수문자) | `qa0@` (`wrong_id_3`) | `qa0` |

세 시나리오의 마지막 기대 결과는 모두 `id_format` 메시지다. `qa0`도 형식 오류를 내므로, **메시지 검증만으로는** 대문자·특수문자 검사가 빠졌다는 사실이 드러나지 않았다.

### 5.2 원인

아이디 입력 분기가 **치환된 Step 안의 값 문자열**을 `includes`로 찾았다. `qa0A`와 `qa0@`에는 `qa0`가 들어 있어, `"3자 미만"` 조건이 먼저 참이 됐다.

```javascript
// 수정 전 (요약) — 값 문자열로 분기
if (step.includes(wrong_id_1)) {          // "qa0"
    fill(wrong_id_1);
} else if (step.includes(wrong_id_2)) {   // "qa0A" — 도달하지 않음
    fill(wrong_id_2);
} else if (step.includes(wrong_id_3)) {   // "qa0@" — 도달하지 않음
    fill(wrong_id_3);
}
```

```
Step 치환 후: '아이디' 필드에 qa0A (대문자 포함) 입력
  → step.includes("qa0") === true
  → 3자 미만 분기 실행, qa0 입력
  → 형식 오류 메시지 노출
  → PASS
```

입력칸은 `fill()`로 넣은 `qa0A`·`qa0@`를 그대로 유지한다. 처음에 `qa0`만 남은 것처럼 보인 것은 UI가 문자를 지운 결과가 아니라, **분기가 `qa0`를 입력한 결과**였다.

### 5.3 가려진 이유

입력값 Expected Result를 엄격히 보면 `qa0A`를 기대하고 `qa0`가 들어 있어 실패해야 한다. 당시 CSV의 `users_02_06`·`users_02_07` 기대 결과도 `wrong_id_1`(`qa0`)로 적혀 있어, **잘못된 입력과 잘못된 기대가 서로 맞아** 오류가 드러나지 않았다.

MCP `rules`도 같은 값 문자열 분기를 썼고, 입력값 확인이 스냅샷 **부분 포함**이면 `qa0` 검색이 `qa0A`에도 맞을 수 있다.

### 5.4 해결

아이디 입력은 **괄호 라벨만** 보고, 더 구체적인 라벨을 먼저 검사한다. 값 문자열(`qa0`, `qa0A`, `qa0@`)로는 분기하지 않는다.

```javascript
if (step.includes('(대문자 포함)')) {
    fill(wrong_id_2);          // qa0A
} else if (step.includes('(특수문자 포함)')) {
    fill(wrong_id_3);          // qa0@
} else if (step.includes('(3자 미만)')) {
    fill(wrong_id_1);          // qa0
}
```

CSV Expected Result도 다시 실제 입력값을 가리킨다.

| 시나리오 | Expected Result |
|----------|-----------------|
| `users_02_05` | `아이디 필드에 {invalid_test_data.wrong_ids.wrong_id_1}가 입력된다` (`qa0`) |
| `users_02_06` | `아이디 필드에 {invalid_test_data.wrong_ids.wrong_id_2}가 입력된다` (`qa0A`) |
| `users_02_07` | `아이디 필드에 {invalid_test_data.wrong_ids.wrong_id_3}가 입력된다` (`qa0@`) |

입력값 검증은 필드 값을 **정확히** 비교한다. Playwright는 `toHaveValue`, MCP는 스냅샷 textbox 값의 완전 일치를 사용한다.

### 5.5 같은 시기에 고친 다른 원인 — CSV 쉼표 · MCP `isError`

| 원인 | 통과한 이유 | 해결 |
|------|-------------|------|
| CSV를 `split(',')`로 읽음 | 따옴표 안의 쉼표에서 문장이 잘려 오류 메시지 검증이 실행되지 않음 | 따옴표를 처리하는 CSV 읽기, 맞는 검증이 없으면 실패 (`6c34799`) |
| MCP가 `browser_verify_text_visible` 응답의 `isError`를 확인하지 않음 | 도구가 예외 대신 `isError`로 실패를 알려, 메시지가 없어도 통과 | `browser.js`에서 `isError`를 확인 (`2066ffb`) |
| MCP가 빈 기대 결과나 맞는 검증이 없는 문장을 넘김 | 확인한 것이 없는데 통과 | `rules.js`에서 실패 처리 (`2066ffb`) |
| 플레이스홀더 오타, 메시지 개수 불일치, 빠진 단계 | 일부 메시지나 단계를 확인하지 않고 통과 | Playwright와 MCP 모두 실패 처리 (`0356096`) |

2026-12-23의 MCP 통과 기록은 `isError` 수정 전이므로, 오류 메시지까지 확인했다는 근거로 쓰지 않는다.

---

## 6. 현재 검증 강도

### 6.1 분기별 검증 수준

| 분기 조건 | 검증 수준 | 대상 |
|-----------|-----------|------|
| Expected Result에 `유효성 검사 오류` + 치환된 메시지 | **엄격** — `test-data.json` 메시지 문구가 화면에 보이는지 확인. 메시지를 못 찾으면 실패 | `users_02_01`~`07` |
| `이름/아이디/비밀번호 필드에 … 입력된다` | **엄격** — 필드 값 완전 일치 | 입력 Step |
| 맞는 검증 분기가 없음 | **실패** — 조용히 통과하지 않음 | 모든 시나리오 |

`이름 유효성 검사 결과 확인`·`아이디 유효성 검사 결과 확인`은 **Step**에 있고, 실제 메시지 검증은 Expected Result의 `유효성 검사 오류`로 수행한다.

### 6.2 Step vs Expected Result

```
Step:            아이디 유효성 검사 결과 확인     ← 확인 행동 (검증만, UI 조작 없음)
Expected Result: 유효성 검사 오류 메시지가 …     ← 코드가 읽는 검증 트리거
```

입력 Step의 Expected Result는 메시지와 별도로 **필드에 남은 값**을 확인한다. 이 값이 시나리오가 넣으려던 값과 다르면, 뒤의 형식 오류 메시지가 나와도 해당 케이스를 검증한 것이 아니다.

---

## 7. 해결 전후

### 7.1 2025 Expected Result 정비

- 유효성 시나리오 Expected Result **표준화**
- UI 메시지는 `test-data.json` 단일 소스 → CSV는 플레이스홀더 참조
- 이후 코드는 미매칭 Expected Result를 실패로 처리

### 7.2 2026.12 아이디 분기 수정

- `users_02_06`·`users_02_07`이 `qa0A`·`qa0@`를 입력하고, 그 값이 필드에 남는지 확인
- Playwright `users_02_05`~`07` 통과, MCP `rules` `users_02_06`·`users_02_07` 통과 (2026-12-23)
- 5.5의 수정을 모두 반영한 뒤 `users_01_01`~`users_02_07`이 Playwright와 MCP에서 각각 9/9 통과 (2026-12-29)

---

## 8. 결론

1. **2025 원인**: Expected Result `includes()` 분기. 모호한 자연어는 **분기 미진입 → False Pass**.
2. **2025 해결**: Expected Result를 **`유효성 검사 오류` + `{validation_messages.*}`** 표준 명세로 규격화.
3. **2026 원인**: 아이디 입력을 값 문자열 `includes`로 고르면, `qa0A`·`qa0@`가 `qa0` 분기에 먼저 걸린다. 기대 결과까지 `qa0`로 맞추면 False Pass가 가려진다.
4. **2026 해결**: `(대문자 포함)` / `(특수문자 포함)` / `(3자 미만)` 라벨로만 분기하고, 필드 값은 완전 일치로 확인한다.
5. **교훈**: 자연어 시나리오 자동화에서 Expected Result는 설명 문장이 아니라 **실행 코드와 1:1 매핑되는 명세**다. 짧은 값이 긴 값의 부분 문자열이면 `includes` 분기는 쓰지 않는다.

---

## 9. 관련 코드·문서 (현재 레포)

| 파일 | 역할 |
|------|------|
| `test-data/users-test-scenarios.csv` | Step · Expected Result 시나리오 |
| `playwright-test-e2e/test-data/test-data.json` | `validation_messages`, `invalid_test_data` |
| `playwright-mcp-e2e/test-data/test-data.json` | 동일 검증 데이터 |
| `playwright-test-e2e/tests/agent-studio-users-test.spec.js` | `executeScenario()` 입력·유효성 검사 분기 |
| `playwright-mcp-e2e/src/runners/rules.js` | MCP `rules` 입력·유효성 검사 분기 |
| `playwright-test-e2e/docs/CONTRIBUTING.md` | 유효성 메시지 추가 절차 |
| `playwright-test-e2e/docs/mcp-workflow.md` | MCP 탐색 → CSV 반영 워크플로우 |
| `test-data/scenario-writing-guide.md` | Step 템플릿 · Expected Result 키워드 (False Pass 예방용) |

---

## 10. 새 시나리오 작성 체크리스트

> 전체 Step·Expected Result 템플릿: [scenario-writing-guide.md](../../test-data/scenario-writing-guide.md) §3~§4

유효성 검사 Expected Result 작성 시 아래를 확인한다.

- [ ] Expected Result에 **`유효성 검사 오류`** 키워드 포함
- [ ] 메시지는 **`{validation_messages.키}`** 플레이스홀더로 참조 (하드코딩 지양)
- [ ] `test-data.json`에 해당 키·UI 실제 문구 등록
- [ ] 4개 동시 노출 케이스는 **`4개 노출된다`** 하위 패턴 사용
- [ ] 입력 Step의 Expected Result가 **실제로 넣어야 할 값**과 같은가 (`qa0A`를 `qa0`로 바꾸지 않기)
- [ ] 아이디 실패 입력은 `(3자 미만)` / `(대문자 포함)` / `(특수문자 포함)` 라벨로 구분하는가
- [ ] 짧은 값이 긴 값의 부분 문자열이면 Step 분기를 값 `includes`로 하지 않았는가
- [ ] `--grep "시나리오ID"` 로 단독 실행 후 HTML 리포트·영상 확인

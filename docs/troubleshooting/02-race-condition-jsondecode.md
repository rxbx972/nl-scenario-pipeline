# 유니크 ID 생성 Race Condition — JSONDecodeError

> **문서 시점**: 2025.07 인시던트 발생·해결, 이후 `.env` 리팩터, 2026.12 `globalSetup` 전환  
> **현재 코드**: `playwright-test-e2e`는 `globalSetup`에서 ID를 1회 생성. `playwright-mcp-e2e`는 실행 시작 시 1회 생성

---

## 1. 문제 개요

### 증상

Playwright **5워커 병렬 실행** 시 `test.beforeAll` 단계에서 유니크 ID 생성이 간헐적으로 실패한다.

| 항목 | 내용 |
|------|------|
| 오류 | `json.decoder.JSONDecodeError: Expecting value: line 1 column 1 (char 0)` |
| 발생 위치 | `generate_unique_id.py` → `update_test_data()` → `json.load(f)` |
| 부수 증상 | ID 생성 실패 시 기존 ID fallback, 간헐적 테스트 데이터 충돌 |

### 재현 조건

- `playwright.config.js`: `fullyParallel: true`, 로컬 workers 5 (또는 `--workers=5`)
- `test.beforeAll`에서 **모든 워커**가 `generateUniqueId()` 호출
- 공유 파일에 **read-modify-write** (잠금 없음)

---

## 2. 원인 분석

### 2.1 Playwright 병렬 실행 구조

Playwright Test는 spec 파일을 여러 **워커 프로세스**에 분배한다. `test.beforeAll`은 **워커마다 1회** 실행된다.

```
Worker 0 ──► beforeAll ──► generateUniqueId()
Worker 1 ──► beforeAll ──► generateUniqueId()   ← 동시 실행
Worker 2 ──► beforeAll ──► generateUniqueId()
Worker 3 ──► beforeAll ──► generateUniqueId()
Worker 4 ──► beforeAll ──► generateUniqueId()
```

### 2.2 Race Condition (인시던트 당시)

당시 `generate_unique_id.py`는 `test-data.json`을 읽고, `test_users.B.id`를 갱신한 뒤 다시 쓴다.

```
워커 1: test-data.json 읽기 시작
워커 2: test-data.json 읽기 시작
워커 3: test-data.json 쓰기 시작 → 파일 내용 비어 있거나 깨짐 (partial write)
워커 4: test-data.json 읽기 시도 → json.load 실패 → JSONDecodeError
워커 5: test-data.json 읽기 시도 → JSONDecodeError
```

**핵심**: JSON 파일에 대한 **동시 read-modify-write**. 파일 잠금 메커니즘이 없어, 한 프로세스가 쓰는 도중 다른 프로세스가 읽으면 빈 파일·불완전 JSON을 읽게 된다.

### 2.3 문제가 된 코드 (수정 전)

**spec.js**

```javascript
test.beforeAll(async () => {
    generateUniqueId(); // 모든 워커에서 동시 실행
    testData = loadTestData();
    scenarios = loadScenarios();
});
```

**generate_unique_id.py (인시던트 당시)**

```python
def update_test_data():
    with open(test_data_path, 'r', encoding='utf-8') as f:
        test_data = json.load(f)          # ← JSONDecodeError 발생 지점

    unique_id = generate_unique_id()
    test_data['test_users']['B']['id'] = unique_id

    with open(test_data_path, 'w', encoding='utf-8') as f:
        json.dump(test_data, f, ensure_ascii=False, indent=2)
```

---

## 3. 해결 방안 (2025.07)

### 3.1 당시 선택한 해결책: 단일 워커 쓰기 + 다중 워커 읽기

Playwright가 주입하는 `process.env.WORKER_INDEX`로 **워커 0만** ID 생성(파일 쓰기)을 수행했다.

```javascript
test.beforeAll(async () => {
    if (process.env.WORKER_INDEX === '0' || !process.env.WORKER_INDEX) {
        generateUniqueId();
    }
    testData = loadTestData();
    scenarios = loadScenarios();
});
```

| 조건 | 동작 |
|------|------|
| `WORKER_INDEX === '0'` | 유니크 ID 생성 (쓰기 1회) |
| `WORKER_INDEX === '1'~'4'` | ID 생성 건너뜀, `loadTestData()`만 (읽기) |
| `WORKER_INDEX` 미설정 | 단일 프로세스 실행 → ID 생성 수행 |

> 현재 Playwright Test가 워커에 넣는 값은 `TEST_WORKER_INDEX` / `TEST_PARALLEL_INDEX`이다. `WORKER_INDEX` 가드는 **인시던트 당시 해결책**으로만 기록한다.

### 3.2 검토한 대안

| 대안 | 장점 | 당시 판단 |
|------|------|-----------|
| **WORKER_INDEX 가드** (당시 채택) | 변경 최소, 성능 유지 | 이후 `globalSetup`으로 대체 |
| 파일 잠금 | 이론적으로 완전 | OS·플랫폼별 동작 차이, 디버깅 난이도 |
| `globalSetup` 1회 실행 | 쓰기 지점 단일화 | 당시에는 spec·설정 구조 변경 범위가 큼. **현재 채택** |
| 워커별 독립 데이터 파일 | 충돌 없음 | 테스트 간 공유 ID 필요, 후처리 복잡 |

---

## 4. 해결 전후

### 4.1 오류 로그 (해결 전)

```
유니크 ID 생성 실패: Command failed: python3 ".../generate_unique_id.py"
Traceback (most recent call last):
  File ".../generate_unique_id.py", line 56, in main
    unique_id = update_test_data()
  File ".../generate_unique_id.py", line 35, in update_test_data
    test_data = json.load(f)
json.decoder.JSONDecodeError: Expecting value: line 1 column 1 (char 0)
```

> 스택 트레이스의 `update_test_data()`·`json.load`는 **인시던트 당시 코드** 기준. 프로젝트 초기명 `QA-MCP-Automation` 시절 경로.

### 4.2 성공 로그 (해결 직후, 2025.07)

```
첫 번째 워커에서 유니크 ID를 생성합니다...
유니크한 ID가 생성되었습니다: testuser250729103926
ID 길이: 20자
test-data.json 파일이 업데이트되었습니다.
```

- 워커 1~4: `워커 N에서 유니크 ID 생성을 건너뜁니다.` 출력 후 정상 진행
- `JSONDecodeError` **재발 없음**

---

## 5. 이후 리팩터링 (현재 코드)

인시던트 해결 이후 데이터 구조와 생성 시점이 바뀌었다.

| 구분 | 인시던트 당시 | 현재 (`playwright-test-e2e`) |
|------|--------------|------------------------------|
| ID 갱신 대상 | `test-data.json` → `test_users.B.id` | `.env` → `TEST_USER_B_ID` |
| Python 함수 | `update_test_data()` | `update_test_user_b_id()` |
| JSON 파싱 | `generate_unique_id.py` 내부 | 없음 (`.env` 텍스트 갱신) |
| 생성 시점 | 워커 0의 `beforeAll` | **`globalSetup` 1회** |
| ID 형식 | 실행마다 유니크 | `testuser` + `YYYYMMDD` + `HHMMSS`, 최대 20자 |

```javascript
// playwright.config.js
globalSetup: require.resolve('./global-setup.js'),
```

```javascript
// global-setup.js (요약)
execSync(`python3 "${scriptPath}"`);
process.env.TEST_USER_B_ID = readEnvValue(envText, 'TEST_USER_B_ID');
```

```python
# 현재 generate_unique_id.py (요약)
def update_test_user_b_id():
    unique_id = generate_unique_id()
    update_env_var('TEST_USER_B_ID', unique_id)
    return unique_id
```

`beforeAll`은 `loadTestData()`와 `loadScenarios()`만 수행한다. `dotenv`는 이미 있는 환경 변수를 덮어쓰지 않으므로, `loadTestData()`는 `.env` 파일에서 `TEST_USER_B_ID`를 다시 읽는다.

`playwright-mcp-e2e`는 워커 병렬이 없고, `src/index.js` / `config.js`의 `generateUniqueId()`가 시나리오 실행 전에 `.env`를 한 번 갱신한다.

**왜 쓰기 지점을 하나로 모으는가**: 쓰기 대상이 JSON에서 `.env`로 바뀌었어도, `.env`에 대한 동시 쓰기는 Race Condition을 유발할 수 있다. `globalSetup`은 워커가 뜨기 전에 한 번만 쓰므로, 워커 인덱스 가드보다 단순하다.

---

## 6. 검증 결과

### 인시던트 해결 직후 (5워커 병렬)

| 지표 | 결과 |
|------|------|
| Race Condition | 재발 0건 |
| JSONDecodeError | 재발 0건 |
| 병렬 성능 | ID 생성 1회만 추가, 체감 지연 없음 |

### 프로젝트 회귀

| 지표 | 결과 |
|------|------|
| 2025-08-04 | **9/9** 통과, 21.9초. 당시 `users_02_03`, `users_lifecycle` 미실행 |
| 2026-12-23 | **10/10** 통과, 10.3초 (`users_lifecycle` 제외). `users_01_01` ~ `users_03_01` |

---

## 7. 결론

1. **원인**: `beforeAll` × N워커 × 공유 파일 read-modify-write = 전형적인 Race Condition
2. **당시 해결**: 워커 0만 쓰기, 나머지는 read-only
3. **현재**: ID 갱신 대상은 `.env`의 `TEST_USER_B_ID`, 생성은 `globalSetup` 1회
4. **교훈**: 병렬 E2E에서 setup 훅의 **공유 mutable state**는 Flaky의 고빈도 원인. 쓰기 지점을 프로세스 시작 전 한곳으로 모으는 것이 file lock보다 단순하고 실용적

---

## 8. 관련 코드 위치 (현재 레포)

| 파일 | 역할 |
|------|------|
| `playwright-test-e2e/playwright.config.js` | `globalSetup`, `fullyParallel: true`, CI 시 `workers: 1` |
| `playwright-test-e2e/global-setup.js` | 실행 전 `TEST_USER_B_ID` 생성 |
| `playwright-test-e2e/scripts/generate_unique_id.py` | `.env`의 `TEST_USER_B_ID` 갱신 |
| `playwright-test-e2e/test-data/load-test-data.js` | `.env`에서 `TEST_USER_B_ID` 재로드 |
| `playwright-test-e2e/tests/agent-studio-users-test.spec.js` | `beforeAll`에서 데이터·시나리오 로드 |
| `playwright-mcp-e2e/src/config.js` | 실행 시작 시 ID 갱신 |

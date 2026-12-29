const { test, expect } = require('@playwright/test');
const { loadTestData } = require('../test-data/load-test-data');
const { loadScenarios, getScenarioSteps } = require('./helpers/load-scenarios');

const ACTION_EXEMPT_PATTERNS = [
    '로그인 성공 여부 확인',
    '사용자 목록 화면 로드 확인',
    '사용자 목록 화면 요소 확인',
    '사용자 관리 화면으로 이동',
    '유효성 검사 결과 확인',
    '이름 유효성 검사 결과 확인',
    '아이디 유효성 검사 결과 확인',
    '사용자 등록 성공 확인',
    '새로 생성된 사용자 확인',
    "'[저장]' 버튼 상태 확인",
];

const VERIFICATION_EXEMPT_PATTERNS = [
    '로그인 처리가 진행된다',
    '등록 처리가 진행된다',
];

function isActionExempt(step) {
    return ACTION_EXEMPT_PATTERNS.some((pattern) => step.includes(pattern));
}

function isVerificationExempt(expectedResult) {
    return VERIFICATION_EXEMPT_PATTERNS.some((pattern) => expectedResult.includes(pattern));
}

function getMentionedValidationMessages(expectedResult, testData) {
    return Object.values(testData.validation_messages).filter(
        (message) => message && expectedResult.includes(message)
    );
}

async function expectVisibleText(page, text) {
    await expect(page.getByText(text, { exact: false }).first()).toBeVisible();
}

async function verifyFilledField(page, expectedResult) {
    const match = expectedResult.match(/(이름|아이디|비밀번호 확인|비밀번호) 필드에 (.+?)[가이] (입력된다|남는다)/);
    if (!match) {
        return false;
    }

    const [, field, value] = match;
    let input;

    const modal = userAddModal(page);
    const inModal = await modal.isVisible().catch(() => false);

    if (field === '이름') {
        input = inModal ? modal.locator('input[name="name"]') : page.locator('input[placeholder*="이름"], input[name*="name"]').first();
    } else if (field === '아이디') {
        input = inModal ? modal.locator('input[name="userId"]') : page.locator('input[type="text"]').first();
    } else if (field === '비밀번호 확인') {
        input = inModal ? modal.locator('input[name="passwordConfirm"]') : page.locator('input[type="password"]').nth(1);
    } else {
        input = inModal ? modal.locator('input[name="password"]') : page.locator('input[type="password"]').first();
    }

    await expect(input).toHaveValue(value);
    return true;
}

// 플레이스홀더 치환 함수 — 오타가 있으면 검증이 빠지지 않도록 실패시킨다
function replacePlaceholders(text, testData) {
    if (!text) return text;

    return text.replace(/{([\w.]+)}/g, (placeholder, keyPath) => {
        const value = keyPath.split('.').reduce((data, key) => data?.[key], testData);
        if (typeof value !== 'string') {
            throw new Error(`알 수 없는 플레이스홀더입니다: ${placeholder}`);
        }
        return value;
    });
}

function getLoginUrl(testData) {
    const base = testData.domain.replace(/\/$/, '');
    return `${base}/login`;
}

async function fillLoginCredentials(page, testData) {
    const idInput = page.locator('input[type="text"]').first();
    const pwInput = page.locator('input[type="password"]').first();

    await idInput.click();
    await idInput.fill(testData.test_users.A.id);
    await idInput.press('Tab');
    await pwInput.click();
    await pwInput.fill(testData.test_users.A.password);
    await pwInput.press('Tab');
}

async function clickLoginButton(page) {
    const loginButton = page.locator('button.MuiButton-containedPrimary:has-text("로그인")').first();
    await expect(loginButton).toBeEnabled({ timeout: 10000 });
    await loginButton.click();
}

async function waitForLoginComplete(page, testData) {
    const base = testData.domain.replace(/\/$/, '');
    await page.waitForLoadState('networkidle');
    await page.waitForURL(
        (url) => url.href.includes('/dashboard') || (url.href.startsWith(base) && !url.href.includes('/login')),
        { timeout: 15000 }
    ).catch(() => {});
}

async function verifyLoginSuccess(page, testData) {
    const currentUrl = page.url();
    const base = testData.domain.replace(/\/$/, '');
    const hasDashboardUrl =
        currentUrl.includes('/dashboard') ||
        (currentUrl.startsWith(base) && !currentUrl.includes('/login'));
    const hasLogout = await page.getByRole('button', { name: '로그아웃' }).count() > 0;
    const hasSettings = await page.getByText('설정', { exact: true }).count() > 0;

    return hasDashboardUrl || hasLogout || hasSettings;
}

// 로그인 함수
async function performLogin(page, testData) {
    await page.goto(getLoginUrl(testData));
    await page.waitForLoadState('networkidle');

    await fillLoginCredentials(page, testData);
    await clickLoginButton(page);
    await waitForLoginComplete(page, testData);
}

function settingsGearButton(page) {
    return page.locator('[aria-label="글로벌 네비게이션"] button').last();
}

function organizationMenuItem(page) {
    return page.getByRole('menuitem', { name: '조직 관리' });
}

async function openSettingsMenu(page) {
    const gearButton = settingsGearButton(page);
    await gearButton.waitFor({ timeout: 10000 });
    await gearButton.click();
    await organizationMenuItem(page).waitFor({ timeout: 10000 });
}

// 조직 관리(사용자 목록) 화면으로 이동하는 함수
async function navigateToUserManagement(page) {
    await openSettingsMenu(page);
    await organizationMenuItem(page).click();
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveURL(/\/users$/);
}

function userListAddButton(page) {
    return page.getByText('사용자 목록', { exact: true }).locator('xpath=following::button[normalize-space()="추가"][1]');
}

function userAddModal(page) {
    return page.locator('.MuiModal-root').filter({ hasText: '사용자 추가' });
}

async function navigateToUserRegistration(page) {
    const modal = userAddModal(page);
    if (await modal.isVisible().catch(() => false)) {
        return;
    }

    const addButton = userListAddButton(page);
    await addButton.waitFor({ timeout: 10000 });
    await addButton.click();
    await modal.waitFor({ timeout: 10000 });
}

async function searchUserById(page, userId) {
    const searchType = page.locator('[role="combobox"]').filter({ hasText: /^(이름|아이디)$/ }).first();
    await searchType.click();
    await page.getByRole('option', { name: '아이디', exact: true }).click();
    const search = page.getByPlaceholder('사용자 검색');
    await search.fill(userId);
    await search.press('Enter');
    await expect(page.getByText(userId, { exact: true }).first()).toBeVisible({ timeout: 10000 });
}

// 확인·비활성화·삭제는 이번에 등록한 사용자 B에게만 한다.
// 로그인 계정과 다른 테스트 계정도 이름이 같을 수 있어 이름으로는 찾지 않는다.
function registeredUserId(testData) {
    const { A, B } = testData.test_users;
    if (!B.id || B.id === A.id) {
        throw new Error(`변경할 사용자 아이디가 올바르지 않습니다: '${B.id}'`);
    }
    return B.id;
}

function registeredUserCard(page, testData) {
    return page
        .getByText(registeredUserId(testData), { exact: true })
        .locator('xpath=ancestor::*[.//*[@role="group" and contains(@aria-label, "상태 및 작업")]][1]');
}

function userModal(page, title) {
    return page.locator('.MuiModal-root').filter({ has: page.getByText(title, { exact: true }) });
}

// 화면에 남은 이전 목록을 보지 않도록 새로고침한 뒤 아이디로 검색한다
async function searchRegisteredUser(page, testData) {
    const userId = registeredUserId(testData);

    await page.reload();
    await expect(page).toHaveURL(/\/users$/);
    await page.locator('[role="combobox"]').filter({ hasText: /^(이름|아이디)$/ }).first().click();
    await page.getByRole('option', { name: '아이디', exact: true }).click();

    const searched = page.waitForResponse((response) => {
        const params = new URL(response.url()).searchParams;
        return params.get('searchType') === 'USER_ID' && params.get('searchQuery') === userId;
    }, { timeout: 10000 });
    await page.getByPlaceholder('사용자 검색').fill(userId);
    expect((await searched).ok(), '사용자 검색 요청이 실패했습니다').toBeTruthy();
}

async function runLifecycleStep(page, step, testData) {
    const menu = step.match(/^사용자 목록에서 '아이디'가 (\S+)인 사용자의 '(수정|비활성화|삭제)' 메뉴 클릭$/);
    if (menu) {
        const [, userId, action] = menu;
        expect(userId, 'Step의 아이디가 등록한 사용자와 다릅니다').toBe(registeredUserId(testData));

        await searchRegisteredUser(page, testData);
        const card = registeredUserCard(page, testData);
        await expect(card).toHaveCount(1);
        await card.getByRole('group', { name: /상태 및 작업$/ }).getByRole('button').click();
        await page.getByRole('menuitem', { name: action, exact: true }).click();
        return true;
    }

    const confirm = step.match(/^사용자 (비활성화|삭제) 확인창에서 '(비활성화|삭제)' 버튼 클릭$/);
    if (confirm) {
        const [, title, action] = confirm;
        expect(action, '확인창과 버튼 이름이 다릅니다').toBe(title);

        const modal = userModal(page, `사용자 ${action}`);
        await expect(modal).toContainText(`(${registeredUserId(testData)})을 ${action}하시겠습니까?`);

        const changed = page.waitForResponse(
            (response) => response.request().method() === 'PATCH' && response.url().includes('/change-status'),
            { timeout: 10000 }
        );
        await modal.getByRole('button', { name: action, exact: true }).click();
        const response = await changed;
        expect(response.ok(), `${action} 요청이 실패했습니다: HTTP ${response.status()}`).toBeTruthy();
        return true;
    }

    if (step === '사용자 수정 화면에서 사용자 정보 확인') {
        await expect(userModal(page, '사용자 수정')).toBeVisible();
        return true;
    }

    if (step === "사용자 수정 화면에서 '취소' 버튼 클릭") {
        await userModal(page, '사용자 수정').getByRole('button', { name: '취소', exact: true }).click();
        return true;
    }

    if (/^사용자 목록에서 \S+ 사용자(의 상태| 존재 여부) 확인$/.test(step)) {
        await searchRegisteredUser(page, testData);
        return true;
    }

    return false;
}

async function verifyLifecycleResult(page, expectedResult, testData) {
    const { id, name } = testData.test_users.B;
    const editModal = userModal(page, '사용자 수정');

    if (expectedResult === '사용자 수정 화면이 표시된다') {
        await expect(editModal).toBeVisible();

    } else if (expectedResult === `사용자 수정 화면에 이름 ${name}와 아이디 ${id}가 표시된다`) {
        await expect(editModal.locator('input[name="name"]')).toHaveValue(name);
        await expect(editModal.locator('input[name="userId"]')).toHaveValue(id);

    } else if (expectedResult === '사용자 수정 화면이 닫힌다') {
        await expect(editModal).toBeHidden();

    } else if (expectedResult === `${id} 사용자의 비활성화 확인창이 표시된다`) {
        await expect(userModal(page, '사용자 비활성화')).toContainText(`(${id})`);

    } else if (expectedResult === `${id} 사용자의 삭제 확인창이 표시된다`) {
        await expect(userModal(page, '사용자 삭제')).toContainText(`(${id})`);

    } else if (expectedResult === '사용자 비활성화 처리가 완료되고 확인창이 닫힌다') {
        await expect(userModal(page, '사용자 비활성화')).toBeHidden();

    } else if (expectedResult === '사용자 삭제 처리가 완료되고 확인창이 닫힌다') {
        await expect(userModal(page, '사용자 삭제')).toBeHidden();

    } else if (expectedResult === `${id} 사용자의 상태가 '비활성화'로 표시된다`) {
        const status = registeredUserCard(page, testData).getByRole('group', { name: /상태 및 작업$/ });
        await expect(status.getByText('비활성화', { exact: true })).toBeVisible();

    } else if (expectedResult === `${id} 사용자가 목록에서 제거되어 더 이상 표시되지 않는다`) {
        await expect(page.getByText('사용자가 없습니다.', { exact: true })).toBeVisible();
        await expect(page.getByText(id, { exact: true })).toHaveCount(0);

    } else {
        return false;
    }

    return true;
}

// 시나리오별 테스트 실행 함수
async function executeScenario(page, scenario, testData) {
    const step = replacePlaceholders(scenario.Step, testData);
    const expectedResult = replacePlaceholders(scenario['Expected Result'], testData);

    // 단계별 실행 로직
    if (await runLifecycleStep(page, step, testData)) {
        // 등록한 사용자의 확인·비활성화·삭제 단계 실행 완료

    } else if (step.includes('웹 브라우저에서') && step.includes('접속')) {
        const targetUrl = step.includes('/login') ? getLoginUrl(testData) : testData.domain;
        await page.goto(targetUrl);
        await page.waitForLoadState('networkidle');

    } else if (step.includes('로그인 화면') && step.includes('아이디') && step.includes('입력')) {
        const idInput = page.locator('input[type="text"]').first();
        await idInput.click();
        await idInput.fill(testData.test_users.A.id);
        await idInput.press('Tab');

    } else if (step.includes('로그인 화면') && step.includes('비밀번호') && step.includes('입력')) {
        const pwInput = page.locator('input[type="password"]').first();
        await pwInput.click();
        await pwInput.fill(testData.test_users.A.password);
        await pwInput.press('Tab');

    } else if (step.includes('로그인') && step.includes('클릭')) {
        await clickLoginButton(page);
        await page.waitForLoadState('networkidle');

    } else if (step.includes('로그인 완료 후') && step.includes('대기')) {
        await waitForLoginComplete(page, testData);

    } else if (step.includes('톱니바퀴') && step.includes('찾기')) {
        await settingsGearButton(page).waitFor({ timeout: 10000 });

    } else if (step.includes('톱니바퀴') && step.includes('클릭')) {
        await openSettingsMenu(page);

    } else if (step.includes('조직 관리') && step.includes('메뉴') && step.includes('찾기')) {
        await organizationMenuItem(page).waitFor({ timeout: 10000 });

    } else if (step.includes('조직 관리') && step.includes('클릭')) {
        await organizationMenuItem(page).click();
        await page.waitForLoadState('networkidle');

    } else if (step.includes('모든 필수 입력 필드를 비워둔 상태로')) {
        const modal = userAddModal(page);
        const fields = [
            ['name', 'ab'],
            ['userId', 'abcd'],
            ['password', 'abcdefgh'],
            ['passwordConfirm', 'abcdefgh'],
        ];

        for (const [name, value] of fields) {
            const input = modal.locator(`input[name="${name}"]`);
            await input.fill(value);
            await input.fill('');
            await input.press('Tab');
        }

    } else if ((step.includes('+ 추가') || step.includes('사용자 등록')) && step.includes('버튼')) {
        await navigateToUserRegistration(page);

    } else if (step.includes('이름') && step.includes('필드') && step.includes('입력')) {
        const nameInput = userAddModal(page).locator('input[name="name"]');
        
        if (step.includes('(1자)')) {
            await nameInput.fill(testData.invalid_test_data.wrong_names.wrong_name_1);
        } else if (step.includes('(숫자 포함)')) {
            await nameInput.fill(testData.invalid_test_data.wrong_names.wrong_name_2);
        } else if (step.includes('(특수문자 포함)')) {
            await nameInput.fill(testData.invalid_test_data.wrong_names.wrong_name_3);
        } else {
            await nameInput.fill(testData.test_users.B.name);
        }
        await nameInput.press('Tab');

    } else if (step.includes('아이디') && step.includes('필드') && step.includes('입력')) {
        const idInput = userAddModal(page).locator('input[name="userId"]');
        
        // 치환된 step 값에서 실제 아이디 값 확인
        if (step.includes('(대문자 포함)')) {
            await idInput.fill(testData.invalid_test_data.wrong_ids.wrong_id_2);
        } else if (step.includes('(특수문자 포함)')) {
            await idInput.fill(testData.invalid_test_data.wrong_ids.wrong_id_3);
        } else if (step.includes('(3자 미만)')) {
            await idInput.fill(testData.invalid_test_data.wrong_ids.wrong_id_1);
        } else if (testData.test_users.B.id && step.includes(testData.test_users.B.id)) {
            await idInput.fill(testData.test_users.B.id);
        } else {
            throw new Error(`아이디 입력 값을 Step에서 확인하지 못했습니다: ${step}`);
        }
        await idInput.press('Tab');

    } else if (step.includes('중복확인')) {
        const duplicateButton = userAddModal(page).getByRole('button', { name: '중복확인' });
        await duplicateButton.click();
        await expect(duplicateButton).toBeDisabled({ timeout: 10000 });

    } else if (step.includes('비밀번호 확인') && step.includes('필드') && step.includes('입력')) {
        const confirmPwInput = userAddModal(page).locator('input[name="passwordConfirm"]');
        
        // 치환된 step 값에서 실제 비밀번호 값 확인
        if (step.includes(testData.test_users.B.initial_password)) {
            await confirmPwInput.fill(testData.test_users.B.initial_password);
        } else {
            await confirmPwInput.fill(testData.test_users.B.password);
        }
        await confirmPwInput.press('Tab');

    } else if (step.includes('비밀번호') && step.includes('필드') && step.includes('입력')) {
        const pwInput = userAddModal(page).locator('input[name="password"]');
        
        // 치환된 step 값에서 실제 비밀번호 값 확인
        if (step.includes(testData.test_users.B.initial_password)) {
            await pwInput.fill(testData.test_users.B.initial_password);
        } else {
            await pwInput.fill(testData.test_users.B.password);
        }
        await pwInput.press('Tab');

    } else if (step.includes('소속 조직') && step.includes('선택')) {
        await userAddModal(page).locator('[role="combobox"]').nth(0).click();
        await page.getByRole('option').first().click();

    } else if (step.includes('역할') && step.includes('선택')) {
        await userAddModal(page).locator('[role="combobox"]').nth(1).click();
        await page.getByRole('option', { name: 'VIEWER', exact: true }).click();

    } else if ((step.includes('저장') || step.includes('등록하기')) && step.includes('클릭') && !step.includes('[저장] 버튼 클릭')) {
        const saveButton = userAddModal(page).getByRole('button', { name: '저장' });
        await expect(saveButton).toBeEnabled({ timeout: 10000 });
        await saveButton.click();
        await userAddModal(page).waitFor({ state: 'hidden', timeout: 10000 });

    } else if (step.includes('확인') && step.includes('버튼')) {
        const confirmButton = page.getByRole('button', { name: '확인' });
        if (await confirmButton.count()) {
            await confirmButton.first().click();
        }
    } else if (!isActionExempt(step)) {
        throw new Error(`지원하지 않는 Step입니다: ${step}`);
    }

    // 예상 결과 검증
    if (await verifyLifecycleResult(page, expectedResult, testData)) {
        // 등록한 사용자의 확인·비활성화·삭제 결과 검증 완료

    } else if (expectedResult.includes('로그인 화면이 표시된다')) {
        const currentUrl = page.url();
        const loginUrl = getLoginUrl(testData);
        expect(
            currentUrl === loginUrl ||
            currentUrl === loginUrl + '/' ||
            currentUrl === testData.domain ||
            currentUrl === testData.domain + '/'
        ).toBeTruthy();

    } else if (await verifyFilledField(page, expectedResult)) {
        // 입력값 검증 완료

    } else if (expectedResult.includes('유효성 검사 오류')) {
        const messages = getMentionedValidationMessages(expectedResult, testData);
        if (messages.length === 0) {
            throw new Error(`Expected Result에서 유효성 검사 메시지를 찾지 못했습니다: ${expectedResult}`);
        }
        const expectedCount = expectedResult.match(/(\d+)개 노출된다/);
        if (expectedCount && Number(expectedCount[1]) !== messages.length) {
            throw new Error(`유효성 검사 메시지 ${expectedCount[1]}개 중 ${messages.length}개만 확인할 수 있습니다: ${expectedResult}`);
        }

        for (const message of messages) {
            await expectVisibleText(page, message);
        }

    } else if (expectedResult.includes('저장 버튼이 비활성화되어 있다')) {
        await expect(userAddModal(page).getByRole('button', { name: '저장' })).toBeDisabled();

    } else if (expectedResult.includes('아이디 중복 확인이 완료된다')) {
        await expect(userAddModal(page).getByRole('button', { name: '중복확인' })).toBeDisabled();

    } else if (expectedResult.includes('소속 조직이 선택된다')) {
        await expect(userAddModal(page).locator('[role="combobox"]').nth(0)).not.toHaveText('소속 조직을 선택해주세요.');

    } else if (expectedResult.includes('역할이 선택된다')) {
        await expect(userAddModal(page).locator('[role="combobox"]').nth(1)).toHaveText('VIEWER');

    } else if (
        expectedResult.includes('성공 얼럿이 표시되거나') ||
        expectedResult.includes('사용자 등록 성공 확인') ||
        expectedResult.includes('사용자 추가 화면이 닫히고')
    ) {
        await expect(userAddModal(page)).toBeHidden();
        await expect(page).toHaveURL(/\/users$/);

    } else if (
        expectedResult.includes('대시보드') ||
        expectedResult.includes('로그인 성공') ||
        expectedResult.includes('다음 중 하나 이상이 확인된다')
    ) {
        expect(await verifyLoginSuccess(page, testData)).toBeTruthy();

    } else if (
        expectedResult.includes('사용자 등록 화면으로 이동한다') ||
        expectedResult.includes('사용자 추가 화면이 표시된다')
    ) {
        await expect(userAddModal(page)).toBeVisible();
        await expect(userAddModal(page).getByText('사용자 추가', { exact: true })).toBeVisible();

    } else if (
        expectedResult.includes('/users') ||
        expectedResult.includes('사용자 관리 화면으로 이동한다') ||
        expectedResult.includes('사용자 관리 화면이 표시된다')
    ) {
        await expect(page).toHaveURL(/.*\/users$/);
        if (expectedResult.includes('사용자 목록')) {
            await expect(page.getByText('사용자 목록', { exact: true })).toBeVisible();
        }

    } else if (expectedResult.includes('톱니바퀴 버튼이 표시된다')) {
        await expect(settingsGearButton(page)).toBeVisible();

    } else if (expectedResult.includes('드롭다운 메뉴가 표시된다') || expectedResult.includes("'조직 관리' 메뉴가 표시된다")) {
        await expect(organizationMenuItem(page)).toBeVisible();

    } else if (expectedResult.includes('조직 관리 화면으로 이동한다')) {
        await expect(page).toHaveURL(/\/users$/);

    } else if (expectedResult.includes('새로 생성된 사용자')) {
        await expect(page).toHaveURL(/.*\/users$/);
        await searchUserById(page, testData.test_users.B.id);

    } else if (expectedResult.includes('사용자 목록') || expectedResult.includes('+ 추가')) {
        await expect(page.getByText('사용자 목록', { exact: true })).toBeVisible();
        await expect(userListAddButton(page)).toBeVisible();

    } else if (!isVerificationExempt(expectedResult)) {
        throw new Error(`Expected Result에 맞는 검증 분기가 없습니다: ${expectedResult}`);
    }
}

// 메인 테스트 함수들
test.describe('CSV 자연어 시나리오 테스트', () => {
    let testData;
    let scenarios;

    test.beforeAll(async () => {
        testData = loadTestData();
        scenarios = loadScenarios();
    });

    test('users_01_01: 로그인 테스트', async ({ page }) => {
        const loginScenarios = getScenarioSteps(scenarios, 'users_01_01');

        for (const scenario of loginScenarios) {
            await executeScenario(page, scenario, testData);
        }
    });

    test('users_01_02: 사용자 관리 네비게이션 테스트', async ({ page }) => {
        // 먼저 로그인
        await performLogin(page, testData);

        const navScenarios = getScenarioSteps(scenarios, 'users_01_02');

        for (const scenario of navScenarios) {
            await executeScenario(page, scenario, testData);
        }
    });

    test('users_02_01: 빈 필드 유효성 검사 테스트', async ({ page }) => {
        // 로그인 및 사용자 등록 화면으로 이동
        await performLogin(page, testData);
        await navigateToUserManagement(page);
        await navigateToUserRegistration(page);

        const validationScenarios = getScenarioSteps(scenarios, 'users_02_01');

        for (const scenario of validationScenarios) {
            await executeScenario(page, scenario, testData);
        }
    });

    test('users_02_02: 이름 유효성 검사 테스트', async ({ page }) => {
        // 로그인 및 사용자 등록 화면으로 이동
        await performLogin(page, testData);
        await navigateToUserManagement(page);
        await navigateToUserRegistration(page);

        const nameValidationScenarios = getScenarioSteps(scenarios, 'users_02_02');

        for (const scenario of nameValidationScenarios) {
            await executeScenario(page, scenario, testData);
        }
    });

    test('users_02_03: 이름 유효성 검사 테스트 (숫자 포함)', async ({ page }) => {
        // 로그인 및 사용자 등록 화면으로 이동
        await performLogin(page, testData);
        await navigateToUserManagement(page);
        await navigateToUserRegistration(page);

        const nameValidationScenarios = getScenarioSteps(scenarios, 'users_02_03');

        for (const scenario of nameValidationScenarios) {
            await executeScenario(page, scenario, testData);
        }
    });

    test('users_02_04: 이름 유효성 검사 테스트 (특수문자 포함)', async ({ page }) => {
        // 로그인 및 사용자 등록 화면으로 이동
        await performLogin(page, testData);
        await navigateToUserManagement(page);
        await navigateToUserRegistration(page);

        const nameValidationScenarios = getScenarioSteps(scenarios, 'users_02_04');

        for (const scenario of nameValidationScenarios) {
            await executeScenario(page, scenario, testData);
        }
    });

    test('users_02_05: 아이디 유효성 검사 테스트 (3자 미만)', async ({ page }) => {
        // 로그인 및 사용자 등록 화면으로 이동
        await performLogin(page, testData);
        await navigateToUserManagement(page);
        await navigateToUserRegistration(page);

        const idValidationScenarios = getScenarioSteps(scenarios, 'users_02_05');

        for (const scenario of idValidationScenarios) {
            await executeScenario(page, scenario, testData);
        }
    });

    test('users_02_06: 아이디 유효성 검사 테스트 (대문자 포함)', async ({ page }) => {
        // 로그인 및 사용자 등록 화면으로 이동
        await performLogin(page, testData);
        await navigateToUserManagement(page);
        await navigateToUserRegistration(page);

        const idValidationScenarios = getScenarioSteps(scenarios, 'users_02_06');

        for (const scenario of idValidationScenarios) {
            await executeScenario(page, scenario, testData);
        }
    });

    test('users_02_07: 아이디 유효성 검사 테스트 (특수문자 포함)', async ({ page }) => {
        // 로그인 및 사용자 등록 화면으로 이동
        await performLogin(page, testData);
        await navigateToUserManagement(page);
        await navigateToUserRegistration(page);

        const idValidationScenarios = getScenarioSteps(scenarios, 'users_02_07');

        for (const scenario of idValidationScenarios) {
            await executeScenario(page, scenario, testData);
        }
    });

    test('users_03_01: 사용자 등록 테스트', async ({ page }) => {
        // 로그인 및 사용자 등록 화면으로 이동
        await performLogin(page, testData);
        await navigateToUserManagement(page);
        await navigateToUserRegistration(page);

        const registrationScenarios = getScenarioSteps(scenarios, 'users_03_01');

        for (const scenario of registrationScenarios) {
            await executeScenario(page, scenario, testData);
        }
    });

    test('users_lifecycle: 등록 → 정보 확인 → 비활성화 → 삭제', async ({ page }) => {
        test.setTimeout(90000);

        // 로그인 및 사용자 등록 화면으로 이동
        await performLogin(page, testData);
        await navigateToUserManagement(page);
        await navigateToUserRegistration(page);

        for (const scenarioId of ['users_03_01', 'users_03_02', 'users_04_01', 'users_05_01']) {
            await test.step(scenarioId, async () => {
                for (const scenario of getScenarioSteps(scenarios, scenarioId)) {
                    await executeScenario(page, scenario, testData);
                }
            });
        }
    });
});

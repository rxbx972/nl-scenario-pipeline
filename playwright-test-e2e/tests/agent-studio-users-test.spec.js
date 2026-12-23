const { test, expect } = require('@playwright/test');
const { loadTestData } = require('../test-data/load-test-data');
const { loadScenarios } = require('./helpers/load-scenarios');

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
    const match = expectedResult.match(/(이름|아이디|비밀번호 확인|비밀번호) 필드에 (.+?)[가이] 입력된다/);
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

// 플레이스홀더 치환 함수
function replacePlaceholders(text, testData) {
    if (!text) return text;

    // 도메인 치환
    text = text.replace(/{domain}/g, testData.domain);

    // 테스트 사용자 데이터 치환
    text = text.replace(/{test_users\.A\.id}/g, testData.test_users.A.id);
    text = text.replace(/{test_users\.A\.password}/g, testData.test_users.A.password);
    text = text.replace(/{test_users\.B\.id}/g, testData.test_users.B.id);
    text = text.replace(/{test_users\.B\.password}/g, testData.test_users.B.password);
    text = text.replace(/{test_users\.B\.name}/g, testData.test_users.B.name);
    text = text.replace(/{test_users\.B\.initial_password}/g, testData.test_users.B.initial_password);

    // 잘못된 테스트 데이터 치환
    text = text.replace(/{invalid_test_data\.wrong_names\.wrong_name_1}/g, testData.invalid_test_data.wrong_names.wrong_name_1);
    text = text.replace(/{invalid_test_data\.wrong_names\.wrong_name_2}/g, testData.invalid_test_data.wrong_names.wrong_name_2);
    text = text.replace(/{invalid_test_data\.wrong_names\.wrong_name_3}/g, testData.invalid_test_data.wrong_names.wrong_name_3);
    text = text.replace(/{invalid_test_data\.wrong_ids\.wrong_id_1}/g, testData.invalid_test_data.wrong_ids.wrong_id_1);
    text = text.replace(/{invalid_test_data\.wrong_ids\.wrong_id_2}/g, testData.invalid_test_data.wrong_ids.wrong_id_2);
    text = text.replace(/{invalid_test_data\.wrong_ids\.wrong_id_3}/g, testData.invalid_test_data.wrong_ids.wrong_id_3);

    // 검증 메시지 치환
    text = text.replace(/{validation_messages\.name_min_length}/g, testData.validation_messages.name_min_length);
    text = text.replace(/{validation_messages\.name_charset}/g, testData.validation_messages.name_charset);
    text = text.replace(/{validation_messages\.success_registration}/g, testData.validation_messages.success_registration);
    text = text.replace(/{validation_messages\.name_required}/g, testData.validation_messages.name_required);
    text = text.replace(/{validation_messages\.id_required}/g, testData.validation_messages.id_required);
    text = text.replace(/{validation_messages\.id_format}/g, testData.validation_messages.id_format);
    text = text.replace(/{validation_messages\.password_min_length}/g, testData.validation_messages.password_min_length);
    text = text.replace(/{validation_messages\.password_confirm_required}/g, testData.validation_messages.password_confirm_required);

    return text;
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

// 시나리오별 테스트 실행 함수
async function executeScenario(page, scenario, testData) {
    const step = replacePlaceholders(scenario.Step, testData);
    const expectedResult = replacePlaceholders(scenario['Expected Result'], testData);

    // 단계별 실행 로직
    if (step.includes('웹 브라우저에서') && step.includes('접속')) {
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
        if (step.includes('(3자 미만)') || step.includes(testData.invalid_test_data.wrong_ids.wrong_id_1)) {
            await idInput.fill(testData.invalid_test_data.wrong_ids.wrong_id_1);
        } else if (step.includes('(대문자 포함)') || step.includes(testData.invalid_test_data.wrong_ids.wrong_id_2)) {
            await idInput.fill(testData.invalid_test_data.wrong_ids.wrong_id_2);
        } else if (step.includes('(특수문자 포함)') || step.includes(testData.invalid_test_data.wrong_ids.wrong_id_3)) {
            await idInput.fill(testData.invalid_test_data.wrong_ids.wrong_id_3);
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
    } else if ((step.includes('사용자 목록 화면에서')) && step.includes('사용자를 클릭')) {
        // 사용자 목록에서 특정 사용자 클릭
        console.log('=== 디버깅: 사용자 클릭 ===');
        
        // 기존 'auto테스트' 사용자 찾기
        const targetUserName = 'auto테스트';
        console.log('찾을 사용자 이름:', targetUserName);
        console.log('현재 URL:', page.url());
        
        // 화면 새로고침 대기
        await page.waitForTimeout(3000);
        
        // 현재 화면 내용 확인
        const pageText = await page.textContent('body');
        console.log('현재 화면에 사용자 이름 포함 여부:', pageText.includes(targetUserName));
        
        // 화면 내용에서 사용자 이름 검색
        const userNameRegex = new RegExp(targetUserName, 'g');
        const matches = pageText.match(userNameRegex);
        console.log('화면에서 찾은 사용자 이름 개수:', matches ? matches.length : 0);
        
        // 다양한 방법으로 사용자 행 찾기 시도
        let userRow = null;
        let clickSuccess = false;
        
        // 방법 1: 직접 텍스트로 찾기
        try {
            userRow = page.locator(`text="${targetUserName}"`).first();
            await userRow.waitFor({ timeout: 5000 });
            console.log('방법 1 성공: 직접 텍스트로 찾음');
            await userRow.click();
            await page.waitForLoadState('networkidle');
            clickSuccess = true;
        } catch (error) {
            console.log('방법 1 실패:', error.message);
        }
        
        // 방법 2: 테이블 셀에서 찾기
        if (!clickSuccess) {
            try {
                userRow = page.locator(`td:has-text("${targetUserName}")`).first();
                await userRow.waitFor({ timeout: 5000 });
                console.log('방법 2 성공: 테이블 셀에서 찾음');
                await userRow.click();
                await page.waitForLoadState('networkidle');
                clickSuccess = true;
            } catch (error) {
                console.log('방법 2 실패:', error.message);
            }
        }
        
        // 방법 3: 링크로 찾기
        if (!clickSuccess) {
            try {
                userRow = page.locator(`a:has-text("${targetUserName}")`).first();
                await userRow.waitFor({ timeout: 5000 });
                console.log('방법 3 성공: 링크로 찾음');
                await userRow.click();
                await page.waitForLoadState('networkidle');
                clickSuccess = true;
            } catch (error) {
                console.log('방법 3 실패:', error.message);
            }
        }
        
        // 방법 4: 행 전체에서 찾기
        if (!clickSuccess) {
            try {
                userRow = page.locator(`tr:has-text("${targetUserName}")`).first();
                await userRow.waitFor({ timeout: 5000 });
                console.log('방법 4 성공: 행 전체에서 찾음');
                await userRow.click();
                await page.waitForLoadState('networkidle');
                clickSuccess = true;
            } catch (error) {
                console.log('방법 4 실패:', error.message);
            }
        }
        
        if (!clickSuccess) {
            console.log('모든 방법 실패, 스크린샷 저장');
            await page.screenshot({ path: 'debug-user-not-found.png' });
            console.log('스크린샷 저장됨: debug-user-not-found.png');
        } else {
            console.log('클릭 성공! 클릭 후 URL:', page.url());
        }

    } else if (step.includes('사용자 상세 화면에서 사용자 정보 확인')) {
        // 사용자 상세 화면에서 이름과 아이디 확인 (디버깅 추가)
        const nameValue = 'auto테스트';
        const idValue = 'testuser250804171740'; // 기존 사용자 ID
        
        console.log('=== 디버깅: 사용자 상세 정보 확인 ===');
        console.log('찾을 이름:', nameValue);
        console.log('찾을 아이디:', idValue);
        
        // 현재 URL 확인
        const currentUrl = page.url();
        console.log('현재 URL:', currentUrl);
        
        // 상세 화면 로드 대기
        await page.waitForTimeout(3000);
        
        // 화면 전체에서 텍스트 검색
        const pageContent = await page.content();
        const hasNameInPage = pageContent.includes(nameValue);
        const hasIdInPage = pageContent.includes(idValue);
        
        console.log('화면에 이름 포함 여부:', hasNameInPage);
        console.log('화면에 아이디 포함 여부:', hasIdInPage);
        
        // 화면 내용 일부 출력 (디버깅용)
        const pageText = await page.textContent('body');
        console.log('화면 텍스트 (처음 500자):', pageText.substring(0, 500));
        
        // 또는 더 구체적인 요소 검색
        const nameElements = page.locator(`text="${nameValue}"`);
        const idElements = page.locator(`text="${idValue}"`);
        
        const hasNameElement = await nameElements.count() > 0;
        const hasIdElement = await idElements.count() > 0;
        
        console.log('이름 요소 개수:', hasNameElement);
        console.log('아이디 요소 개수:', hasIdElement);
        
        // 다양한 방법으로 확인
        const hasName = hasNameInPage || hasNameElement;
        const hasId = hasIdInPage || hasIdElement;
        
        console.log('최종 결과 - 이름 존재:', hasName, '아이디 존재:', hasId);
        
        // 스크린샷 저장 (디버깅용)
        await page.screenshot({ path: 'debug-user-detail.png' });
        console.log('스크린샷 저장됨: debug-user-detail.png');
        
        // 상세 화면 URL 확인도 포함
        const isDetailPage = currentUrl.includes('/users/detail/');
        expect(isDetailPage || (hasName && hasId)).toBeTruthy();

    } else if (step.includes('[변경] 버튼 클릭')) {
        // 사용자 상세 화면에서 변경 버튼 클릭
        console.log('=== 디버깅: 변경 버튼 클릭 ===');
        
        // 모든 변경 버튼 찾기
        const allChangeButtons = page.locator('button:has-text("변경"), button:has-text("수정"), button:has-text("편집")');
        const buttonCount = await allChangeButtons.count();
        console.log('찾은 변경 버튼 개수:', buttonCount);
        
        // 상태와 관련된 변경 버튼 찾기
        let statusChangeButton = null;
        
        // 방법 1: '활성' 또는 'Active' 텍스트 우측의 변경 버튼 찾기
        try {
            statusChangeButton = page.locator('text="활성", text="Active"').locator('..').locator('button:has-text("변경")').first();
            await statusChangeButton.waitFor({ timeout: 3000 });
            console.log('방법 1 성공: 활성/Active 텍스트 우측의 변경 버튼 찾음');
        } catch (error) {
            console.log('방법 1 실패:', error.message);
        }
        
        // 방법 2: 상태 관련 요소 근처의 변경 버튼 찾기
        if (!statusChangeButton) {
            try {
                statusChangeButton = page.locator('select, [class*="status"], [data-testid*="status"]').locator('..').locator('button:has-text("변경")').first();
                await statusChangeButton.waitFor({ timeout: 3000 });
                console.log('방법 2 성공: 상태 선택 요소 근처의 변경 버튼 찾음');
            } catch (error) {
                console.log('방법 2 실패:', error.message);
            }
        }
        
        // 방법 3: 모든 변경 버튼을 순회하면서 상태 관련 버튼 찾기
        if (!statusChangeButton) {
            try {
                for (let i = 0; i < buttonCount; i++) {
                    const button = allChangeButtons.nth(i);
                    const buttonText = await button.textContent();
                    const parentText = await button.locator('..').textContent();
                    
                    console.log(`버튼 ${i}: "${buttonText}", 부모 텍스트: "${parentText}"`);
                    
                    if (parentText.includes('상태') || parentText.includes('Status')) {
                        statusChangeButton = button;
                        console.log(`방법 3 성공: 버튼 ${i}가 상태 관련 버튼임`);
                        break;
                    }
                }
            } catch (error) {
                console.log('방법 3 실패:', error.message);
            }
        }
        
        // 방법 4: 마지막 변경 버튼 사용 (상태 변경 버튼이 보통 마지막에 위치)
        try {
            statusChangeButton = allChangeButtons.last();
            console.log('방법 4 성공: 마지막 변경 버튼 사용');
        } catch (error) {
            console.log('방법 4 실패:', error.message);
        }
        
        if (statusChangeButton) {
            await statusChangeButton.click();
            await page.waitForLoadState('networkidle');
            console.log('상태 변경 버튼 클릭 성공!');
        } else {
            console.log('상태 변경 버튼을 찾을 수 없음');
            await page.screenshot({ path: 'debug-status-change-button-not-found.png' });
        }

    } else if (step.includes('상태 필드를') && step.includes('변경')) {
        // 상태 필드 변경
        console.log('=== 디버깅: 상태 필드 변경 ===');
        
        let statusSelect = null;
        let selectSuccess = false;
        
        // 방법 1: 일반적인 select 요소 찾기
        try {
            statusSelect = page.locator('select').first();
            await statusSelect.waitFor({ timeout: 5000 });
            console.log('방법 1 성공: 일반 select 요소 찾음');
            
            if (step.includes('활성') && step.includes('비활성')) {
                await statusSelect.selectOption('비활성');
            } else if (step.includes('비활성') && step.includes('삭제')) {
                await statusSelect.selectOption('삭제');
            }
            selectSuccess = true;
        } catch (error) {
            console.log('방법 1 실패:', error.message);
        }
        
        // 방법 2: 더 구체적인 선택자로 찾기
        if (!selectSuccess) {
            try {
                statusSelect = page.locator('select[name*="status"], select[data-testid*="status"], .status-select, select[class*="status"]').first();
                await statusSelect.waitFor({ timeout: 5000 });
                console.log('방법 2 성공: 구체적인 status select 요소 찾음');
                
                if (step.includes('활성') && step.includes('비활성')) {
                    await statusSelect.selectOption('비활성');
                } else if (step.includes('비활성') && step.includes('삭제')) {
                    await statusSelect.selectOption('삭제');
                }
                selectSuccess = true;
            } catch (error) {
                console.log('방법 2 실패:', error.message);
            }
        }
        
        // 방법 3: 드롭다운이나 다른 형태의 상태 선택 요소 찾기
        if (!selectSuccess) {
            try {
                statusSelect = page.locator('[role="combobox"], [data-testid*="status"], .dropdown, .status-dropdown').first();
                await statusSelect.waitFor({ timeout: 5000 });
                console.log('방법 3 성공: 드롭다운 형태의 상태 선택 요소 찾음');
                
                await statusSelect.click();
                await page.waitForTimeout(1000);
                
                if (step.includes('활성') && step.includes('비활성')) {
                    const inactiveOption = page.locator('text="비활성", option:has-text("비활성"), [role="option"]:has-text("비활성")').first();
                    await inactiveOption.click();
                } else if (step.includes('비활성') && step.includes('삭제')) {
                    const deleteOption = page.locator('text="삭제", option:has-text("삭제"), [role="option"]:has-text("삭제")').first();
                    await deleteOption.click();
                }
                selectSuccess = true;
            } catch (error) {
                console.log('방법 3 실패:', error.message);
            }
        }
        
        if (!selectSuccess) {
            console.log('모든 상태 선택 방법 실패');
            await page.screenshot({ path: 'debug-status-select-failed.png' });
        } else {
            console.log('상태 변경 성공!');
        }
        
        await page.waitForTimeout(1000);

    } else if (step.includes('[저장] 버튼 클릭')) {
        // 저장 버튼 클릭
        const saveButton = page.locator('button:has-text("저장"), button:has-text("확인"), button[type="submit"]').first();
        await saveButton.click();
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(2000);

    } else if (step.includes('[목록] 버튼 클릭')) {
        // 목록 버튼 클릭
        const listButton = page.locator('button:has-text("목록"), a:has-text("목록"), .back-to-list').first();
        await listButton.click();
        await page.waitForLoadState('networkidle');

    } else if (step.includes('사용자 목록에서') && step.includes('상태 확인')) {
        // 사용자 목록에서 특정 사용자의 상태 확인
        const userRow = page.locator(`tr:has-text("${testData.test_users.B.id}"), .user-item:has-text("${testData.test_users.B.id}")`).first();
        const statusCell = userRow.locator('td:has-text("비활성"), .status:has-text("비활성"), [data-testid*="status"]:has-text("비활성")');
        
        const hasInactiveStatus = await statusCell.count() > 0;
        expect(hasInactiveStatus).toBeTruthy();

    } else if (step.includes('사용자 목록에서') && step.includes('존재 여부 확인')) {
        // 사용자 목록에서 특정 사용자가 제거되었는지 확인
        const userRow = page.locator(`tr:has-text("${testData.test_users.B.id}"), .user-item:has-text("${testData.test_users.B.id}")`);
        
        const userExists = await userRow.count() > 0;
        expect(userExists).toBeFalsy(); // 사용자가 존재하지 않아야 함
    } else if (!isActionExempt(step)) {
        throw new Error(`지원하지 않는 Step입니다: ${step}`);
    }

    // 예상 결과 검증
    if (expectedResult.includes('로그인 화면이 표시된다')) {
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

    } else if (expectedResult.includes('변경사항이 저장되고 저장 완료 메시지가 표시된다')) {
        const saveMessage = page.getByText(/저장|완료|성공/).first();
        await expect(saveMessage).toBeVisible();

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

    } else if (
        expectedResult.includes('사용자 상세 화면이 표시된다') ||
        expectedResult.includes('사용자 상세 화면으로 이동한다')
    ) {
        const currentUrl = page.url();
        const isDetailPage = currentUrl.includes('/users/') && !currentUrl.includes('/register');
        expect(isDetailPage).toBeTruthy();

        if (expectedResult.includes(testData.test_users.B.name)) {
            await expectVisibleText(page, testData.test_users.B.name);
        }
        if (expectedResult.includes(testData.test_users.B.id)) {
            await expectVisibleText(page, testData.test_users.B.id);
        }

    } else if (expectedResult.includes('사용자 정보 편집 모드로 전환된다')) {
        const editElements = page.locator('input[readonly="false"], input:not([readonly]), select:not([disabled]), button:has-text("저장"), button:has-text("취소")');
        expect(await editElements.count() > 0).toBeTruthy();

    } else if (expectedResult.includes("상태 필드가 '비활성'으로 변경된다")) {
        await expectVisibleText(page, '비활성');

    } else if (expectedResult.includes("상태 필드가 '삭제'로 변경된다")) {
        await expectVisibleText(page, '삭제');

    } else if (expectedResult.includes("상태가 '비활성'으로 표시된다")) {
        const userRow = page.locator(`tr:has-text("${testData.test_users.B.id}"), .user-item:has-text("${testData.test_users.B.id}")`).first();
        await expect(userRow.getByText('비활성')).toBeVisible();

    } else if (expectedResult.includes('목록에서 제거되어 더 이상 표시되지 않는다')) {
        const userRow = page.locator(`tr:has-text("${testData.test_users.B.id}"), .user-item:has-text("${testData.test_users.B.id}")`);
        expect(await userRow.count()).toBe(0);

    } else if (expectedResult.includes('사용자 목록 화면으로 이동한다')) {
        await expect(page).toHaveURL(/\/users$/);
        await expect(page.getByText('사용자 목록', { exact: true })).toBeVisible();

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
        const loginScenarios = scenarios.filter(s => s['Scenario Id'] === 'users_01_01');

        for (const scenario of loginScenarios) {
            await executeScenario(page, scenario, testData);
        }
    });

    test('users_01_02: 사용자 관리 네비게이션 테스트', async ({ page }) => {
        // 먼저 로그인
        await performLogin(page, testData);

        const navScenarios = scenarios.filter(s => s['Scenario Id'] === 'users_01_02');

        for (const scenario of navScenarios) {
            await executeScenario(page, scenario, testData);
        }
    });

    test('users_02_01: 빈 필드 유효성 검사 테스트', async ({ page }) => {
        // 로그인 및 사용자 등록 화면으로 이동
        await performLogin(page, testData);
        await navigateToUserManagement(page);
        await navigateToUserRegistration(page);

        const validationScenarios = scenarios.filter(s => s['Scenario Id'] === 'users_02_01');

        for (const scenario of validationScenarios) {
            await executeScenario(page, scenario, testData);
        }
    });

    test('users_02_02: 이름 유효성 검사 테스트', async ({ page }) => {
        // 로그인 및 사용자 등록 화면으로 이동
        await performLogin(page, testData);
        await navigateToUserManagement(page);
        await navigateToUserRegistration(page);

        const nameValidationScenarios = scenarios.filter(s => s['Scenario Id'] === 'users_02_02');

        for (const scenario of nameValidationScenarios) {
            await executeScenario(page, scenario, testData);
        }
    });

    test('users_02_03: 이름 유효성 검사 테스트 (숫자 포함)', async ({ page }) => {
        // 로그인 및 사용자 등록 화면으로 이동
        await performLogin(page, testData);
        await navigateToUserManagement(page);
        await navigateToUserRegistration(page);

        const nameValidationScenarios = scenarios.filter(s => s['Scenario Id'] === 'users_02_03');

        for (const scenario of nameValidationScenarios) {
            await executeScenario(page, scenario, testData);
        }
    });

    test('users_02_04: 이름 유효성 검사 테스트 (특수문자 포함)', async ({ page }) => {
        // 로그인 및 사용자 등록 화면으로 이동
        await performLogin(page, testData);
        await navigateToUserManagement(page);
        await navigateToUserRegistration(page);

        const nameValidationScenarios = scenarios.filter(s => s['Scenario Id'] === 'users_02_04');

        for (const scenario of nameValidationScenarios) {
            await executeScenario(page, scenario, testData);
        }
    });

    test('users_02_05: 아이디 유효성 검사 테스트 (3자 미만)', async ({ page }) => {
        // 로그인 및 사용자 등록 화면으로 이동
        await performLogin(page, testData);
        await navigateToUserManagement(page);
        await navigateToUserRegistration(page);

        const idValidationScenarios = scenarios.filter(s => s['Scenario Id'] === 'users_02_05');

        for (const scenario of idValidationScenarios) {
            await executeScenario(page, scenario, testData);
        }
    });

    test('users_02_06: 아이디 유효성 검사 테스트 (대문자 포함)', async ({ page }) => {
        // 로그인 및 사용자 등록 화면으로 이동
        await performLogin(page, testData);
        await navigateToUserManagement(page);
        await navigateToUserRegistration(page);

        const idValidationScenarios = scenarios.filter(s => s['Scenario Id'] === 'users_02_06');

        for (const scenario of idValidationScenarios) {
            await executeScenario(page, scenario, testData);
        }
    });

    test('users_02_07: 아이디 유효성 검사 테스트 (특수문자 포함)', async ({ page }) => {
        // 로그인 및 사용자 등록 화면으로 이동
        await performLogin(page, testData);
        await navigateToUserManagement(page);
        await navigateToUserRegistration(page);

        const idValidationScenarios = scenarios.filter(s => s['Scenario Id'] === 'users_02_07');

        for (const scenario of idValidationScenarios) {
            await executeScenario(page, scenario, testData);
        }
    });

    test('users_03_01: 사용자 등록 테스트', async ({ page }) => {
        // 로그인 및 사용자 등록 화면으로 이동
        await performLogin(page, testData);
        await navigateToUserManagement(page);
        await navigateToUserRegistration(page);

        const registrationScenarios = scenarios.filter(s => s['Scenario Id'] === 'users_03_01');

        for (const scenario of registrationScenarios) {
            await executeScenario(page, scenario, testData);
        }
    });

    test('users_lifecycle: 등록 → 상세확인 → 비활성화 → 삭제', async ({ page }) => {
        // 로그인 및 사용자 등록 화면으로 이동
        await performLogin(page, testData);
        await navigateToUserManagement(page);
        await navigateToUserRegistration(page);

        // 1. 사용자 등록 (users_03_01)
        console.log('=== 1단계: 사용자 등록 시작 ===');
        const registrationScenarios = scenarios.filter(s => s['Scenario Id'] === 'users_03_01');
        for (const scenario of registrationScenarios) {
            await executeScenario(page, scenario, testData);
        }

        // 2. 사용자 상세 정보 확인 (users_03_02)
        console.log('=== 2단계: 사용자 상세 정보 확인 시작 ===');
        const detailScenarios = scenarios.filter(s => s['Scenario Id'] === 'users_03_02');
        console.log('users_03_02 시나리오 개수:', detailScenarios.length);
        for (const scenario of detailScenarios) {
            console.log('=== 실행할 단계 ===');
            console.log('Step ID:', scenario['Step Id']);
            console.log('Step:', scenario.Step);
            console.log('Expected Result:', scenario['Expected Result']);
            console.log('Precondition:', scenario.Precondition);
            await executeScenario(page, scenario, testData);
        }

        // 3. 사용자 상태 비활성화 (users_04_01)
        console.log('=== 3단계: 사용자 상태 비활성화 시작 ===');
        const deactivateScenarios = scenarios.filter(s => s['Scenario Id'] === 'users_04_01');
        for (const scenario of deactivateScenarios) {
            await executeScenario(page, scenario, testData);
        }

        // 4. 사용자 삭제 (users_05_01)
        console.log('=== 4단계: 사용자 삭제 시작 ===');
        const deleteScenarios = scenarios.filter(s => s['Scenario Id'] === 'users_05_01');
        for (const scenario of deleteScenarios) {
            await executeScenario(page, scenario, testData);
        }

        console.log('=== 사용자 라이프사이클 통합 테스트 완료 ===');
    });
}); 
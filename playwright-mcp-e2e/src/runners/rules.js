import { snapshotIncludes } from '../mcp/snapshot.js';

function mentionedValidationMessages(expectedResult, testData) {
  return Object.values(testData.validation_messages).filter(
    (message) => message && expectedResult.includes(message)
  );
}

function textboxValue(snapshot, placeholder, index = 0) {
  const lines = snapshot.split('\n');
  const matches = lines
    .map((item, lineIndex) => ({ item, lineIndex }))
    .filter(({ item }) => item.includes('textbox') && (!placeholder || item.includes(placeholder)));
  const found = matches[index];
  if (!found) return '';

  const inline = found.item.split(':').slice(1).join(':').trim();
  if (inline) return inline;

  // 라벨과 안내 문구가 다르면 값이 하위 '- text:' 줄에 나온다
  const indent = found.item.search(/\S/);
  for (const child of lines.slice(found.lineIndex + 1)) {
    if (child.search(/\S/) <= indent) break;
    const text = child.match(/^\s*- text: (.*)$/);
    if (text) return text[1].trim();
  }
  return '';
}

async function verifyFilledField(browser, step, expectedResult) {
  const match = expectedResult.match(/(이름|아이디|비밀번호 확인|비밀번호) 필드에 (.+?)[가이] (입력된다|남는다)/);
  if (!match) return false;

  const [, field, value] = match;
  const snapshot = await browser.refreshSnapshot();
  // 로그인 화면의 입력 칸에는 안내 문구가 없어 입력할 때와 같이 순서로 찾는다
  const isLogin = step.includes('로그인 화면');
  const placeholder = isLogin
    ? ''
    : field === '이름'
      ? '사용자 이름을 입력하세요.'
      : field === '아이디'
        ? '아이디를 입력하세요.'
        : '비밀번호를 입력하세요.';
  // 비밀번호와 비밀번호 확인은 placeholder가 같아 순서로 구분한다
  const index = field === '비밀번호 확인' || (isLogin && field === '비밀번호') ? 1 : 0;
  const actual = textboxValue(snapshot, placeholder, index);
  if (actual !== value) {
    throw new Error(`${field} 필드 입력값 검증 실패`);
  }
  return true;
}

async function verifyExpected(browser, step, expectedResult, testData) {
  if (!expectedResult) {
    throw new Error(`Expected Result가 비어 있습니다: ${step}`);
  }

  if (expectedResult.includes('로그인 화면이 표시된다')) {
    const snapshot = await browser.refreshSnapshot();
    if (!snapshotIncludes(snapshot, '로그인')) throw new Error('로그인 화면 검증 실패');
    return;
  }

  if (await verifyFilledField(browser, step, expectedResult)) return;

  if (expectedResult.includes('유효성 검사 오류')) {
    const messages = mentionedValidationMessages(expectedResult, testData);
    if (!messages.length) {
      throw new Error(`Expected Result에서 유효성 검사 메시지를 찾지 못했습니다: ${expectedResult}`);
    }
    const expectedCount = expectedResult.match(/(\d+)개 노출된다/);
    if (expectedCount && Number(expectedCount[1]) !== messages.length) {
      throw new Error(`유효성 검사 메시지 ${expectedCount[1]}개 중 ${messages.length}개만 확인할 수 있습니다: ${expectedResult}`);
    }
    for (const message of messages) {
      if (!(await browser.verifyTextVisible(message))) {
        throw new Error(`유효성 검사 메시지 검증 실패: ${message}`);
      }
    }
    return;
  }

  if (expectedResult.includes('저장 버튼이 비활성화되어 있다')) {
    if (!(await browser.isButtonDisabled('저장'))) {
      throw new Error('저장 버튼이 비활성화되어 있지 않습니다');
    }
    return;
  }

  if (expectedResult.includes('아이디 중복 확인이 완료된다')) {
    if (!(await browser.isButtonDisabled('중복확인'))) {
      throw new Error('아이디 중복 확인이 완료되지 않았습니다');
    }
    return;
  }

  if (expectedResult.includes('소속 조직이 선택된다')) {
    const snapshot = await browser.refreshSnapshot();
    if (snapshotIncludes(snapshot, '소속 조직을 선택해주세요.')) {
      throw new Error('소속 조직이 선택되지 않았습니다');
    }
    return;
  }

  if (expectedResult.includes('역할이 선택된다')) {
    const snapshot = await browser.refreshSnapshot();
    if (!snapshotIncludes(snapshot, 'VIEWER')) {
      throw new Error('역할이 선택되지 않았습니다');
    }
    return;
  }

  if (
    expectedResult.includes('사용자 추가 화면이 닫히고') ||
    expectedResult.includes('사용자 등록 성공 확인')
  ) {
    const snapshot = await browser.refreshSnapshot();
    if (snapshotIncludes(snapshot, '사용자 추가')) {
      throw new Error('사용자 추가 화면이 닫히지 않았습니다');
    }
    const url = await browser.currentUrl();
    if (!url.includes('/users')) throw new Error('사용자 목록 화면이 아닙니다');
    return;
  }

  if (
    expectedResult.includes('대시보드') ||
    expectedResult.includes('로그인 성공') ||
    expectedResult.includes('다음 중 하나 이상이 확인된다')
  ) {
    const snapshot = await browser.refreshSnapshot();
    const url = await browser.currentUrl();
    const ok =
      url.includes('/dashboard') ||
      snapshotIncludes(snapshot, '대시보드') ||
      snapshotIncludes(snapshot, '로그아웃');
    if (!ok) throw new Error('로그인 성공 검증 실패');
    return;
  }

  if (expectedResult.includes('사용자 추가 화면이 표시된다')) {
    const snapshot = await browser.refreshSnapshot();
    if (!snapshotIncludes(snapshot, '사용자 추가')) {
      throw new Error('사용자 추가 화면이 표시되지 않았습니다');
    }
    return;
  }

  if (expectedResult.includes('톱니바퀴 버튼이 표시된다')) {
    const snapshot = await browser.refreshSnapshot();
    if (!snapshotIncludes(snapshot, '글로벌 네비게이션')) {
      throw new Error('톱니바퀴 버튼 검증 실패');
    }
    return;
  }

  if (
    expectedResult.includes('드롭다운 메뉴가 표시된다') ||
    expectedResult.includes("'조직 관리' 메뉴가 표시된다")
  ) {
    const snapshot = await browser.refreshSnapshot();
    if (!snapshotIncludes(snapshot, '조직 관리')) {
      throw new Error('조직 관리 메뉴 검증 실패');
    }
    return;
  }

  if (
    expectedResult.includes('조직 관리 화면으로 이동한다') ||
    expectedResult.includes('/users') ||
    expectedResult.includes('사용자 관리 화면이 표시된다') ||
    expectedResult.includes('사용자 목록')
  ) {
    const url = await browser.currentUrl();
    const snapshot = await browser.refreshSnapshot();
    if (!url.includes('/users') || !snapshotIncludes(snapshot, '사용자 목록')) {
      throw new Error('조직 관리(사용자 목록) 화면 검증 실패');
    }
    if (expectedResult.includes('+ 추가') && !snapshotIncludes(snapshot, '추가')) {
      throw new Error('사용자 목록 추가 버튼 검증 실패');
    }
    return;
  }

  if (expectedResult.includes('새로 생성된 사용자')) {
    if (!(await browser.verifyTextVisible(testData.test_users.B.id))) {
      throw new Error('새로 생성된 사용자를 찾지 못했습니다');
    }
    return;
  }

  if (
    expectedResult.includes('로그인 처리가 진행된다') ||
    expectedResult.includes('등록 처리가 진행된다')
  ) {
    return;
  }

  throw new Error(`Expected Result에 맞는 검증 분기가 없습니다: ${expectedResult}`);
}

/**
 * CSV Step을 규칙 기반으로 MCP 도구 호출에 매핑합니다.
 * 미지원 Step은 LLM 모드 사용을 권장합니다.
 */
export async function runStepWithRules(browser, step, expectedResult, testData) {
  if (step.includes('웹 브라우저에서') && step.includes('접속')) {
    const url = step.includes('/login') ? `${testData.domain.replace(/\/$/, '')}/login` : testData.domain;
    await browser.navigate(url);
  } else if (step.includes('로그인 화면') && step.includes('아이디') && step.includes('입력')) {
    await browser.typeIntoNthTextbox(testData.test_users.A.id, 0);
  } else if (step.includes('로그인 화면') && step.includes('비밀번호') && step.includes('입력')) {
    await browser.typeIntoNthTextbox(testData.test_users.A.password, 1);
  } else if (step.includes('[로그인]') && step.includes('클릭')) {
    await browser.clickByName('로그인');
    await browser.wait(2000);
  } else if (step.includes('로그인 완료 후') && step.includes('대기')) {
    await browser.wait(2000);
  } else if (step.includes('로그인 성공 여부 확인')) {
    // 검증만 수행
  } else if (step.includes('사용자 관리 화면으로 이동')) {
    await browser.openOrganizationManagement(testData);
  } else if (step.includes('톱니바퀴') && step.includes('찾기')) {
    await browser.ensureLoggedIn(testData);
  } else if (step.includes('톱니바퀴') && step.includes('클릭')) {
    await browser.ensureLoggedIn(testData);
    await browser.clickSettingsGear();
    await browser.wait(400);
  } else if (step.includes('조직 관리') && step.includes('찾기')) {
    const snapshot = await browser.refreshSnapshot();
    if (!snapshotIncludes(snapshot, '조직 관리')) {
      throw new Error('조직 관리 메뉴를 찾을 수 없습니다');
    }
  } else if (step.includes('조직 관리') && step.includes('클릭')) {
    await browser.clickByName('조직 관리');
    await browser.wait(1500);
  } else if (
    step.includes('사용자 목록 화면 로드 확인') ||
    step.includes('사용자 목록 화면 요소 확인') ||
    step.includes('유효성 검사 결과 확인')
  ) {
    // 검증만 수행
  } else if ((step.includes('+ 추가') || step.includes('사용자 등록')) && step.includes('버튼')) {
    await browser.clickUserListAdd();
  } else if (step.includes('모든 필수 입력 필드를 비워둔 상태로')) {
    await browser.clearUserAddRequiredFields();
  } else if (step.includes('이름') && step.includes('필드') && step.includes('입력')) {
    let value = testData.test_users.B.name;
    if (step.includes('(1자)')) value = testData.invalid_test_data.wrong_names.wrong_name_1;
    if (step.includes('(숫자 포함)')) value = testData.invalid_test_data.wrong_names.wrong_name_2;
    if (step.includes('(특수문자 포함)')) value = testData.invalid_test_data.wrong_names.wrong_name_3;
    await browser.fillUserAddField('사용자 이름을 입력하세요.', value);
  } else if (step.includes('아이디') && step.includes('필드') && step.includes('입력')) {
    let value = testData.test_users.B.id;
    if (step.includes('(대문자 포함)')) {
      value = testData.invalid_test_data.wrong_ids.wrong_id_2;
    } else if (step.includes('(특수문자 포함)')) {
      value = testData.invalid_test_data.wrong_ids.wrong_id_3;
    } else if (step.includes('(3자 미만)')) {
      value = testData.invalid_test_data.wrong_ids.wrong_id_1;
    }
    await browser.fillUserAddField('아이디를 입력하세요.', value);
  } else if (step.includes('중복확인')) {
    await browser.clickDuplicateCheck();
  } else if (step.includes('비밀번호 확인') && step.includes('필드') && step.includes('입력')) {
    const value = step.includes(testData.test_users.B.initial_password)
      ? testData.test_users.B.initial_password
      : testData.test_users.B.password;
    await browser.fillUserAddField('비밀번호를 입력하세요.', value, 1);
  } else if (step.includes('비밀번호') && step.includes('필드') && step.includes('입력')) {
    const value = step.includes(testData.test_users.B.initial_password)
      ? testData.test_users.B.initial_password
      : testData.test_users.B.password;
    await browser.fillUserAddField('비밀번호를 입력하세요.', value, 0);
  } else if (step.includes('소속 조직') && step.includes('선택')) {
    await browser.selectComboboxByPlaceholder('소속 조직을 선택해주세요.', null);
  } else if (step.includes('역할') && step.includes('선택')) {
    await browser.selectComboboxByPlaceholder('역할을 선택해주세요.', 'VIEWER');
  } else if (step.includes('[저장]') && step.includes('상태 확인')) {
    // 검증만 수행
  } else if ((step.includes('저장') || step.includes('등록하기')) && step.includes('클릭')) {
    await browser.clickByName('저장');
    await browser.wait(1500);
  } else if (step.includes('사용자 등록 성공 확인')) {
    // 검증만 수행
  } else if (step.includes('새로 생성된 사용자 확인')) {
    await browser.searchUserById(testData.test_users.B.id);
  } else if (step.includes('로그인 성공 여부 확인')) {
    // already handled
  } else {
    throw new Error(
      `규칙 모드에서 지원하지 않는 Step입니다. --mode llm 으로 실행하세요.\nStep: ${step}`
    );
  }

  await verifyExpected(browser, step, expectedResult, testData);
}

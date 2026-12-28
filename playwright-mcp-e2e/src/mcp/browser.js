import {
  findPlaceholderRef,
  findRef,
  findRefAfter,
  findTextboxRefs,
  pageUrl,
  snapshotIncludes,
} from './snapshot.js';
import { getLoginUrl } from '../scenario/placeholders.js';

export class McpBrowser {
  constructor(mcpClient) {
    this.mcp = mcpClient;
  }

  async navigate(url) {
    await this.mcp.callTool('browser_navigate', { url });
    await this.wait(500);
  }

  async wait(ms) {
    await this.mcp.callTool('browser_wait_for', { time: ms / 1000 });
  }

  async refreshSnapshot() {
    return this.mcp.snapshot();
  }

  async clickTarget(target, element) {
    if (!target) throw new Error(`요소를 찾을 수 없습니다: "${element}"`);
    await this.mcp.callTool('browser_click', { target, element });
    await this.wait(300);
  }

  async clickByName(name) {
    const snapshot = await this.refreshSnapshot();
    const ref = findRef(snapshot, { name });
    await this.clickTarget(ref, name);
  }

  async typeTarget(target, text, element) {
    if (!target) throw new Error(`입력 필드를 찾을 수 없습니다: "${element}"`);
    await this.mcp.callTool('browser_type', { target, text, element });
  }

  async typeIntoNthTextbox(text, index = 0) {
    const snapshot = await this.refreshSnapshot();
    const refs = findTextboxRefs(snapshot);
    await this.typeTarget(refs[index], text, `textbox-${index}`);
  }

  async typeIntoFirstTextbox(text) {
    await this.typeIntoNthTextbox(text, 0);
  }

  async typeIntoNthPassword(text, index = 0) {
    await this.typeIntoNthTextbox(text, index === 0 ? 1 : index + 1);
  }

  async typeIntoPlaceholder(placeholder, text, index = 0) {
    const snapshot = await this.refreshSnapshot();
    const ref = findPlaceholderRef(snapshot, placeholder, index);
    await this.typeTarget(ref, text, placeholder);
  }

  async pressKey(key) {
    await this.mcp.callTool('browser_press_key', { key });
    await this.wait(200);
  }

  async evaluate(fn) {
    const { text } = await this.mcp.callTool('browser_evaluate', { function: fn });
    return text;
  }

  async verifyTextVisible(text) {
    try {
      // MCP는 검증 실패를 예외가 아니라 isError로 돌려준다
      const { result } = await this.mcp.callTool('browser_verify_text_visible', { text });
      if (!result.isError) return true;
    } catch {
      // 아래 스냅샷으로 다시 확인
    }
    const snapshot = await this.refreshSnapshot();
    return snapshotIncludes(snapshot, text);
  }

  async currentUrl() {
    return pageUrl(await this.refreshSnapshot());
  }

  async login(testData) {
    await this.navigate(getLoginUrl(testData));
    await this.wait(800);
    await this.typeIntoNthTextbox(testData.test_users.A.id, 0);
    await this.typeIntoNthTextbox(testData.test_users.A.password, 1);
    await this.clickByName('로그인');
    await this.wait(2500);
  }

  async ensureLoggedIn(testData) {
    const url = await this.currentUrl();
    if (url.includes('/dashboard') || url.includes('/users')) return;
    await this.login(testData);
  }

  async clickSettingsGear() {
    const snapshot = await this.refreshSnapshot();
    const lines = snapshot.split('\n');
    const navIdx = lines.findIndex((line) => line.includes('글로벌 네비게이션'));
    let lastButton = null;
    for (let i = navIdx + 1; i < lines.length; i++) {
      if (lines[i].includes('heading')) break;
      if (lines[i].includes('button')) lastButton = lines[i];
    }
    await this.clickTarget(lastButton?.match(/\[ref=([^\]]+)\]/)?.[1], '설정');
  }

  async openOrganizationManagement(testData) {
    await this.ensureLoggedIn(testData);
    const url = await this.currentUrl();
    if (url.includes('/users')) return;
    await this.clickSettingsGear();
    await this.wait(500);
    await this.clickByName('조직 관리');
    await this.wait(1500);
  }

  async clickUserListAdd() {
    const snapshot = await this.refreshSnapshot();
    if (snapshotIncludes(snapshot, '사용자 추가')) return;
    const ref = findRefAfter(
      snapshot,
      '사용자 목록',
      (line, next) => line.includes('button') && (line.includes('추가') || next.includes('추가'))
    );
    await this.clickTarget(ref, '사용자 목록 추가');
    await this.wait(600);
  }

  async fillUserAddField(placeholder, text, index = 0) {
    await this.typeIntoPlaceholder(placeholder, text, index);
    await this.pressKey('Tab');
  }

  async clearUserAddRequiredFields() {
    const fields = [
      ['사용자 이름을 입력하세요.', 'ab', 0],
      ['아이디를 입력하세요.', 'abcd', 0],
      ['비밀번호를 입력하세요.', 'abcdefgh', 0],
      ['비밀번호를 입력하세요.', 'abcdefgh', 1],
    ];
    for (const [placeholder, value, index] of fields) {
      await this.typeIntoPlaceholder(placeholder, value, index);
      await this.typeIntoPlaceholder(placeholder, '', index);
      await this.pressKey('Tab');
    }
  }

  async clickDuplicateCheck() {
    await this.clickByName('중복확인');
    await this.wait(800);
  }

  async selectComboboxByPlaceholder(placeholder, optionName) {
    const snapshot = await this.refreshSnapshot();
    const lines = snapshot.split('\n');
    const placeholderIdx = lines.findIndex((line) => line.includes(placeholder));
    let target = null;
    for (let i = placeholderIdx; i < lines.length; i++) {
      if (lines[i].includes('combobox')) {
        target = lines[i].match(/\[ref=([^\]]+)\]/)?.[1];
        break;
      }
    }
    await this.clickTarget(target, placeholder);
    await this.wait(400);
    if (optionName) {
      await this.clickByName(optionName);
    } else {
      const optionSnapshot = await this.refreshSnapshot();
      const optionLine = optionSnapshot.split('\n').find((line) => line.includes('option'));
      await this.clickTarget(optionLine?.match(/\[ref=([^\]]+)\]/)?.[1], 'first-option');
    }
    await this.wait(300);
  }

  async searchUserById(userId) {
    const snapshot = await this.refreshSnapshot();
    const searchType = snapshot
      .split('\n')
      .find((line) => line.includes('combobox') && (line.includes('이름') || line.includes('아이디')));
    await this.clickTarget(searchType?.match(/\[ref=([^\]]+)\]/)?.[1], '검색 유형');
    await this.wait(300);
    await this.clickByName('아이디');
    await this.typeIntoPlaceholder('사용자 검색', userId);
    await this.pressKey('Enter');
    await this.wait(800);
  }

  async isButtonDisabled(name) {
    const snapshot = await this.refreshSnapshot();
    const lines = snapshot.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const haystack = `${lines[i]} ${lines[i + 1] || ''}`;
      if (lines[i].includes('button') && haystack.includes(name)) {
        return haystack.includes('[disabled]') || haystack.includes('disabled');
      }
    }
    return false;
  }
}

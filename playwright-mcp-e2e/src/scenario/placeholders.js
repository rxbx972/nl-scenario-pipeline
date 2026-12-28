/** 오타가 있으면 검증이 빠지지 않도록 실패시킨다 */
export function replacePlaceholders(text, testData) {
  if (!text) return text;

  return text.replace(/{([\w.]+)}/g, (placeholder, keyPath) => {
    const value = keyPath.split('.').reduce((data, key) => data?.[key], testData);
    if (typeof value !== 'string') {
      throw new Error(`알 수 없는 플레이스홀더입니다: ${placeholder}`);
    }
    return value;
  });
}

export function getLoginUrl(testData) {
  const base = testData.domain.replace(/\/$/, '');
  return `${base}/login`;
}

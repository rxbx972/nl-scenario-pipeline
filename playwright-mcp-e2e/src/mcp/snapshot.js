/** Playwright MCP 스냅샷 텍스트에서 ref 추출 */

export function extractToolText(result) {
  if (!result?.content) return '';
  return result.content
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('\n');
}

export function extractRef(line) {
  return line?.match(/\[ref=([^\]]+)\]/)?.[1] || null;
}

export function snapshotLines(snapshot) {
  return snapshot.split('\n');
}

export function findRef(snapshot, { name, role } = {}) {
  const lines = snapshotLines(snapshot);
  const preferred = [];
  const fallback = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const next = lines[i + 1] || '';
    const sameLine = !name || line.includes(name);
    const childLine = Boolean(name) && extractRef(line) && next.includes(name) && !extractRef(next);
    if (name && !sameLine && !childLine) continue;
    if (role && !`${line} ${next}`.toLowerCase().includes(role.toLowerCase())) continue;
    const ref = extractRef(line);
    if (!ref) continue;
    if (/button|menuitem|option|tab|link/.test(line)) preferred.push(ref);
    else fallback.push(ref);
  }

  return preferred[0] || fallback[0] || null;
}

export function findRefs(snapshot, name) {
  const refs = [];
  for (const line of snapshotLines(snapshot)) {
    if (!line.includes(name)) continue;
    const ref = extractRef(line);
    if (ref) refs.push(ref);
  }
  return refs;
}

export function findRefAfter(snapshot, marker, predicate) {
  const lines = snapshotLines(snapshot);
  const start = lines.findIndex((line) => line.includes(marker));
  if (start < 0) return null;

  for (let i = start + 1; i < lines.length; i++) {
    if (!predicate(lines[i], lines[i + 1] || '')) continue;
    const ref = extractRef(lines[i]);
    if (ref) return ref;
  }
  return null;
}

export function findTextboxRefs(snapshot) {
  return snapshotLines(snapshot)
    .filter((line) => line.includes('textbox') && !line.includes('aria-hidden'))
    .map(extractRef)
    .filter(Boolean);
}

export function findPlaceholderRef(snapshot, placeholder, index = 0) {
  const matches = snapshotLines(snapshot).filter(
    (line) => line.includes('textbox') && line.includes(placeholder)
  );
  return extractRef(matches[index] || '');
}

export function pageUrl(snapshot) {
  const line = snapshotLines(snapshot).find((item) => item.includes('Page URL:'));
  return line ? line.split('Page URL:')[1].trim() : '';
}

export function snapshotIncludes(snapshot, text) {
  return snapshot.includes(text);
}

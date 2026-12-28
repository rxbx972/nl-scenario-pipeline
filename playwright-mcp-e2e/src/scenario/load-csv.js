import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CSV_PATH = path.join(__dirname, '../../../test-data/users-test-scenarios.csv');

/** 간단한 CSV 파서 (따옴표 필드 지원) */
function parseCsvLine(line) {
  const values = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      values.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  values.push(current);
  return values;
}

export function loadScenarios() {
  const content = fs.readFileSync(CSV_PATH, 'utf8');
  const lines = content.split('\n').filter((l) => l.trim());
  const headers = parseCsvLine(lines[0]).map((h) => h.trim());

  const scenarios = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    const row = {};
    headers.forEach((header, index) => {
      row[header] = (values[index] || '').trim();
    });
    scenarios.push(row);
  }
  return scenarios;
}

/** 시나리오 행을 찾는다. 행이나 검증 단계가 빠졌으면 조용히 통과하지 않도록 실패시킨다. */
export function filterByScenarioId(scenarios, scenarioId) {
  const steps = scenarios
    .filter((row) => row['Scenario Id'] === scenarioId)
    .sort((a, b) => Number(a['Step Id']) - Number(b['Step Id']));

  if (steps.length === 0) {
    throw new Error(`시나리오를 찾을 수 없습니다: ${scenarioId}`);
  }

  steps.forEach((row, index) => {
    if (Number(row['Step Id']) !== index + 1) {
      throw new Error(`${scenarioId}의 Step Id가 1부터 이어지지 않습니다: ${index + 1}번 자리에 ${row['Step Id']}`);
    }
  });

  const isValidationScenario = scenarioId.startsWith('users_02_');
  if (isValidationScenario && !steps.some((row) => row['Expected Result'].includes('유효성 검사 오류'))) {
    throw new Error(`${scenarioId}에 유효성 검사 메시지를 확인하는 단계가 없습니다`);
  }

  return steps;
}

export function listScenarioIds(scenarios) {
  return [...new Set(scenarios.map((s) => s['Scenario Id']))];
}

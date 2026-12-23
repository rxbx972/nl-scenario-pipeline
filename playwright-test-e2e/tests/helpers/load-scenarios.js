const fs = require('fs');
const path = require('path');

const CSV_PATH = path.join(__dirname, '../../../test-data/users-test-scenarios.csv');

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

function loadScenarios() {
  const csvContent = fs.readFileSync(CSV_PATH, 'utf8');
  const lines = csvContent.split('\n').filter((line) => line.trim());
  const headers = parseCsvLine(lines[0]).map((header) => header.trim());
  const scenarios = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    const scenario = {};
    headers.forEach((header, index) => {
      scenario[header] = values[index] ? values[index].trim() : '';
    });
    scenarios.push(scenario);
  }

  return scenarios;
}

module.exports = {
  loadScenarios,
  parseCsvLine,
  CSV_PATH,
};

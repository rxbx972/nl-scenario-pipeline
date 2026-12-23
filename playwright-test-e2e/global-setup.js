const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

function readEnvValue(envText, key) {
  const match = envText.match(new RegExp(`^${key}=(.*)$`, 'm'));
  return match ? match[1].trim() : '';
}

module.exports = async () => {
  const scriptPath = path.join(__dirname, 'scripts/generate_unique_id.py');
  execSync(`python3 "${scriptPath}"`, { encoding: 'utf8', stdio: 'inherit' });

  const envPath = path.join(__dirname, '.env');
  const envText = fs.readFileSync(envPath, 'utf8');
  const userBId = readEnvValue(envText, 'TEST_USER_B_ID');

  if (!userBId) {
    throw new Error('globalSetup 이후에도 TEST_USER_B_ID가 비어 있습니다.');
  }

  process.env.TEST_USER_B_ID = userBId;
};

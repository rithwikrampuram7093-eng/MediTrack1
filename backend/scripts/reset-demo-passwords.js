require('dotenv').config({ path: require('path').resolve(__dirname, '..', '..', '.env') });
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const mongoose = require('mongoose');
const { connectDatabase } = require('../config/db');
const { User } = require('../models');

function getTarget(uri) {
  let parsed;
  try { parsed = new URL(uri); } catch { throw new Error('MONGO_URI is missing or invalid.'); }
  if (!['mongodb:', 'mongodb+srv:'].includes(parsed.protocol)) throw new Error('MONGO_URI must use mongodb:// or mongodb+srv://.');
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, '').split('/')[0] || '');
  if (!database) throw new Error('MONGO_URI must include an explicit database name.');
  return database;
}

async function main() {
  const database = getTarget(process.env.MONGO_URI);
  if (!/(?:_demo|_test)$/i.test(database) || /production|(^|[_-])prod([_-]|$)|(^|[_-])live([_-]|$)/i.test(database)) {
    throw new Error('Demo password reset is restricted to approved _demo and _test databases.');
  }
  const confirmation = process.argv.find(argument => argument.startsWith('--confirm-target='))?.slice('--confirm-target='.length);
  if (confirmation !== database) throw new Error(`Explicit confirmation is required. Run: npm run reset-demo-passwords -- --confirm-target=${database}`);
  await connectDatabase();
  const users = await User.find({ demoKey: /^meditrack:demo:v1:/ }).sort({ role: 1, email: 1 });
  if (!users.length) throw new Error('No demo accounts were found. Run npm run seed-demo first.');
  const rows = [];
  for (const user of users) {
    const password = crypto.randomBytes(30).toString('base64url');
    user.password = password;
    await user.save();
    rows.push({ role: user.role, name: user.name, email: user.email, password });
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const reportDirectory = path.resolve(__dirname, '..', '..', '.local');
  await fs.mkdir(reportDirectory, { recursive: true });
  const report = path.join(reportDirectory, `demo-credentials-${stamp}.txt`);
  const contents = [
    'MediTrack demo account credentials',
    'Local-only secret report. Do not share or commit this file.',
    `Created: ${new Date().toISOString()}`,
    '',
    ...rows.map(row => `${row.role}\t${row.name}\t${row.email}\t${row.password}`)
  ].join('\n');
  await fs.writeFile(report, contents, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  console.log(`Reset ${rows.length} demo account passwords.`);
  console.log(`Local credentials report: ${report}`);
}

main()
  .catch(error => { console.error(`Demo password reset stopped: ${error.message}`); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());

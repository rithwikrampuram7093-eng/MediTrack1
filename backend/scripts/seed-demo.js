require('dotenv').config({ path: require('path').resolve(__dirname, '..', '..', '.env') });
const mongoose = require('mongoose');
const { connectDatabase } = require('../config/db');
const { seedDemo } = require('../services/demoSeeder');

function identifyTarget(uri) {
  let parsed;
  try { parsed = new URL(uri); } catch { throw new Error('MONGO_URI is missing or invalid in the backend .env file.'); }
  if (!['mongodb:', 'mongodb+srv:'].includes(parsed.protocol)) throw new Error('MONGO_URI must use mongodb:// or mongodb+srv://.');
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, '').split('/')[0] || '');
  if (!database) throw new Error('MONGO_URI must include an explicit database name.');
  return { database, host: `${parsed.hostname}${parsed.port ? `:${parsed.port}` : ''}` };
}

function validateTarget(target, confirmation) {
  if (/production|(^|[_-])prod([_-]|$)|(^|[_-])live([_-]|$)/i.test(target.database)) throw new Error('Production and live database names are not permitted for demo seeding.');
  if (!/(?:_demo|_test)$/i.test(target.database)) throw new Error('The database name must end in _demo or _test.');
  if (!confirmation || confirmation !== target.database) throw new Error(`Explicit confirmation is required. Run: npm run seed-demo -- --confirm-target=${target.database}`);
}

async function main() {
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error('MONGO_URI is required in the backend .env file.');
  const target = identifyTarget(uri);
  console.log(`Selected MongoDB target: database=${target.database}; host=${target.host}`);
  const confirmations = process.argv.slice(2).filter(arg => arg.startsWith('--confirm-target=')).map(arg => arg.slice('--confirm-target='.length));
  const confirmation = confirmations.length === 1 ? confirmations[0] : undefined;
  validateTarget(target, confirmation);
  try { await connectDatabase(uri); }
  catch { throw new Error('MongoDB connection failed. Check the Atlas URL, network access, and IP allowlist; connection details were not printed.'); }
  try {
    const summary = await seedDemo({ mongoose });
    console.log('Verified demo collection counts:');
    for (const [collection, count] of Object.entries(summary.summary)) console.log(`  ${collection}: ${count}`);
    console.log(`New demo accounts: ${summary.createdAccounts}`);
    if (summary.credentialsReport) console.log(`Local credentials report: ${summary.credentialsReport}`);
    else console.log('No new accounts were created; existing demo passwords were left unchanged.');
  } finally { await mongoose.disconnect(); }
}

if (require.main === module) main().catch(async error => {
  console.error(`Demo seeding stopped: ${error.message}`);
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
});

module.exports = { identifyTarget, validateTarget, main };

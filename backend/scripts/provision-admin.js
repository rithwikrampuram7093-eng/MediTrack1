require('dotenv').config({ path: require('path').resolve(__dirname, '..', '..', '.env') });
const mongoose = require('mongoose');
const { connectDatabase } = require('../config/db');
const { User } = require('../models');
async function main() {
  const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_NAME || !ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12) throw new Error('Set ADMIN_NAME, ADMIN_EMAIL and a 12+ character ADMIN_PASSWORD in .env before provisioning.');
  await connectDatabase();
  const exists = await User.exists({ role: 'Admin' });
  if (exists) throw new Error('An administrator already exists. Refusing to create a duplicate.');
  await User.create({ name: ADMIN_NAME, email: ADMIN_EMAIL, password: ADMIN_PASSWORD, role: 'Admin' });
  console.log('Initial administrator provisioned.');
}
main().catch(error => { console.error(`Admin provisioning failed: ${error.message}`); process.exitCode = 1; }).finally(() => mongoose.disconnect());

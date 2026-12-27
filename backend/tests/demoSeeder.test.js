const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const models = require('../models');
const { app } = require('../server');
const { seedDemo, verifyDemo } = require('../services/demoSeeder');

jest.setTimeout(180000);
describe('MongoDB demo seeder on an isolated disposable replica set', () => {
  let replica;
  let reportDirectory;
  let firstResult;
  let admin;
  let patient;
  let demoPassword;

  beforeAll(async () => {
    let systemBinary;
    let systemBinaryVersion;
    try {
      const locate = process.platform === 'win32' ? 'where.exe' : 'which';
      systemBinary = execFileSync(locate, ['mongod'], { encoding: 'utf8' }).split(/\r?\n/)[0].trim();
      systemBinaryVersion = execFileSync(systemBinary, ['--version'], { encoding: 'utf8' }).match(/db version v([^\s]+)/)?.[1];
    } catch { systemBinary = undefined; }
    replica = await MongoMemoryReplSet.create({
      ...(systemBinary ? { binary: { systemBinary, ...(systemBinaryVersion ? { version: systemBinaryVersion } : {}) } } : { binary: { version: '8.0.14', downloadDir: path.join(os.tmpdir(), 'meditrack-test-mongodb-binaries') } }),
      instanceOpts: [{ launchTimeout: 120000 }],
      replSet: { count: 1 }
    });
    const uri = replica.getUri('meditrack_test');
    await mongoose.connect(uri, { runtimeAdapters: { os } });
    await Promise.all(Object.values(models).map(Model => Model.init()));
    process.env.JWT_SECRET = 'disposable-test-secret-credential-is-not-production';
    reportDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'meditrack-seed-test-'));
    firstResult = await seedDemo({ mongoose, modelSet: models, reportDirectory });
    admin = await models.User.findOne({ email: 'admin@meditrack.test' });
    patient = await models.User.findOne({ email: 'patient01@meditrack.test' });
    const report = await fs.readFile(firstResult.credentialsReport, 'utf8');
    demoPassword = report.split('\n').find(line => line.startsWith('Patient\tAarav Mehta\t'))?.split('\t')[3];
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (replica) await replica.stop();
    if (reportDirectory) await fs.rm(reportDirectory, { recursive: true, force: true });
  });

  test('creates all required documents with linked profiles and deterministic identifiers', async () => {
    expect(firstResult.summary).toEqual({ users: 15, patients: 8, doctors: 5, receptionists: 1, departments: 5, appointments: 16, medicalRecords: 16, prescriptions: 8, reports: 8, activityLogs: 82 });
    expect(firstResult.createdAccounts).toBe(15);
    expect(demoPassword).toBeTruthy();
    expect(await models.User.countDocuments({ role: 'Patient', demoKey: /^meditrack:demo:v1:users:patient-/ })).toBe(8);
    expect(await models.Patient.countDocuments({ demoKey: /^meditrack:demo:v1:patients:patient-/ })).toBe(8);
    expect(await models.Doctor.countDocuments({ demoKey: /^meditrack:demo:v1:doctors:doctor-/ })).toBe(5);
    expect(await models.Department.countDocuments({ demoKey: /^meditrack:demo:v1:departments:/ })).toBe(5);
  });

  test('rerunning does not add duplicate documents or change any existing password hash', async () => {
    const beforeHash = (await models.User.findById(patient._id).select('+password')).password;
    const result = await seedDemo({ mongoose, modelSet: models, reportDirectory });
    const afterHash = (await models.User.findById(patient._id).select('+password')).password;
    expect(result.createdAccounts).toBe(0);
    expect(result.credentialsReport).toBeNull();
    expect(afterHash).toBe(beforeHash);
    expect(await models.Patient.countDocuments({ demoKey: /^meditrack:demo:v1:patients:/ })).toBe(8);
    expect(await models.Appointment.countDocuments({ demoKey: /^meditrack:demo:v1:appointments:/ })).toBe(16);
    expect(await models.ActivityLog.countDocuments({ demoKey: /^meditrack:demo:v1:activitylogs:/ })).toBe(82);
  });

  test('verifies Mongo relationships and retrieves all demo collections through Express APIs', async () => {
    const expected = { users: 15, patients: 8, doctors: 5, receptionists: 1, departments: 5, appointments: 16, records: 16, prescriptions: 8, reports: 8, activities: 82 };
    await expect(verifyDemo({ modelSet: models, expected })).resolves.toEqual(expected);
    const adminToken = jwt.sign({ sub: admin.id }, process.env.JWT_SECRET, { expiresIn: '5m' });
    for (const endpoint of ['/api/patients', '/api/doctors', '/api/departments', '/api/appointments', '/api/medical-records', '/api/prescriptions', '/api/reports', '/api/activity-logs']) {
      const response = await request(app).get(endpoint).query({ limit: 100 }).set('Cookie', `meditrack=${adminToken}`);
      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.items.length).toBeGreaterThan(0);
      expect(JSON.stringify(response.body)).not.toContain('password');
      if (endpoint === '/api/patients') expect(response.body.data.items).toHaveLength(8);
    }
    const analytics = await request(app).get('/api/analytics/overview?days=30').set('Cookie', `meditrack=${adminToken}`);
    expect(analytics.body.data.patients).toBe(8);
    const dashboard = await request(app).get('/api/analytics/dashboard?preset=all').set('Cookie', `meditrack=${adminToken}`);
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.data.overview.totalPatients).toBe(8);
    expect(dashboard.body.data.overview.totalDepartments).toBe(5);
    expect(dashboard.body.data.deptAnalytics).toHaveLength(5);
    expect(dashboard.body.data.doctorAnalytics).toHaveLength(5);
    expect(dashboard.body.data.patientAnalytics.topVisitors).toHaveLength(8);
    expect(dashboard.body.data.activity.activities.length).toBeGreaterThan(0);
    const accountProfile = await request(app).patch('/api/auth/me')
      .set('Cookie', `meditrack=${adminToken}`)
      .send({ name: 'Demo Administrator', email: 'admin@meditrack.test' });
    expect(accountProfile.status).toBe(200);
    expect(accountProfile.body.data.user.role).toBe('Admin');
    const passwordCheck = await request(app).patch('/api/auth/password')
      .set('Cookie', `meditrack=${adminToken}`)
      .send({ currentPassword: 'incorrect-password', newPassword: 'ValidPassword123' });
    expect(passwordCheck.status).toBe(401);
    const login = await request(app).post('/api/auth/login').send({ email: patient.email, password: demoPassword });
    expect(login.status).toBe(200);
    expect(login.body.data.token).toEqual(expect.any(String));
    expect(login.body.data.user.password).toBeUndefined();
    const patientCookie = login.headers['set-cookie'][0].split(';')[0];
    const profile = await request(app).get('/api/patient-portal/profile').set('Cookie', patientCookie);
    expect(profile.status).toBe(200);
    expect(profile.body.data.user.email).toBe('patient01@meditrack.test');
    expect(profile.body.data.user.password).toBeUndefined();
    const portalOverview = await request(app).get('/api/patient-portal/overview').set('Cookie', patientCookie);
    expect(portalOverview.status).toBe(200);
    expect(portalOverview.body.data.patient.patientName).toBe('Aarav Mehta');
    expect(portalOverview.body.data.summary.totalVisits).toBeGreaterThan(0);
    expect(portalOverview.body.data.recentVisits.length).toBeGreaterThan(0);
    for (const endpoint of ['/api/patient-portal/history', '/api/patient-portal/prescriptions', '/api/patient-portal/reports', '/api/patient-portal/appointments']) {
      const response = await request(app).get(endpoint).set('Cookie', patientCookie);
      expect(response.status).toBe(200);
      expect(response.body.data.length).toBeGreaterThan(0);
    }
    const profileUpdate = await request(app).patch('/api/patient-portal/profile').set('Cookie', patientCookie).send({
      phone: '+1-555-0101',
      email: 'patient01@meditrack.test',
      address: '14 Oak Street',
      emergencyContact: { name: '', relationship: '', phone: '' }
    });
    expect(profileUpdate.status).toBe(200);
    expect(profileUpdate.body.data.patient.patientName).toBe('Aarav Mehta');
    const otherPatient = await models.Patient.findOne({ patientId: 'MT-DEMO-P-002' });
    const otherRecord = await models.MedicalRecord.findOne({ patient: otherPatient._id });
    const privateResponse = await request(app).get(`/api/patient-portal/history/${otherRecord._id}`).set('Cookie', patientCookie);
    expect(privateResponse.status).toBe(404);
  });
});

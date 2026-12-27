const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Types } = require('mongoose');
const models = require('../models');

const PREFIX = 'meditrack:demo:v1:';
const patientSeed = [
  { name: 'Aarav Mehta', email: 'patient01@meditrack.test', phone: '+1-555-0101', dateOfBirth: '1989-04-12', gender: 'Male', address: '14 Oak Street', bloodGroup: 'O+', allergies: ['Penicillin'], existingConditions: ['Seasonal allergies'] },
  { name: 'Maya Thompson', email: 'patient02@meditrack.test', phone: '+1-555-0102', dateOfBirth: '1994-09-23', gender: 'Female', address: '22 Lake Avenue', bloodGroup: 'A+', allergies: [], existingConditions: ['Asthma'] },
  { name: 'Noah Williams', email: 'patient03@meditrack.test', phone: '+1-555-0103', dateOfBirth: '1978-01-08', gender: 'Male', address: '8 Cedar Road', bloodGroup: 'B+', allergies: ['Latex'], existingConditions: ['Hypertension'] },
  { name: 'Isabella Garcia', email: 'patient04@meditrack.test', phone: '+1-555-0104', dateOfBirth: '2001-06-17', gender: 'Female', address: '31 Hill Drive', bloodGroup: 'AB+', allergies: [], existingConditions: [] },
  { name: 'Ethan Patel', email: 'patient05@meditrack.test', phone: '+1-555-0105', dateOfBirth: '1968-11-02', gender: 'Male', address: '5 Willow Lane', bloodGroup: 'O-', allergies: ['Sulfa'], existingConditions: ['Type 2 diabetes'] },
  { name: 'Sophia Chen', email: 'patient06@meditrack.test', phone: '+1-555-0106', dateOfBirth: '1983-03-29', gender: 'Female', address: '19 Pine Court', bloodGroup: 'A-', allergies: [], existingConditions: ['Migraine'] },
  { name: 'Lucas Brown', email: 'patient07@meditrack.test', phone: '+1-555-0107', dateOfBirth: '1998-12-14', gender: 'Male', address: '42 Birch Way', bloodGroup: 'B-', allergies: [], existingConditions: [] },
  { name: 'Amara Johnson', email: 'patient08@meditrack.test', phone: '+1-555-0108', dateOfBirth: '1973-07-05', gender: 'Female', address: '27 Maple Crescent', bloodGroup: 'AB-', allergies: ['Ibuprofen'], existingConditions: ['Hypothyroidism'] }
];
const departmentSeed = [
  { name: 'Primary Care', code: 'DEMO-PC', description: 'General health and preventive care.' },
  { name: 'Cardiology', code: 'DEMO-CARD', description: 'Heart and cardiovascular care.' },
  { name: 'Dermatology', code: 'DEMO-DERM', description: 'Skin, hair, and nail care.' },
  { name: 'Pediatrics', code: 'DEMO-PEDS', description: 'Healthcare for children and adolescents.' },
  { name: 'Orthopedics', code: 'DEMO-ORTH', description: 'Musculoskeletal health and treatment.' }
];
const doctorSeed = [
  { name: 'Dr. Elena Rivera', email: 'doctor01@meditrack.test', phone: '+1-555-0201', specialization: 'Family Medicine', qualification: 'MD', experience: 12, department: 0 },
  { name: 'Dr. James Okafor', email: 'doctor02@meditrack.test', phone: '+1-555-0202', specialization: 'Cardiology', qualification: 'MD, FACC', experience: 15, department: 1 },
  { name: 'Dr. Priya Nair', email: 'doctor03@meditrack.test', phone: '+1-555-0203', specialization: 'Dermatology', qualification: 'MD, FAAD', experience: 9, department: 2 },
  { name: 'Dr. Samuel Reed', email: 'doctor04@meditrack.test', phone: '+1-555-0204', specialization: 'Pediatrics', qualification: 'MD, FAAP', experience: 11, department: 3 },
  { name: 'Dr. Hana Kim', email: 'doctor05@meditrack.test', phone: '+1-555-0205', specialization: 'Orthopedics', qualification: 'MD, FAAOS', experience: 13, department: 4 }
];
const historySeed = [
  [['Annual wellness visit', 'Routine preventive screening and health review.', 'Continue regular exercise and yearly follow-up.'], ['Seasonal allergy review', 'Intermittent nasal congestion during spring.', 'Allergen reduction and symptom diary.']],
  [['Asthma follow-up', 'Occasional wheezing after vigorous exercise.', 'Review inhaler technique and monitor triggers.'], ['Preventive health visit', 'No acute concerns reported.', 'Continue current care plan.']],
  [['Blood pressure review', 'Home readings above the recommended range.', 'Lifestyle review and follow-up blood pressure checks.'], ['Cardiovascular risk visit', 'Discussed family history and risk factors.', 'Continue monitoring and return for reassessment.']],
  [['Wellness consultation', 'Patient reports good general health.', 'Maintain preventive care schedule.'], ['Skin health review', 'Mild irritation after outdoor activity.', 'Use gentle skin care and avoid known irritants.']],
  [['Diabetes follow-up', 'Review of home glucose tracking and nutrition.', 'Continue monitoring and nutrition plan.'], ['Annual wellness visit', 'Preventive review with no urgent concerns.', 'Continue planned follow-up.']],
  [['Migraine consultation', 'Intermittent headaches with light sensitivity.', 'Track headache frequency and potential triggers.'], ['Preventive health visit', 'General health review completed.', 'Maintain sleep and hydration routine.']],
  [['Musculoskeletal assessment', 'Mild knee discomfort after running.', 'Reduce impact activity and return if symptoms persist.'], ['Annual wellness visit', 'No acute symptoms reported.', 'Continue routine preventive care.']],
  [['Thyroid follow-up', 'Review of ongoing thyroid care and symptoms.', 'Continue scheduled monitoring.'], ['Wellness consultation', 'Patient reports stable general health.', 'Maintain regular follow-up schedule.']]
];
const medicationSeed = [
  ['Cetirizine', '10 mg', 'Once daily as needed', '14 days', 'Take as directed by your clinician.'],
  ['Albuterol inhaler', '90 mcg', 'As needed', '30 days', 'Use according to the prescribed asthma plan.'],
  ['Amlodipine', '5 mg', 'Once daily', '30 days', 'Take at the same time each day.'],
  ['Hydrocortisone cream', '1%', 'Twice daily', '7 days', 'Apply a thin layer to the affected area.'],
  ['Metformin', '500 mg', 'Twice daily with meals', '30 days', 'Take with food as directed.'],
  ['Acetaminophen', '500 mg', 'As needed', '5 days', 'Follow package and clinician instructions.'],
  ['Topical menthol gel', '4%', 'As needed', '7 days', 'Apply externally; avoid broken skin.'],
  ['Levothyroxine', '50 mcg', 'Once daily', '30 days', 'Take consistently as directed by your clinician.']
];

function idFor(key) { return new Types.ObjectId(crypto.createHash('sha256').update(`${PREFIX}${key}`).digest('hex').slice(0, 24)); }
function keyFor(collection, key) { return `${PREFIX}${collection}:${key}`; }
function sameId(a, b) { return String(a) === String(b); }
function generatedPassword() { return crypto.randomBytes(30).toString('base64url'); }
function identityConflict(Model, key, details) { return new Error(`Existing ${Model.modelName} data conflicts with demo key ${key} (${details}). No changes were made.`); }

async function ensureDocument(Model, key, fields, { session, natural = [], compare = [] } = {}) {
  const demoKey = keyFor(Model.collection.collectionName, key);
  let existing = await Model.findOne({ demoKey }).select('+demoKey').session(session);
  if (existing) {
    for (const field of compare) {
      const expected = fields[field];
      const actual = existing.get(field);
      if (expected instanceof Date && actual instanceof Date) continue;
      if (Array.isArray(expected)) {
        const actualIds = (actual || []).map(value => String(value)).sort();
        const expectedIds = expected.map(value => String(value)).sort();
        if (actualIds.length !== expectedIds.length || actualIds.some((value, index) => value !== expectedIds[index])) throw identityConflict(Model, key, `relationship list ${field} differs`);
        continue;
      }
      if (expected && typeof expected === 'object' && expected._bsontype === 'ObjectId') {
        if (!sameId(expected, actual)) throw identityConflict(Model, key, `relationship ${field} differs`);
      } else if (String(actual ?? '') !== String(expected ?? '')) throw identityConflict(Model, key, `field ${field} differs`);
    }
    return { document: existing, created: false, key };
  }
  const id = idFor(`${Model.collection.collectionName}:${key}`);
  existing = await Model.findOne({ _id: id }).select('+demoKey').session(session);
  if (existing) throw identityConflict(Model, key, 'deterministic document ID is already occupied');
  for (const condition of natural) {
    const collision = await Model.findOne(condition).select('+demoKey').session(session);
    if (collision) throw identityConflict(Model, key, 'unique identifier is already used');
  }
  const [document] = await Model.create([{ _id: id, ...fields, demoKey }], { session });
  return { document, created: true, key };
}

function addDays(base, count) { const date = new Date(base); date.setUTCDate(date.getUTCDate() + count); date.setUTCHours(10, 0, 0, 0); return date; }
function prepareAccounts() {
  const passwordMap = new Map();
  const specs = [{ key: 'admin', name: 'Demo Administrator', email: 'admin@meditrack.test', phone: '+1-555-0001', role: 'Admin' }];
  doctorSeed.forEach((doctor, index) => specs.push({ key: `doctor-${index + 1}`, name: doctor.name, email: doctor.email, phone: doctor.phone, role: 'Doctor' }));
  specs.push({ key: 'receptionist-1', name: 'Olivia Brooks', email: 'receptionist01@meditrack.test', phone: '+1-555-0301', role: 'Receptionist' });
  patientSeed.forEach((patient, index) => specs.push({ key: `patient-${index + 1}`, name: patient.name, email: patient.email, phone: patient.phone, role: 'Patient' }));
  return specs.map(spec => ({ ...spec, password: (passwordMap.set(spec.key, generatedPassword()), passwordMap.get(spec.key)) }));
}

async function seedDemo({ mongoose, modelSet = models, reportDirectory = path.resolve(__dirname, '../.local') } = {}) {
  if (!mongoose) throw new Error('A connected Mongoose instance is required.');
  const collectionNames = new Set((await mongoose.connection.db.listCollections({}, { nameOnly: true }).toArray()).map(collection => collection.name));
  for (const Model of Object.values(modelSet)) {
    if (!collectionNames.has(Model.collection.collectionName)) {
      await Model.createCollection();
      collectionNames.add(Model.collection.collectionName);
    }
    await Model.init();
  }
  const accounts = prepareAccounts();
  const accountByKey = new Map(accounts.map(account => [account.key, account]));
  const addedAccounts = new Map();
  const allRecords = [];
  let tempReport;
  let finalReport;
  let committed = false;
  const session = await mongoose.startSession();
  try {
    session.startTransaction();
    const add = async (Model, key, fields, opts) => {
      const result = await ensureDocument(Model, key, fields, { ...opts, session });
      allRecords.push({ Model, key, document: result.document });
      if (Model === modelSet.User && result.created) addedAccounts.set(key, accountByKey.get(key));
      return result.document;
    };
    const users = new Map();
    for (const account of accounts) {
      const user = await add(modelSet.User, account.key, {
        name: account.name, email: account.email, password: account.password, phone: account.phone, role: account.role, isActive: true
      }, { natural: [{ email: account.email }], compare: ['email', 'role'] });
      users.set(account.key, user);
    }

    const departmentDocs = [];
    for (const department of departmentSeed) {
      const doctorRefs = doctorSeed.map((_, index) => index).filter(index => doctorSeed[index].department === departmentSeed.indexOf(department)).map(index => idFor(`${modelSet.Doctor.collection.collectionName}:doctor-${index + 1}`));
      departmentDocs.push(await add(modelSet.Department, department.code, { ...department, doctors: doctorRefs }, { natural: [{ code: department.code }, { name: department.name }], compare: ['code', 'name', 'doctors'] }));
    }
    const doctorDocs = [];
    for (let index = 0; index < doctorSeed.length; index++) {
      const doctor = doctorSeed[index];
      const profile = await add(modelSet.Doctor, `doctor-${index + 1}`, {
        user: users.get(`doctor-${index + 1}`)._id, doctorId: `MT-DEMO-DR-${String(index + 1).padStart(2, '0')}`,
        specialization: doctor.specialization, department: departmentDocs[doctor.department]._id, qualification: doctor.qualification,
        experience: doctor.experience, consultationFee: 75 + index * 10, availability: [{ day: 'Monday', start: '09:00', end: '16:00' }]
      }, { natural: [{ user: users.get(`doctor-${index + 1}`)._id }, { doctorId: `MT-DEMO-DR-${String(index + 1).padStart(2, '0')}` }], compare: ['user', 'doctorId', 'department'] });
      doctorDocs.push(profile);
    }
    const receptionist = await add(modelSet.Receptionist, 'receptionist-1', { user: users.get('receptionist-1')._id, employeeId: 'MT-DEMO-ST-01' }, { natural: [{ user: users.get('receptionist-1')._id }, { employeeId: 'MT-DEMO-ST-01' }], compare: ['user', 'employeeId'] });
    void receptionist;

    const patientDocs = [];
    for (let index = 0; index < patientSeed.length; index++) {
      const data = patientSeed[index];
      const userKey = `patient-${index + 1}`;
      patientDocs.push(await add(modelSet.Patient, userKey, {
        user: users.get(userKey)._id, patientId: `MT-DEMO-P-${String(index + 1).padStart(3, '0')}`,
        dateOfBirth: new Date(`${data.dateOfBirth}T00:00:00.000Z`), gender: data.gender, address: data.address,
        bloodGroup: data.bloodGroup, emergencyContact: `+1-555-04${String(index + 1).padStart(2, '0')}`,
        allergies: data.allergies, existingConditions: data.existingConditions
      }, { natural: [{ user: users.get(userKey)._id }, { patientId: `MT-DEMO-P-${String(index + 1).padStart(3, '0')}` }], compare: ['user', 'patientId'] }));
    }

    const appointmentDocs = [];
    const recordDocs = [];
    const createdBase = new Date();
    for (let patientIndex = 0; patientIndex < patientDocs.length; patientIndex++) {
      const patient = patientDocs[patientIndex];
      const firstDoctorIndex = patientIndex % doctorDocs.length;
      const secondDoctorIndex = (patientIndex + 1) % doctorDocs.length;
      const firstAppointment = await add(modelSet.Appointment, `patient-${patientIndex + 1}-visit-1`, {
        patient: patient._id, doctor: doctorDocs[firstDoctorIndex]._id, department: departmentDocs[doctorSeed[firstDoctorIndex].department]._id,
        date: addDays(createdBase, 4 + patientIndex), time: `${String(9 + (patientIndex % 6)).padStart(2, '0')}:00`,
        reason: 'Routine follow-up consultation', status: patientIndex % 2 ? 'Confirmed' : 'Pending', createdBy: users.get('receptionist-1')._id
      }, { compare: ['patient', 'doctor', 'department', 'time'] });
      const secondAppointment = await add(modelSet.Appointment, `patient-${patientIndex + 1}-visit-2`, {
        patient: patient._id, doctor: doctorDocs[secondDoctorIndex]._id, department: departmentDocs[doctorSeed[secondDoctorIndex].department]._id,
        date: addDays(createdBase, 12 + patientIndex), time: `${String(10 + (patientIndex % 5)).padStart(2, '0')}:30`,
        reason: 'Care plan review', status: 'Confirmed', createdBy: users.get('receptionist-1')._id
      }, { compare: ['patient', 'doctor', 'department', 'time'] });
      appointmentDocs.push(firstAppointment, secondAppointment);
      for (let historyIndex = 0; historyIndex < 2; historyIndex++) {
        const [diagnosis, symptoms, treatment] = historySeed[patientIndex][historyIndex];
        recordDocs.push(await add(modelSet.MedicalRecord, `patient-${patientIndex + 1}-record-${historyIndex + 1}`, {
          patient: patient._id, doctor: doctorDocs[historyIndex === 0 ? firstDoctorIndex : secondDoctorIndex]._id,
          appointment: historyIndex === 0 ? firstAppointment._id : secondAppointment._id,
          diagnosis, symptoms: [symptoms], treatment, notes: 'Fictional educational demonstration record.',
          visitDate: addDays(createdBase, -35 + patientIndex * 2 + historyIndex)
        }, { compare: ['patient', 'doctor', 'appointment', 'diagnosis'] }));
      }
    }
    const prescriptionDocs = [];
    const reportDocs = [];
    for (let index = 0; index < patientDocs.length; index++) {
      const patient = patientDocs[index];
      const doctor = doctorDocs[index % doctorDocs.length];
      const record = recordDocs[index * 2];
      const medicine = medicationSeed[index];
      prescriptionDocs.push(await add(modelSet.Prescription, `patient-${index + 1}-prescription-1`, {
        patient: patient._id, doctor: doctor._id, medicalRecord: record._id,
        medicines: [{ name: medicine[0], dosage: medicine[1], frequency: medicine[2], duration: medicine[3], instructions: medicine[4] }], prescribedDate: addDays(createdBase, -30 + index)
      }, { compare: ['patient', 'doctor', 'medicalRecord'] }));
      reportDocs.push(await add(modelSet.Report, `patient-${index + 1}-report-1`, {
        patient: patient._id, doctor: doctor._id, medicalRecord: record._id,
        title: 'Routine visit summary', type: 'Consultation', description: 'Fictional summary created for local demonstration.', createdDate: addDays(createdBase, -30 + index)
      }, { compare: ['patient', 'doctor', 'medicalRecord', 'title'] }));
    }

    const admin = users.get('admin');
    for (const row of [...allRecords]) {
      if (row.Model === modelSet.ActivityLog) continue;
      await ensureDocument(modelSet.ActivityLog, `seed-create-${row.Model.modelName}-${row.key}`, {
        user: admin._id, action: 'demo.seed.created', resourceType: row.Model.modelName, resourceId: row.document._id
      }, { session, compare: ['user', 'resourceType', 'resourceId'] });
    }
    await verifyDemo({ modelSet, session, expected: { users: accounts.length, patients: 8, doctors: 5, receptionists: 1, departments: 5, appointments: 16, records: 16, prescriptions: 8, reports: 8, activities: 82 } });

    if (addedAccounts.size) {
      await fs.mkdir(reportDirectory, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      finalReport = path.join(reportDirectory, `demo-credentials-${stamp}.txt`);
      tempReport = `${finalReport}.tmp`;
      const contents = [
        'MediTrack demo account credentials',
        'Local-only secret report. Do not share or commit this file.',
        `Created: ${new Date().toISOString()}`,
        '',
        ...Array.from(addedAccounts.values()).map(account => `${account.role}\t${account.name}\t${account.email}\t${account.password}`)
      ].join('\n');
      await fs.writeFile(tempReport, contents, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    }
    await session.commitTransaction();
    committed = true;
    if (tempReport) {
      try { await fs.rename(tempReport, finalReport); }
      catch { throw new Error(`Database seed committed, but the local credentials report could not be finalized. Recover the new account credentials from ${tempReport}.`); }
    }
    return { summary: { users: accounts.length, patients: patientDocs.length, doctors: doctorDocs.length, receptionists: 1, departments: departmentDocs.length, appointments: appointmentDocs.length, medicalRecords: recordDocs.length, prescriptions: prescriptionDocs.length, reports: reportDocs.length, activityLogs: 82 }, createdAccounts: addedAccounts.size, credentialsReport: addedAccounts.size ? finalReport : null };
  } catch (error) {
    if (session.inTransaction()) await session.abortTransaction().catch(() => {});
    if (tempReport && !committed) await fs.rm(tempReport, { force: true }).catch(() => {});
    throw error;
  } finally { await session.endSession(); }
}

async function verifyDemo({ modelSet = models, session, expected }) {
  const count = async Model => Model.countDocuments({ demoKey: new RegExp(`^${PREFIX}`) }).session(session);
  const actual = {
    users: await count(modelSet.User), patients: await count(modelSet.Patient), doctors: await count(modelSet.Doctor),
    receptionists: await count(modelSet.Receptionist), departments: await count(modelSet.Department),
    appointments: await count(modelSet.Appointment), records: await count(modelSet.MedicalRecord),
    prescriptions: await count(modelSet.Prescription), reports: await count(modelSet.Report), activities: await count(modelSet.ActivityLog)
  };
  for (const [collection, wanted] of Object.entries(expected)) if (actual[collection] !== wanted) throw new Error(`Demo verification failed for ${collection}: expected ${wanted}, found ${actual[collection]}.`);
  const patients = await modelSet.Patient.find({ demoKey: new RegExp(`^${PREFIX}patients:`) }).populate('user').session(session);
  if (patients.length !== 8 || patients.some(patient => !patient.user || patient.user.role !== 'Patient')) throw new Error('Demo verification failed: a patient profile is missing its patient user.');
  const doctorIds = await modelSet.Doctor.find({ demoKey: new RegExp(`^${PREFIX}`) }).distinct('_id').session(session);
  const recordIds = await modelSet.MedicalRecord.find({ demoKey: new RegExp(`^${PREFIX}`) }).distinct('_id').session(session);
  const [badAppointments, badRecords, badPrescriptions, badReports] = await Promise.all([
    modelSet.Appointment.countDocuments({ demoKey: new RegExp(`^${PREFIX}`), $or: [{ patient: { $nin: patients.map(row => row._id) } }, { doctor: { $nin: doctorIds } }] }).session(session),
    modelSet.MedicalRecord.countDocuments({ demoKey: new RegExp(`^${PREFIX}`), $or: [{ patient: { $nin: patients.map(row => row._id) } }, { doctor: { $nin: doctorIds } }] }).session(session),
    modelSet.Prescription.countDocuments({ demoKey: new RegExp(`^${PREFIX}`), $or: [{ patient: { $nin: patients.map(row => row._id) } }, { doctor: { $nin: doctorIds } }, { medicalRecord: { $nin: recordIds } }] }).session(session),
    modelSet.Report.countDocuments({ demoKey: new RegExp(`^${PREFIX}`), $or: [{ patient: { $nin: patients.map(row => row._id) } }, { doctor: { $nin: doctorIds } }, { medicalRecord: { $nin: recordIds } }] }).session(session)
  ]);
  if (badAppointments || badRecords || badPrescriptions || badReports) throw new Error('Demo verification failed: at least one seeded relationship is invalid.');
  return actual;
}

module.exports = { PREFIX, seedDemo, verifyDemo, patientSeed, doctorSeed, departmentSeed };

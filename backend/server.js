require('dotenv').config({ path: require('path').resolve(__dirname, '..', '.env') });
const express = require('express'); const cors = require('cors'); const helmet = require('helmet'); const rateLimit = require('express-rate-limit'); const jwt = require('jsonwebtoken');
const { connectDatabase } = require('./config/db'); const models = require('./models'); const { authenticate, allow } = require('./middleware/auth');
const { getAdminDashboard } = require('./services/adminAnalytics');
const app = express();
// Render sits behind one trusted reverse proxy and forwards the client IP in X-Forwarded-For.
app.set('trust proxy', 1);
const frontendOrigins = (process.env.CLIENT_ORIGIN || process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',').map(origin => origin.trim().replace(/\/+$/, '')).filter(Boolean);
const isRenderFrontendOrigin = origin => /^https:\/\/[a-z0-9-]+\.onrender\.com$/i.test(origin);
app.use(helmet());
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    const normalizedOrigin = origin.replace(/\/+$/, '');
    if (frontendOrigins.includes(normalizedOrigin) || isRenderFrontendOrigin(normalizedOrigin)) return callback(null, true);
    return callback(Object.assign(new Error('Origin is not allowed by CORS.'), { status: 403, code: 'CORS_FORBIDDEN' }));
  },
  credentials: true
}));
app.use(express.json({ limit: '1mb' }));
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
const ok = (res, data, message = 'Operation completed', status = 200) => res.status(status).json({ success: true, message, data });
const createSession = (res, user) => {
  const token = jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: '8h', issuer: 'meditrack' });
  res.cookie('meditrack', token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 8 * 60 * 60 * 1000 });
  return token;
};
const fail = (status, message, code = 'BAD_REQUEST') => Object.assign(new Error(message), { status, code });
app.get('/api/health', (req, res) => ok(res, { server: 'healthy', database: require('mongoose').connection.readyState === 1 ? 'connected' : 'disconnected' }));
app.post('/api/auth/register', authLimiter, async (req, res, next) => { try {
  const { name, email, password, phone, dateOfBirth, gender } = req.body;
  if (!name || !email || !/^\S+@\S+\.\S+$/.test(email) || !password || password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) throw fail(422, 'Provide a name, valid email, and password with at least 8 characters including a number.', 'VALIDATION_ERROR');
  if (await models.User.exists({ email: email.toLowerCase().trim() })) throw fail(409, 'An account with this email already exists.', 'DUPLICATE_EMAIL');
  const user = await models.User.create({ name, email, password, phone, role: 'Patient' });
  await models.Patient.create({ user: user._id, patientId: `MT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`, dateOfBirth, gender });
  const token = createSession(res, user);
  ok(res, { token, user: user.toJSON() }, 'Account created', 201);
} catch (e) { next(e); } });
app.post('/api/auth/login', authLimiter, async (req, res, next) => { try {
  const { email, password } = req.body; const user = await models.User.findOne({ email: String(email || '').toLowerCase().trim() }).select('+password');
  if (!user || !user.isActive || !(await user.verifyPassword(password || ''))) throw fail(401, 'Email or password is incorrect.', 'INVALID_CREDENTIALS');
  const token = createSession(res, user);
  ok(res, { token, user: user.toJSON() }, 'Signed in');
} catch (e) { next(e); } });
app.get('/api/auth/me', authenticate, (req, res) => ok(res, { user: req.user.toJSON() }));
app.patch('/api/auth/me', authenticate, async (req, res, next) => { try {
  const changes = {};
  if (req.body.name !== undefined) {
    const name = String(req.body.name).trim();
    if (!name || name.length > 100) throw fail(422, 'Provide a name up to 100 characters.', 'VALIDATION_ERROR');
    changes.name = name;
  }
  if (req.body.email !== undefined) {
    const email = String(req.body.email).trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) throw fail(422, 'Provide a valid email address.', 'VALIDATION_ERROR');
    changes.email = email;
  }
  const user = Object.keys(changes).length
    ? await models.User.findByIdAndUpdate(req.user._id, { $set: changes }, { new: true, runValidators: true })
    : req.user;
  if (!user) throw fail(404, 'User account not found.', 'NOT_FOUND');
  ok(res, { user: user.toJSON() }, 'Profile updated');
} catch (e) { next(e); } });
app.patch('/api/auth/password', authenticate, async (req, res, next) => { try {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || typeof newPassword !== 'string' || newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword) || Buffer.byteLength(newPassword, 'utf8') > 72) {
    throw fail(422, 'New password must be at least 8 characters, include a letter and a number, and be no more than 72 bytes.', 'VALIDATION_ERROR');
  }
  const user = await models.User.findById(req.user._id).select('+password');
  if (!user || !(await user.verifyPassword(currentPassword))) throw fail(401, 'Current password is incorrect.', 'INVALID_CREDENTIALS');
  user.password = newPassword;
  await user.save();
  ok(res, null, 'Password updated');
} catch (e) { next(e); } });
app.post('/api/auth/logout', (req, res) => { res.clearCookie('meditrack', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' }); ok(res, null, 'Signed out'); });

// Staff creation and profile records are performed together so users cannot self-assign a privileged role.
app.post('/api/staff', authenticate, allow('Admin'), async (req, res, next) => { try {
  const { name, email, password, phone, role, ...profile } = req.body;
  if (!['Doctor', 'Receptionist'].includes(role) || !password || password.length < 8) throw fail(422, 'Staff role must be Doctor or Receptionist and password must have at least 8 characters.', 'VALIDATION_ERROR');
  const user = await models.User.create({ name, email, password, phone, role });
  const Model = role === 'Doctor' ? models.Doctor : models.Receptionist;
  const idKey = role === 'Doctor' ? 'doctorId' : 'employeeId';
  const generated = profile[idKey] || `MT-${role === 'Doctor' ? 'DR' : 'ST'}-${Date.now()}`;
  const staff = await Model.create({ ...profile, [idKey]: generated, user: user._id });
  ok(res, { user: user.toJSON(), profile: staff }, 'Staff account created', 201);
} catch (e) { next(e); } });
app.get('/api/staff', authenticate, allow('Admin'), async (req, res, next) => { try { const users = await models.User.find({ role: { $in: ['Doctor', 'Receptionist'] } }).sort({ createdAt: -1 }).limit(100); ok(res, users); } catch(e) { next(e); } });
app.put('/api/staff/:id', authenticate, allow('Admin'), async (req, res, next) => { try { const user = await models.User.findByIdAndUpdate(req.params.id, { $set: { name: req.body.name, phone: req.body.phone, isActive: req.body.isActive } }, { new: true, runValidators: true }); if (!user) throw fail(404, 'Staff user not found.', 'NOT_FOUND'); ok(res, user); } catch(e) { next(e); } });
app.patch('/api/staff/:id/status', authenticate, allow('Admin'), async (req, res, next) => { try { const user = await models.User.findByIdAndUpdate(req.params.id, { isActive: Boolean(req.body.isActive) }, { new: true }); if (!user) throw fail(404, 'Staff user not found.', 'NOT_FOUND'); ok(res, user); } catch(e) { next(e); } });

const resourceConfig = {
  patients: { model: 'Patient', read: ['Admin','Doctor','Receptionist'], write: ['Admin','Receptionist'], populate: 'user', search: 'patientId' },
  doctors: { model: 'Doctor', read: ['Admin','Doctor','Receptionist','Patient'], write: ['Admin'], populate: 'user department', search: 'doctorId' },
  departments: { model: 'Department', read: ['Admin','Doctor','Receptionist','Patient'], write: ['Admin'], populate: { path: 'doctors', populate: { path: 'user' } }, search: 'name code' },
  appointments: { model: 'Appointment', read: ['Admin','Doctor','Receptionist','Patient'], write: ['Admin','Doctor','Receptionist','Patient'], populate: [{ path: 'patient', populate: { path: 'user' } }, { path: 'doctor', populate: { path: 'user' } }, 'department'], search: 'reason' },
  'medical-records': { model: 'MedicalRecord', read: ['Admin','Doctor','Patient'], write: ['Admin','Doctor'], populate: [{ path: 'patient', populate: { path: 'user' } }, { path: 'doctor', populate: { path: 'user' } }, 'appointment'], search: 'diagnosis' },
  prescriptions: { model: 'Prescription', read: ['Admin','Doctor','Patient'], write: ['Admin','Doctor'], populate: [{ path: 'patient', populate: { path: 'user' } }, { path: 'doctor', populate: { path: 'user' } }, 'medicalRecord'], search: 'medicines.name' },
  reports: { model: 'Report', read: ['Admin','Doctor','Patient'], write: ['Admin','Doctor'], populate: [{ path: 'patient', populate: { path: 'user' } }, { path: 'doctor', populate: { path: 'user' } }, 'medicalRecord'], search: 'title' }
};
function ownFilter(resource, req) {
  const filter = {};
  if (req.user.role === 'Patient') {
    if (resource === 'patients') filter.user = req.user._id;
    else { return models.Patient.findOne({ user: req.user._id }).then(p => ({ patient: p?._id || null })); }
  } else if (req.user.role === 'Doctor') return models.Doctor.findOne({ user: req.user._id }).then(async d => {
    if (resource === 'doctors') return { _id: d?._id };
    if (resource === 'patients') {
      const assignedPatients = await models.Appointment.find({ doctor: d?._id }).distinct('patient');
      return { _id: { $in: assignedPatients } };
    }
    return { doctor: d?._id || null };
  });
  return Promise.resolve(filter);
}
for (const [resource, config] of Object.entries(resourceConfig)) {
  const Model = models[config.model];
  app.get(`/api/${resource}`, authenticate, allow(...config.read), async (req, res, next) => { try {
    const owner = await ownFilter(resource, req); const filter = { ...owner };
    if (req.query.status && resource === 'appointments') filter.status = req.query.status;
    if (req.query.department && ['doctors','appointments'].includes(resource)) filter.department = req.query.department;
    const page = Math.max(1, Number(req.query.page) || 1), limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    if (req.query.search) filter[config.search.split(' ')[0]] = { $regex: String(req.query.search).slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    const [items,total] = await Promise.all([Model.find(filter).populate(config.populate).sort({ createdAt: -1 }).skip((page-1)*limit).limit(limit), Model.countDocuments(filter)]);
    ok(res, { items, pagination: { page, limit, total, pages: Math.ceil(total/limit) } });
  } catch(e) { next(e); } });
  app.get(`/api/${resource}/:id`, authenticate, allow(...config.read), async (req, res, next) => { try { const owner = await ownFilter(resource, req); const item = await Model.findOne({ _id: req.params.id, ...owner }).populate(config.populate); if (!item) throw fail(404, 'Record not found.', 'NOT_FOUND'); ok(res, item); } catch(e) { next(e); } });
  app.post(`/api/${resource}`, authenticate, allow(...config.write), async (req, res, next) => { try {
    const body = { ...req.body };
    if (resource === 'appointments') {
      if (new Date(body.date) < new Date(new Date().toDateString())) throw fail(422, 'Appointments cannot be booked in the past.', 'PAST_APPOINTMENT');
      if (req.user.role === 'Patient') { const p = await models.Patient.findOne({ user: req.user._id }); if (!p) throw fail(404, 'Patient profile not found.', 'NOT_FOUND'); body.patient = p._id; }
      if (req.user.role === 'Doctor') { const d = await models.Doctor.findOne({ user: req.user._id }); body.doctor = d?._id; }
      body.createdBy = req.user._id;
    }
    if (resource === 'patients' && ['Admin','Receptionist'].includes(req.user.role)) {
      const { name, email, password, ...patientFields } = body; if (!password || password.length < 8) throw fail(422, 'A temporary password of at least 8 characters is required.', 'VALIDATION_ERROR');
      const user = await models.User.create({ name, email, password, phone: body.phone, role: 'Patient' }); body.user = user._id; body.patientId ||= `MT-${Date.now()}`; Object.assign(body, patientFields); delete body.name; delete body.email; delete body.password; delete body.phone;
    }
    if (['medical-records','prescriptions','reports'].includes(resource) && req.user.role === 'Doctor') { const d = await models.Doctor.findOne({ user: req.user._id }); body.doctor = d?._id; }
    const item = await Model.create(body); await models.ActivityLog.create({ user: req.user._id, action: `create:${resource}`, resourceType: config.model, resourceId: item._id }); ok(res, item, 'Record created', 201);
  } catch(e) { next(e); } });
  app.put(`/api/${resource}/:id`, authenticate, allow(...config.write), async (req, res, next) => { try { const owner = await ownFilter(resource, req); let changes=req.body; if(resource==='appointments'&&req.user.role==='Patient') { changes=Object.fromEntries(Object.entries(req.body).filter(([key])=>['date','time','reason'].includes(key))); if(changes.date&&new Date(changes.date)<new Date(new Date().toDateString())) throw fail(422,'Appointments cannot be moved into the past.','PAST_APPOINTMENT'); } const item = await Model.findOneAndUpdate({ _id: req.params.id, ...owner }, { $set: changes }, { new: true, runValidators: true }).populate(config.populate); if (!item) throw fail(404, 'Record not found.', 'NOT_FOUND'); await models.ActivityLog.create({ user: req.user._id, action: `update:${resource}`, resourceType: config.model, resourceId: item._id }); ok(res, item); } catch(e) { next(e); } });
  if (!['prescriptions','reports'].includes(resource)) app.delete(`/api/${resource}/:id`, authenticate, allow(...(resource === 'appointments' ? ['Admin','Receptionist'] : config.write)), async (req, res, next) => { try { const owner = await ownFilter(resource, req); const item = await Model.findOneAndDelete({ _id: req.params.id, ...owner }); if (!item) throw fail(404, 'Record not found.', 'NOT_FOUND'); ok(res, null, 'Record deleted'); } catch(e) { next(e); } });
}
app.patch('/api/appointments/:id/status', authenticate, allow('Admin','Doctor','Receptionist','Patient'), async (req,res,next)=>{ try { if (!['Pending','Confirmed','Completed','Cancelled','Rejected'].includes(req.body.status)) throw fail(422,'Invalid appointment status.','VALIDATION_ERROR'); if(req.user.role==='Patient'&&req.body.status!=='Cancelled') throw fail(403,'Patients may only cancel their own appointments.','FORBIDDEN'); const owner=await ownFilter('appointments',req); const item=await models.Appointment.findOneAndUpdate({_id:req.params.id,...owner},{ status:req.body.status, notes:['Admin','Doctor','Receptionist'].includes(req.user.role)?req.body.notes:undefined },{new:true,runValidators:true}); if(!item) throw fail(404,'Appointment not found.','NOT_FOUND'); await models.ActivityLog.create({user:req.user._id,action:'update:appointment-status',resourceType:'Appointment',resourceId:item._id}); ok(res,item); } catch(e){next(e);} });
// Patient portal endpoints always scope through the authenticated patient's profile.
function portalPatientView(patient) {
  const user = patient.user || {};
  const emergencyParts = String(patient.emergencyContact || '').split('|').map(value => value.trim());
  const emergencyContact = emergencyParts.length >= 3
    ? { name: emergencyParts[0], relationship: emergencyParts[1], phone: emergencyParts[2] }
    : { phone: emergencyParts[0] || '' };
  const age = patient.dateOfBirth
    ? (() => {
        const today = new Date();
        const birthDate = new Date(patient.dateOfBirth);
        const beforeBirthday = today.getUTCMonth() < birthDate.getUTCMonth()
          || (today.getUTCMonth() === birthDate.getUTCMonth() && today.getUTCDate() < birthDate.getUTCDate());
        return Math.max(0, today.getUTCFullYear() - birthDate.getUTCFullYear() - Number(beforeBirthday));
      })()
    : null;
  return {
    _id: patient._id,
    patientId: patient.patientId,
    medicalRecordNumber: patient.patientId,
    patientName: user.name || 'Patient',
    email: user.email || '',
    phone: user.phone || '',
    address: patient.address || '',
    dateOfBirth: patient.dateOfBirth || null,
    age,
    gender: patient.gender || '',
    bloodGroup: patient.bloodGroup || '',
    allergies: patient.allergies || [],
    medicalConditions: patient.existingConditions || [],
    pastSurgeries: [],
    emergencyContact,
    isDemo: Boolean(patient.demoKey)
  };
}
app.get('/api/patient-portal/overview', authenticate, allow('Patient'), async (req,res,next)=>{ try {
  const patient = await models.Patient.findOne({ user: req.user._id }).populate('user');
  if (!patient) throw fail(404, 'Patient profile not found.', 'NOT_FOUND');
  const [records, prescriptions, appointments, totalVisits] = await Promise.all([
    models.MedicalRecord.find({ patient: patient._id }).sort({ visitDate: -1 }).populate({ path: 'doctor', populate: [{ path: 'user' }, { path: 'department' }] }).limit(5),
    models.Prescription.find({ patient: patient._id }).sort({ prescribedDate: -1 }).limit(20),
    models.Appointment.find({ patient: patient._id, date: { $gte: new Date() }, status: { $in: ['Pending', 'Confirmed'] } }).sort({ date: 1 }).limit(1),
    models.MedicalRecord.countDocuments({ patient: patient._id })
  ]);
  const next = appointments[0];
  const medicationMap = new Map();
  for (const prescription of prescriptions) {
    for (const medicine of prescription.medicines || []) {
      const key = String(medicine.name || '').trim().toLowerCase();
      if (key && !medicationMap.has(key)) {
        medicationMap.set(key, { name: medicine.name, dosage: medicine.dosage, frequency: medicine.frequency });
      }
    }
  }
  const medications = [...medicationMap.values()];
  const recentVisits = records.map(record => ({
    _id: record._id,
    visitDate: record.visitDate,
    diagnosis: record.diagnosis,
    doctor: { name: record.doctor?.user?.name || 'Doctor' },
    department: { name: record.doctor?.department?.name || 'General' },
    visitStatus: 'Completed',
    isDemo: Boolean(record.demoKey)
  }));
  ok(res, {
    patient: portalPatientView(patient),
    summary: {
      medicalRecordNumber: patient.patientId,
      totalVisits,
      lastVisitDate: records[0]?.visitDate || null,
      nextAppointment: next ? { date: next.date, startTime: next.time } : null,
      pendingFollowUpsCount: 0,
      activeConditions: patient.existingConditions || [],
      allergies: patient.allergies || [],
      currentMedications: medications
    },
    recentVisits
  });
} catch(e) { next(e); } });
app.get('/api/patient-portal/profile', authenticate, allow('Patient'), async (req,res,next)=>{ try { const patient=await models.Patient.findOne({user:req.user._id}).populate('user'); if(!patient) throw fail(404,'Patient profile not found.','NOT_FOUND'); ok(res,patient); } catch(e){next(e);} });
app.patch('/api/patient-portal/profile', authenticate, allow('Patient'), async (req,res,next)=>{ try {
  const userChanges = {};
  if (req.body.email !== undefined) {
    const email = String(req.body.email).trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) throw fail(422, 'Provide a valid contact email.', 'VALIDATION_ERROR');
    userChanges.email = email;
  }
  if (req.body.phone !== undefined) userChanges.phone = String(req.body.phone).trim();
  const user = Object.keys(userChanges).length
    ? await models.User.findByIdAndUpdate(req.user._id, { $set: userChanges }, { new: true, runValidators: true })
    : req.user;
  const patientChanges = {};
  if (req.body.address !== undefined) patientChanges.address = String(req.body.address).trim();
  if (req.body.emergencyContact !== undefined) {
    const contact = req.body.emergencyContact || {};
    patientChanges.emergencyContact = [contact.name, contact.relationship, contact.phone]
      .map(value => String(value || '').trim()).join('|');
  }
  const patient = await models.Patient.findOneAndUpdate(
    { user: req.user._id }, { $set: patientChanges }, { new: true, runValidators: true }
  ).populate('user');
  if (!patient || !user) throw fail(404, 'Patient profile not found.', 'NOT_FOUND');
  await models.ActivityLog.create({ user: req.user._id, action: 'update:patient-contact', resourceType: 'Patient', resourceId: patient._id });
  ok(res, { patient: portalPatientView(patient) }, 'Contact details updated');
} catch(e) { next(e); } });
for (const [path, model] of [['history','MedicalRecord'],['prescriptions','Prescription'],['reports','Report'],['appointments','Appointment']]) app.get(`/api/patient-portal/${path}`, authenticate, allow('Patient'), async (req,res,next)=>{ try {
  const patient=await models.Patient.findOne({user:req.user._id});
  const populate = model === 'Appointment'
    ? [{ path: 'doctor', populate: { path: 'user' } }, 'department']
    : [{ path: 'doctor', populate: [{ path: 'user' }, { path: 'department' }] }];
  if (model === 'Prescription' || model === 'Report') populate.push('medicalRecord');
  const items=await models[model].find({patient:patient?._id}).sort({createdAt:-1}).populate(populate);
  ok(res,items);
} catch(e){next(e);} });
app.get('/api/patient-portal/history/:recordId', authenticate, allow('Patient'), async (req,res,next)=>{ try {
  const patient=await models.Patient.findOne({user:req.user._id});
  const record=await models.MedicalRecord.findOne({_id:req.params.recordId,patient:patient?._id}).populate({ path: 'doctor', populate: [{ path: 'user' }, { path: 'department' }] });
  if(!record) throw fail(404,'Medical record not found.','NOT_FOUND');
  const prescriptions=await models.Prescription.find({medicalRecord:record._id});
  const reports=await models.Report.find({medicalRecord:record._id});
  const medicationRows=prescriptions.flatMap(item=>(item.medicines||[]).map(medicine=>{ const data=medicine.toJSON ? medicine.toJSON() : medicine; return { ...data, medicationName:data.name }; }));
  ok(res,{ ...record.toJSON(), visitStatus:'Completed', isDemo:Boolean(record.demoKey), prescriptions:medicationRows, reports:reports.map(item=>({title:item.title,reportDate:item.createdDate,summary:item.description})) });
} catch(e){next(e);} });
app.get('/api/activity-logs', authenticate, allow('Admin'), async (req,res,next)=>{ try { const page=Math.max(1,Number(req.query.page)||1),limit=Math.min(100,Math.max(1,Number(req.query.limit)||20)); const [items,total]=await Promise.all([models.ActivityLog.find().populate('user','name email role').sort({createdAt:-1}).skip((page-1)*limit).limit(limit),models.ActivityLog.countDocuments()]); ok(res,{items,pagination:{page,limit,total,pages:Math.ceil(total/limit)}}); } catch(e){next(e);} });
app.get('/api/analytics/dashboard', authenticate, allow('Admin'), async (req,res,next)=>{ try {
  ok(res, await getAdminDashboard(models, req.query));
} catch(e) { next(e); } });
app.get('/api/analytics/:type', authenticate, allow('Admin'), async (req,res,next)=>{ try {
  const range = Number(req.query.days) || 30; const since = new Date(Date.now()-range*86400000); const [patients,doctors,receptionists,departments,appointments,pending,completed,cancelled,recentPatients,recentAppointments] = await Promise.all([models.Patient.countDocuments(),models.Doctor.countDocuments(),models.Receptionist.countDocuments(),models.Department.countDocuments(),models.Appointment.countDocuments({createdAt:{$gte:since}}),models.Appointment.countDocuments({status:'Pending',createdAt:{$gte:since}}),models.Appointment.countDocuments({status:'Completed',createdAt:{$gte:since}}),models.Appointment.countDocuments({status:'Cancelled',createdAt:{$gte:since}}),models.Patient.find().sort({createdAt:-1}).limit(5).populate('user'),models.Appointment.find({createdAt:{$gte:since}}).sort({date:-1}).limit(8).populate([{path:'patient',populate:{path:'user'}},{path:'doctor',populate:{path:'user'}}])]);
  ok(res,{patients,doctors,receptionists,departments,appointments,pending,completed,cancelled,recentPatients,recentAppointments,rangeDays:range});
} catch(e){next(e);} });
app.use('/api', (req,res)=>res.status(404).json({success:false,message:'API endpoint not found.',code:'API_NOT_FOUND'}));
app.use((err,req,res,_next)=>{ const status=err.status || (err.name==='ValidationError'?422:err.code===11000?409:500); const code=err.code && typeof err.code==='string'?err.code:(err.name==='ValidationError'?'VALIDATION_ERROR':err.code===11000?'DUPLICATE_RECORD':'INTERNAL_ERROR'); const message=status===500&&process.env.NODE_ENV==='production'?'An unexpected server error occurred.':(err.name==='ValidationError'?'Submitted data is invalid.':err.code===11000?'A record with this value already exists.':err.message); if(status===500) console.error('Request failed:',req.method,req.path); res.status(status).json({success:false,message,code}); });
async function start() { if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be configured with at least 32 characters in the backend .env file. Generate one with a cryptographically secure random generator.'); await connectDatabase(); const port=Number(process.env.PORT)||5000; return app.listen(port,()=>console.log(`MediTrack API listening on port ${port}`)); }
if(require.main===module) start().catch(error=>{console.error(`MediTrack startup failed: ${error.message}`);process.exit(1);});
module.exports={app,start};

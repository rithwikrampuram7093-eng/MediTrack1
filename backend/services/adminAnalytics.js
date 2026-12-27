function utcDayStart(value = new Date()) {
  const date = new Date(value);
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

function resolveRange(query, now = new Date()) {
  if (query.startDate || query.endDate) {
    return {
      start: query.startDate ? utcDayStart(query.startDate) : null,
      end: query.endDate ? new Date(`${query.endDate}T23:59:59.999Z`) : null,
    };
  }

  const preset = query.preset || 'all';
  if (preset === 'all') return { start: null, end: null };
  const end = new Date(now);
  if (preset === 'today') return { start: utcDayStart(now), end };
  if (preset === 'month') {
    return { start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)), end };
  }
  if (preset === 'week') {
    const start = utcDayStart(now);
    start.setUTCDate(start.getUTCDate() - 6);
    return { start, end };
  }

  const days = Math.max(1, Math.min(3650, Number(query.days) || 30));
  return { start: new Date(end.getTime() - days * 86400000), end };
}

function matchesRange(value, range) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  return (!range.start || date >= range.start) && (!range.end || date <= range.end);
}

function dateLabel(value) {
  return new Date(value).toISOString().slice(0, 10);
}

function monthLabel(value) {
  return dateLabel(value).slice(0, 7);
}

function tally(items, keySelector) {
  const counts = new Map();
  for (const item of items) {
    const key = keySelector(item);
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

function chartValues(counts) {
  return [...counts.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([label, value]) => ({ label, value }));
}

function targetRoute(resourceType) {
  const resourceRoutes = {
    Appointment: 'appointments',
    Department: 'departments',
    Doctor: 'doctors',
    MedicalRecord: 'records',
    Patient: 'patients',
    Prescription: 'records',
    Report: 'records',
    User: 'staff',
  };
  return resourceRoutes[resourceType] || 'patients';
}

function activityView(item) {
  const resourceType = item.resourceType || 'Record';
  const action = String(item.action || 'updated').replace(/:/g, ' ');
  return {
    type: resourceType,
    entityId: String(item.resourceId || item._id),
    targetRoute: targetRoute(resourceType),
    title: action.replace(/\b\w/g, (letter) => letter.toUpperCase()),
    subtitle: `${item.user?.name || 'Staff'} · ${resourceType}`,
    isDemo: Boolean(item.demoKey),
  };
}

function auditView(item) {
  return {
    _id: String(item._id),
    createdAt: item.createdAt,
    action: item.action,
    entityType: item.resourceType || 'Record',
    metadata: {},
    performedBy: { name: item.user?.name || 'User' },
    performedByRole: item.user?.role || 'Staff',
    changedFields: [],
  };
}

function pageResult(total, page, limit) {
  return {
    page,
    pages: Math.ceil(total / limit),
    count: total,
  };
}

async function getAdminDashboard(models, query = {}) {
  const range = resolveRange(query);
  const activityPage = Math.max(1, Number(query.activityPage) || 1);
  const auditPage = Math.max(1, Number(query.auditPage) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 10));
  const activityFilter = {};
  if (range.start || range.end) {
    activityFilter.createdAt = {};
    if (range.start) activityFilter.createdAt.$gte = range.start;
    if (range.end) activityFilter.createdAt.$lte = range.end;
  }

  const [patients, doctors, departments, allAppointments, allRecords, activityCount] =
    await Promise.all([
      models.Patient.find().populate('user').sort({ createdAt: -1 }),
      models.Doctor.find().populate('user department'),
      models.Department.find(),
      models.Appointment.find().populate([
        { path: 'patient', populate: { path: 'user' } },
        { path: 'doctor', populate: [{ path: 'user' }, { path: 'department' }] },
        'department',
      ]),
      models.MedicalRecord.find().populate([
        { path: 'patient', populate: { path: 'user' } },
        { path: 'doctor', populate: [{ path: 'user' }, { path: 'department' }] },
      ]),
      models.ActivityLog.countDocuments(activityFilter),
    ]);

  const appointments = allAppointments.filter((item) => matchesRange(item.date, range));
  const records = allRecords.filter((item) => matchesRange(item.visitDate, range));
  const registeredPatients = patients.filter((item) => matchesRange(item.createdAt, range));
  const todayStart = utcDayStart();
  const monthStart = new Date(Date.UTC(todayStart.getUTCFullYear(), todayStart.getUTCMonth(), 1));
  const upcomingAppointments = allAppointments.filter((item) =>
    item.date >= todayStart && ['Pending', 'Confirmed'].includes(item.status)
  );
  const visitCountsByDay = tally(records, (item) => dateLabel(item.visitDate));
  const visitCountsByMonth = tally(records, (item) => monthLabel(item.visitDate));
  const registrationCountsByMonth = tally(registeredPatients, (item) => monthLabel(item.createdAt));
  const appointmentStatuses = tally(appointments, (item) => item.status || 'Unknown');
  const visitsByDepartment = new Map();
  const patientsByDepartment = new Map();
  const recordsByDoctor = new Map();
  const visitsByPatient = new Map();
  const appointmentsByDoctor = new Map();

  for (const record of records) {
    const departmentId = record.doctor?.department?._id?.toString();
    const doctorId = record.doctor?._id?.toString();
    const patientId = record.patient?._id?.toString();
    if (departmentId) visitsByDepartment.set(departmentId, (visitsByDepartment.get(departmentId) || 0) + 1);
    if (departmentId && patientId) {
      if (!patientsByDepartment.has(departmentId)) patientsByDepartment.set(departmentId, new Set());
      patientsByDepartment.get(departmentId).add(patientId);
    }
    if (doctorId) {
      if (!recordsByDoctor.has(doctorId)) recordsByDoctor.set(doctorId, []);
      recordsByDoctor.get(doctorId).push(record);
    }
    if (patientId) {
      if (!visitsByPatient.has(patientId)) visitsByPatient.set(patientId, []);
      visitsByPatient.get(patientId).push(record);
    }
  }

  for (const appointment of appointments) {
    const doctorId = appointment.doctor?._id?.toString();
    if (doctorId) {
      if (!appointmentsByDoctor.has(doctorId)) appointmentsByDoctor.set(doctorId, []);
      appointmentsByDoctor.get(doctorId).push(appointment);
    }
  }

  const departmentStats = departments.map((department) => {
    const departmentId = department._id.toString();
    const departmentDoctors = doctors.filter((doctor) =>
      doctor.department?._id?.toString() === departmentId
    );
    const departmentAppointments = appointments.filter((appointment) =>
      appointment.department?._id?.toString() === departmentId
      || appointment.doctor?.department?._id?.toString() === departmentId
    );
    return {
      departmentId,
      name: department.name,
      doctorCount: departmentDoctors.length,
      activeDoctorCount: departmentDoctors.filter((doctor) => doctor.user?.isActive !== false).length,
      patientCount: patientsByDepartment.get(departmentId)?.size || 0,
      totalVisits: visitsByDepartment.get(departmentId) || 0,
      appointmentCount: departmentAppointments.length,
    };
  });

  const doctorStats = doctors.map((doctor) => {
    const doctorId = doctor._id.toString();
    const doctorRecords = recordsByDoctor.get(doctorId) || [];
    const doctorAppointments = appointmentsByDoctor.get(doctorId) || [];
    const lastRecord = doctorRecords.reduce((latest, item) =>
      !latest || item.visitDate > latest.visitDate ? item : latest, null
    );
    return {
      doctorId,
      name: doctor.user?.name || 'Doctor',
      specialization: doctor.specialization || '',
      departmentName: doctor.department?.name || '—',
      totalVisits: doctorRecords.length,
      upcomingAppointments: doctorAppointments.filter((item) =>
        item.date >= todayStart && ['Pending', 'Confirmed'].includes(item.status)
      ).length,
      completedConsultations: doctorAppointments.filter((item) => item.status === 'Completed').length,
      lastVisitDate: lastRecord?.visitDate || null,
    };
  });

  const topVisitors = [...visitsByPatient.entries()]
    .map(([patientId, patientRecords]) => {
      const patient = patientRecords[0]?.patient;
      const lastVisit = patientRecords.reduce((latest, item) =>
        !latest || item.visitDate > latest ? item.visitDate : latest, null
      );
      return {
        patientId,
        patientName: patient?.user?.name || 'Patient',
        medicalRecordNumber: patient?.patientId || '—',
        visitCount: patientRecords.length,
        lastVisitDate: lastVisit,
        isDemo: Boolean(patient?.demoKey),
      };
    })
    .sort((left, right) => right.visitCount - left.visitCount || left.patientName.localeCompare(right.patientName))
    .slice(0, 10);

  const buildLogPage = async (page) => {
    const [items] = await Promise.all([
      models.ActivityLog.find(activityFilter)
        .populate('user', 'name role')
        .sort({ createdAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize),
    ]);
    return items;
  };
  const [activityItems, auditItems] = await Promise.all([
    buildLogPage(activityPage),
    buildLogPage(auditPage),
  ]);
  const now = new Date();
  const todayVisits = allRecords.filter((item) =>
    new Date(item.visitDate) >= todayStart && new Date(item.visitDate) <= now
  );
  const monthVisits = allRecords.filter((item) =>
    new Date(item.visitDate) >= monthStart && new Date(item.visitDate) <= now
  );
  const statusLabels = ['Pending', 'Confirmed', 'Completed', 'Cancelled', 'Rejected'];

  return {
    overview: {
      totalPatients: patients.length,
      activeDoctors: doctors.filter((doctor) => doctor.user?.isActive !== false).length,
      totalDepartments: departments.length,
      totalVisits: records.length,
      visitsToday: todayVisits.length,
      visitsThisMonth: monthVisits.length,
      upcomingAppointments: upcomingAppointments.length,
      completedAppointments: appointments.filter((item) => item.status === 'Completed').length,
      cancelledAppointments: appointments.filter((item) => item.status === 'Cancelled').length,
      totalMedicalRecords: records.length,
      followUpsDue: 0,
      pendingAppointments: appointments.filter((item) => item.status === 'Pending').length,
    },
    trends: {
      dailyVisits: chartValues(visitCountsByDay),
      monthlyVisits: chartValues(visitCountsByMonth).slice(-12),
      departmentDistribution: departmentStats.map((item) => ({
        label: item.name,
        visits: item.totalVisits,
        patients: item.patientCount,
      })),
      appointmentStatusDistribution: statusLabels.map((label) => ({
        label,
        value: appointmentStatuses.get(label) || 0,
      })).filter((item) => item.value > 0),
      registrationTrends: chartValues(registrationCountsByMonth).slice(-12),
    },
    patientAnalytics: { topVisitors, followUpsDue: [] },
    deptAnalytics: departmentStats,
    doctorAnalytics: doctorStats,
    activity: {
      activities: activityItems.map(activityView),
      ...pageResult(activityCount, activityPage, pageSize),
    },
    auditLogs: {
      logs: auditItems.map(auditView),
      ...pageResult(activityCount, auditPage, pageSize),
    },
  };
}

module.exports = { getAdminDashboard };

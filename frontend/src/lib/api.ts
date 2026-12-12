import axios from 'axios';
import Cookies from 'js-cookie';

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api';

export const api = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

// Attach JWT access token to every request
api.interceptors.request.use((config) => {
  const token = Cookies.get('access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Auto-refresh on 401
api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry) {
      original._retry = true;
      try {
        const refresh = Cookies.get('refresh_token');
        if (!refresh) throw new Error('No refresh token');
        const { data } = await axios.post(`${BASE_URL}/auth/token/refresh/`, {
          refresh,
        });
        Cookies.set('access_token', data.access, { expires: 1 });
        original.headers.Authorization = `Bearer ${data.access}`;
        return api(original);
      } catch {
        Cookies.remove('access_token');
        Cookies.remove('refresh_token');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

// ─────────────────────────────────────────────
// Auth
// ─────────────────────────────────────────────
export const authApi = {
  login: (username: string, password: string) =>
    api.post('/auth/login/', { username, password }),
  logout: (refresh: string) =>
    api.post('/auth/logout/', { refresh }),
  profile: () => api.get('/auth/profile/'),
  changePassword: (old_password: string, new_password: string) =>
    api.post('/auth/change-password/', { old_password, new_password }),
  users: (params?: Record<string, unknown>) => api.get('/auth/users/', { params }),
  // قوائم الاختيار — كل المستخدمين بلا ترقيم
  allUsers: () => api.get('/auth/users/', { params: { all: 1 } }),
  createUser: (data: unknown) => api.post('/auth/users/', data),
  updateUser: (id: number, data: unknown) => api.patch(`/auth/users/${id}/`, data),
  deleteUser: (id: number) => api.delete(`/auth/users/${id}/`),
};

// ─────────────────────────────────────────────
// Students
// ─────────────────────────────────────────────
export const studentsApi = {
  list: (params?: Record<string, unknown>) =>
    api.get('/students/', { params }),
  detail: (id: number) => api.get(`/students/${id}/`),
  create: (data: FormData) =>
    api.post('/students/', data, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  update: (id: number, data: FormData | Record<string, unknown>) => {
    const isFormData = data instanceof FormData;
    return api.patch(`/students/${id}/`, data, {
      headers: isFormData ? { 'Content-Type': 'multipart/form-data' } : {},
    });
  },
  delete: (id: number) => api.delete(`/students/${id}/`),
  accept: (id: number) =>
    api.post(`/students/${id}/accept/`),
  reject: (id: number, reason: string) =>
    api.post(`/students/${id}/reject/`, { reason }),
  restore: (id: number) =>
    api.post(`/students/${id}/restore/`),
  export: () =>
    api.get('/students/export/', { responseType: 'blob' }),
  exportCsv: () =>
    api.get('/students/export/csv/', { responseType: 'blob' }),
  importExcel: (data: FormData) =>
    api.post('/students/import/', data, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  importTemplate: () =>
    api.get('/students/import/template/', { responseType: 'blob' }),
  importCsv: (data: FormData) =>
    api.post('/students/import/csv/', data, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  importCsvTemplate: () =>
    api.get('/students/import/csv/template/', { responseType: 'blob' }),
};

// ─────────────────────────────────────────────
// Guardians
// ─────────────────────────────────────────────
export const guardiansApi = {
  list: (studentId: number) => api.get(`/students/${studentId}/guardians/`),
  create: (studentId: number, data: unknown) =>
    api.post(`/students/${studentId}/guardians/`, data),
  update: (studentId: number, id: number, data: unknown) =>
    api.patch(`/students/${studentId}/guardians/${id}/`, data),
  delete: (studentId: number, id: number) =>
    api.delete(`/students/${studentId}/guardians/${id}/`),
};

// ─────────────────────────────────────────────
// Family
// ─────────────────────────────────────────────
export const familyApi = {
  get: (studentId: number) => api.get(`/students/${studentId}/family/`),
  create: (studentId: number, data: unknown) =>
    api.post(`/students/${studentId}/family/`, data),
  update: (studentId: number, data: unknown) =>
    api.put(`/students/${studentId}/family/`, data),
};

// ─────────────────────────────────────────────
// Branches
// ─────────────────────────────────────────────
export const branchesApi = {
  list:   ()                              => api.get('/branches/'),
  create: (data: Record<string, unknown>) => api.post('/branches/', data),
  update: (id: number, data: Record<string, unknown>) => api.patch(`/branches/${id}/`, data),
  delete: (id: number)                    => api.delete(`/branches/${id}/`),
};

export const termsApi = {
  list:   ()                              => api.get('/terms/'),
  create: (data: Record<string, unknown>) => api.post('/terms/', data),
  update: (id: number, data: Record<string, unknown>) => api.patch(`/terms/${id}/`, data),
  delete: (id: number)                    => api.delete(`/terms/${id}/`),
};

export const holidaysApi = {
  list:   ()                              => api.get('/holidays/'),
  create: (data: Record<string, unknown>) => api.post('/holidays/', data),
  update: (id: number, data: Record<string, unknown>) => api.patch(`/holidays/${id}/`, data),
  delete: (id: number)                    => api.delete(`/holidays/${id}/`),
};

export const siteSettingsApi = {
  get:    () => api.get('/settings/'),
  update: (data: FormData | Record<string, unknown>) => {
    const isFormData = data instanceof FormData;
    return api.patch('/settings/', data, {
      headers: isFormData ? { 'Content-Type': 'multipart/form-data' } : {},
    });
  },
};

export const busesApi = {
  list:   (params?: Record<string, unknown>) => api.get('/buses/', { params }),
  mine:   ()                                 => api.get('/buses/mine/'),
  create: (data: Record<string, unknown>)    => api.post('/buses/', data),
  update: (id: number, data: Record<string, unknown>) => api.patch(`/buses/${id}/`, data),
  delete: (id: number)                       => api.delete(`/buses/${id}/`),
};

export const busShiftsApi = {
  // POST يعمل upsert — ينشئ الفترة لو غير موجودة أو يحدّثها لو موجودة
  save: (busId: number, data: Record<string, unknown>) => api.post(`/buses/${busId}/shifts/`, data),
};

export const classroomsApi = {
  list:   (params?: Record<string, unknown>) => api.get('/classrooms/', { params }),
  create: (data: Record<string, unknown>)    => api.post('/classrooms/', data),
  update: (id: number, data: Record<string, unknown>) => api.patch(`/classrooms/${id}/`, data),
  delete: (id: number)                       => api.delete(`/classrooms/${id}/`),
};

// ─────────────────────────────────────────────
// Virtual classes (Zoho Meeting)
// ─────────────────────────────────────────────
export const virtualClassesApi = {
  list:       (params?: Record<string, unknown>) => api.get('/virtual-classes/sessions/', { params }),
  create:     (data: Record<string, unknown>) => api.post('/virtual-classes/sessions/', data),
  update:     (id: number, data: Record<string, unknown>) => api.patch(`/virtual-classes/sessions/${id}/`, data),
  cancel:     (id: number) => api.delete(`/virtual-classes/sessions/${id}/`),
  start:      (id: number) => api.post(`/virtual-classes/sessions/${id}/start/`),
  sync:       (id: number) => api.post(`/virtual-classes/sessions/${id}/sync/`),
  attendance: (id: number) => api.get(`/virtual-classes/sessions/${id}/attendance/`),
  play:       (recordingId: number) => api.get(`/virtual-classes/recordings/${recordingId}/play/`),
  zohoRecordings: () => api.get('/virtual-classes/zoho-recordings/'),
  importRecording: (recording_id: string, classroom: number) =>
    api.post('/virtual-classes/zoho-recordings/', { recording_id, classroom }),
  // ربط حساب Zoho للمعلم
  zohoStatus:     () => api.get('/virtual-classes/zoho/connect/'),
  zohoConnect:    () => api.post('/virtual-classes/zoho/connect/'),
  zohoDisconnect: () => api.delete('/virtual-classes/zoho/connect/'),
};

// ─────────────────────────────────────────────
// Dashboard
// ─────────────────────────────────────────────
export const dashboardApi = {
  stats: () => api.get('/dashboard/stats/'),
};

// ─────────────────────────────────────────────
// Attendance
// ─────────────────────────────────────────────
export const attendanceApi = {
  list: (studentId: number, params?: Record<string, unknown>) =>
    api.get(`/students/${studentId}/attendance/`, { params }),
  create: (studentId: number, data: unknown) =>
    api.post(`/students/${studentId}/attendance/`, data),
  update: (studentId: number, id: number, data: unknown) =>
    api.patch(`/students/${studentId}/attendance/${id}/`, data),
  delete: (studentId: number, id: number) =>
    api.delete(`/students/${studentId}/attendance/${id}/`),
  // Daily attendance sheet — all active students + their record for a date
  sheet: (params: { date: string; branch?: string; search?: string }) =>
    api.get('/attendance/sheet/', { params }),
};

// ─────────────────────────────────────────────
// الجدول الدراسي
// ─────────────────────────────────────────────
export const scheduleApi = {
  list: (studentId: number) =>
    api.get(`/students/${studentId}/schedule/`),
  create: (studentId: number, data: unknown) =>
    api.post(`/students/${studentId}/schedule/`, data),
  update: (studentId: number, id: number, data: unknown) =>
    api.patch(`/students/${studentId}/schedule/${id}/`, data),
  delete: (studentId: number, id: number) =>
    api.delete(`/students/${studentId}/schedule/${id}/`),
  // حصص جماعية — عدة طلاب دفعة واحدة
  bulkCreate: (data: unknown) => api.post('/schedule/bulk/', data),
  classes:    (branchId: number) => api.get('/schedule/classes/', { params: { branch: branchId } }),
  // «جدولي» — كل الحصص المسندة لمختص واحد
  specialist: (specialistId: number) => api.get(`/schedule/specialist/${specialistId}/`),
  // «جدولي» بشكل النموذج الورقي — خانات نص حر يعبّئها الأخصائي
  sheet:      (specialistId: number) => api.get(`/schedule/specialist/${specialistId}/sheet/`),
  saveSheet:  (specialistId: number, data: { shifts: string; cells: Record<string, string> }) =>
    api.put(`/schedule/specialist/${specialistId}/sheet/`, data),
  // سجل الجلسات — صفوف مستفيدي الأخصائي بالقسم
  // term: '' = الفصل الحالي، 'none' = بدون فصل، أو رقم الفصل
  sessionLog:     (specialistId: number, department: string, term = '') =>
    api.get(`/schedule/specialist/${specialistId}/session-log/`, { params: { department, term: term || undefined } }),
  saveSessionLog: (specialistId: number, data: unknown) =>
    api.put(`/schedule/specialist/${specialistId}/session-log/`, data),
  // نموذج المتابعة اليومية — ورقة لكل مستفيد بنفس القسم والفصل
  dailyFollowUp:     (specialistId: number, department: string, term = '') =>
    api.get(`/schedule/specialist/${specialistId}/daily-followup/`, { params: { department, term: term || undefined } }),
  saveDailyFollowUp: (specialistId: number, data: unknown) =>
    api.put(`/schedule/specialist/${specialistId}/daily-followup/`, data),
};

// ─────────────────────────────────────────────
// الملف الطبي
// ─────────────────────────────────────────────
export const medicalApi = {
  getProfile:    (studentId: number) => api.get(`/students/${studentId}/medical-profile/`),
  createProfile: (studentId: number, data: unknown) => api.post(`/students/${studentId}/medical-profile/`, data),
  updateProfile: (studentId: number, data: unknown) => api.put(`/students/${studentId}/medical-profile/`, data),

  visits: {
    list:   (studentId: number) => api.get(`/students/${studentId}/medical-visits/`),
    create: (studentId: number, data: unknown) => api.post(`/students/${studentId}/medical-visits/`, data),
    delete: (studentId: number, id: number) => api.delete(`/students/${studentId}/medical-visits/${id}/`),
  },
  medications: {
    list:   (studentId: number) => api.get(`/students/${studentId}/medications/`),
    create: (studentId: number, data: unknown) => api.post(`/students/${studentId}/medications/`, data),
    update: (studentId: number, id: number, data: unknown) => api.patch(`/students/${studentId}/medications/${id}/`, data),
    delete: (studentId: number, id: number) => api.delete(`/students/${studentId}/medications/${id}/`),
  },
  checkins: {
    list:   (studentId: number) => api.get(`/students/${studentId}/medical-checkins/`),
    create: (studentId: number, data: unknown) => api.post(`/students/${studentId}/medical-checkins/`, data),
    update: (studentId: number, id: number, data: unknown) => api.patch(`/students/${studentId}/medical-checkins/${id}/`, data),
  },
  sheet: (params: { date: string; branch: number; search?: string }) => api.get('/medical/sheet/', { params }),
};

// ─────────────────────────────────────────────
// المقاييس والخطط الدراسية
// ─────────────────────────────────────────────
export const assessmentsApi = {
  // مكتبة المقاييس
  list:    () => api.get('/assessments/'),
  detail:  (id: number) => api.get(`/assessments/${id}/`),
  create:  (data: unknown) => api.post('/assessments/', data),
  update:  (id: number, data: unknown) => api.patch(`/assessments/${id}/`, data),
  delete:  (id: number) => api.delete(`/assessments/${id}/`),
};

export const studentAssessmentsApi = {
  list:   (studentId: number) => api.get(`/students/${studentId}/assessments/`),
  detail: (studentId: number, id: number) => api.get(`/students/${studentId}/assessments/${id}/`),
  create: (studentId: number, data: unknown) => api.post(`/students/${studentId}/assessments/`, data),
  update: (studentId: number, id: number, data: unknown) => api.patch(`/students/${studentId}/assessments/${id}/`, data),
  delete: (studentId: number, id: number) => api.delete(`/students/${studentId}/assessments/${id}/`),
};

export const plansApi = {
  list:   (studentId: number) => api.get(`/students/${studentId}/plans/`),
  detail: (studentId: number, id: number) => api.get(`/students/${studentId}/plans/${id}/`),
  create: (studentId: number, data: unknown) => api.post(`/students/${studentId}/plans/`, data),
  update: (studentId: number, id: number, data: unknown) => api.patch(`/students/${studentId}/plans/${id}/`, data),
  delete: (studentId: number, id: number) => api.delete(`/students/${studentId}/plans/${id}/`),
  // قائمة شاملة عبر كل الطلاب — لصفحة "الخطط" بالقائمة الجانبية
  listAll: (params?: Record<string, unknown>) => api.get('/plans/', { params }),
  // مرفقات الخطة — ملف Excel/Word جاهز
  uploadAttachment: (studentId: number, planId: number, data: FormData) =>
    api.post(`/students/${studentId}/plans/${planId}/attachments/`, data, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  deleteAttachment: (studentId: number, planId: number, attachmentId: number) =>
    api.delete(`/students/${studentId}/plans/${planId}/attachments/${attachmentId}/`),
};

export const individualPlansApi = {
  list:   (studentId: number) => api.get(`/students/${studentId}/individual-plans/`),
  detail: (studentId: number, id: number) => api.get(`/students/${studentId}/individual-plans/${id}/`),
  create: (studentId: number, data: unknown) => api.post(`/students/${studentId}/individual-plans/`, data),
  update: (studentId: number, id: number, data: unknown) => api.patch(`/students/${studentId}/individual-plans/${id}/`, data),
  delete: (studentId: number, id: number) => api.delete(`/students/${studentId}/individual-plans/${id}/`),
  // قائمة شاملة عبر كل الطلاب — لصفحة "الخطة الفردية" بالقائمة الجانبية
  listAll: (params?: Record<string, unknown>) => api.get('/individual-plans/', { params }),
};

export const goalAnalysisApi = {
  list:   (studentId: number, planId: number) =>
    api.get(`/students/${studentId}/individual-plans/${planId}/analysis-sheets/`),
  create: (studentId: number, planId: number, data: unknown) =>
    api.post(`/students/${studentId}/individual-plans/${planId}/analysis-sheets/`, data),
  update: (studentId: number, planId: number, id: number, data: unknown) =>
    api.patch(`/students/${studentId}/individual-plans/${planId}/analysis-sheets/${id}/`, data),
  remove: (studentId: number, planId: number, id: number) =>
    api.delete(`/students/${studentId}/individual-plans/${planId}/analysis-sheets/${id}/`),
};

// الخطة الشهرية للأخصائي — مرقّمة (١)(٢)… لكل طالب + قسم
export const specialistMonthlyPlansApi = {
  list:   (studentId: number, department: string) =>
    api.get(`/students/${studentId}/specialist-monthly-plans/`, { params: { department } }),
  create: (studentId: number, data: unknown) => api.post(`/students/${studentId}/specialist-monthly-plans/`, data),
  update: (studentId: number, id: number, data: unknown) =>
    api.patch(`/students/${studentId}/specialist-monthly-plans/${id}/`, data),
  delete: (studentId: number, id: number) => api.delete(`/students/${studentId}/specialist-monthly-plans/${id}/`),
  // التقرير الشهري — واحد لكل خطة
  report:     (studentId: number, planId: number) =>
    api.get(`/students/${studentId}/specialist-monthly-plans/${planId}/report/`),
  saveReport: (studentId: number, planId: number, data: unknown) =>
    api.put(`/students/${studentId}/specialist-monthly-plans/${planId}/report/`, data),
};

// تقييم العلاج الوظيفي للأطفال — نموذج ثنائي اللغة
export const otAssessmentsApi = {
  list:   (studentId: number) => api.get(`/students/${studentId}/ot-assessments/`),
  create: (studentId: number, data: unknown) => api.post(`/students/${studentId}/ot-assessments/`, data),
  update: (studentId: number, id: number, data: unknown) => api.patch(`/students/${studentId}/ot-assessments/${id}/`, data),
  delete: (studentId: number, id: number) => api.delete(`/students/${studentId}/ot-assessments/${id}/`),
};

// استمارة تقييم العلاج الطبيعي — نفس شكل تقييم العلاج الوظيفي
export const ptEvaluationsApi = {
  list:   (studentId: number) => api.get(`/students/${studentId}/pt-evaluations/`),
  create: (studentId: number, data: unknown) => api.post(`/students/${studentId}/pt-evaluations/`, data),
  update: (studentId: number, id: number, data: unknown) => api.patch(`/students/${studentId}/pt-evaluations/${id}/`, data),
  delete: (studentId: number, id: number) => api.delete(`/students/${studentId}/pt-evaluations/${id}/`),
};

export const quarterlyPlansApi = {
  list:   (studentId: number) => api.get(`/students/${studentId}/quarterly-plans/`),
  detail: (studentId: number, id: number) => api.get(`/students/${studentId}/quarterly-plans/${id}/`),
  create: (studentId: number, data: unknown) => api.post(`/students/${studentId}/quarterly-plans/`, data),
  update: (studentId: number, id: number, data: unknown) => api.patch(`/students/${studentId}/quarterly-plans/${id}/`, data),
  delete: (studentId: number, id: number) => api.delete(`/students/${studentId}/quarterly-plans/${id}/`),
  // قائمة شاملة عبر كل الطلاب — لصفحة "الخطط الفصلية" بالقائمة الجانبية
  listAll: (params?: Record<string, unknown>) => api.get('/quarterly-plans/', { params }),
};

export const specialistAssignmentsApi = {
  get: (studentId: number) => api.get(`/students/${studentId}/specialist-assignments/`),
  set: (studentId: number, assignments: Record<string, number | null>) =>
    api.put(`/students/${studentId}/specialist-assignments/`, { assignments }),
};

export const certificatesApi = {
  list: (params?: Record<string, unknown>) => api.get('/auth/certificates/', { params }),
  create: (data: FormData) =>
    api.post('/auth/certificates/', data, { headers: { 'Content-Type': 'multipart/form-data' } }),
  delete: (id: number) => api.delete(`/auth/certificates/${id}/`),
};

// ─────────────────────────────────────────────
// التقارير
// ─────────────────────────────────────────────
export const reportsApi = {
  attendance: (params: { date_from: string; date_to: string; branch?: string; student?: string }) =>
    api.get('/reports/attendance/', { params }),
  attendanceExport: (params: { date_from: string; date_to: string; branch?: string; student?: string }) =>
    api.get('/reports/attendance/export/', { params, responseType: 'blob' }),
};

// ─────────────────────────────────────────────
// Audit Logs
// ─────────────────────────────────────────────
export const auditLogsApi = {
  list: (params?: Record<string, unknown>) => api.get('/audit-logs/', { params }),
};

// ─────────────────────────────────────────────
// Attachments
// ─────────────────────────────────────────────
export const attachmentsApi = {
  list: (studentId: number) => api.get(`/students/${studentId}/attachments/`),
  upload: (studentId: number, data: FormData) =>
    api.post(`/students/${studentId}/attachments/`, data, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  delete: (studentId: number, id: number) =>
    api.delete(`/students/${studentId}/attachments/${id}/`),
};

// ─────────────────────────────────────────────
// Branch
// ─────────────────────────────────────────────
export interface Branch {
  id: number;
  name: string;
  city: string;
  location: string;
  phone: string;
  is_active: boolean;
  created_at: string;
  student_count: number;
}

// ─────────────────────────────────────────────
// إعدادات المركز
// ─────────────────────────────────────────────
export type WeekDay = 'sunday' | 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday';

export const WEEK_DAYS: { value: WeekDay; label: string }[] = [
  { value: 'sunday',    label: 'الأحد' },
  { value: 'monday',    label: 'الاثنين' },
  { value: 'tuesday',   label: 'الثلاثاء' },
  { value: 'wednesday', label: 'الأربعاء' },
  { value: 'thursday',  label: 'الخميس' },
  { value: 'friday',    label: 'الجمعة' },
  { value: 'saturday',  label: 'السبت' },
];

export interface SiteSettings {
  center_name_ar: string;
  center_name_en: string;
  phone: string;
  email: string;
  website: string;
  address: string;
  logo: string | null;
  weekly_off_days: WeekDay[];
  caseload_limit_per_shift: number;  // 0 = بلا حد
  updated_at: string;
}

// فصل دراسي وعطلة رسمية — لاحتساب أيام الدراسة المتوقعة بتقرير الحضور بشكل صحيح
export interface AcademicTerm {
  id: number;
  name: string;
  start_date: string;
  end_date: string;
  created_at: string;
}

export interface Holiday {
  id: number;
  name: string;
  start_date: string;
  end_date: string;
  created_at: string;
}

export type BusShiftType = 'morning' | 'evening';

export interface BusShift {
  id: number;
  bus: number;
  shift: BusShiftType;
  shift_display: string;
  driver: number | null;
  driver_name: string | null;
  supervisor: number | null;
  supervisor_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface Bus {
  id: number;
  chassis_number: string;
  plate_number: string;
  brand: string;
  manufacture_year: number;
  serial_number: string;
  branch: number;
  branch_name: string;
  shifts: BusShift[];
  registration_expiry: string;
  inspection_expiry: string;
  insurance_start: string | null;
  insurance_expiry: string | null;
  created_at: string;
  updated_at: string;
}

// «باصي» — السائق/مشرف الباص: أسماء طلاب فترته وعناوينهم فقط
export interface MyBusShift {
  id: number;
  shift: BusShiftType;
  shift_display: string;
  my_role: string;
  bus: { plate_number: string; brand: string; branch_name: string };
  driver_name: string | null;
  supervisor_name: string | null;
  students: { id: number; full_name: string; residence_address: string }[];
}

/** البيانات السرية (الهوية، تواصل وهويات أولياء الأمر، دراسة الحالة) — نفس قاعدة
 *  User.can_view_confidential بالخادم؛ الخادم يخفيها أصلًا، وهذا فقط لإخفاء الأزرار.
 *  (الدور مفحوص هنا أيضًا لأن جلسات الدخول القديمة ما فيها can_view_confidential) */
export const canSeeConfidential = (user?: { role?: string; is_admin?: boolean; can_view_confidential?: boolean; permissions?: { module: string; can_view: boolean }[] } | null) =>
  !!user && (user.is_admin || user.can_view_confidential || ['admin', 'manager', 'reception'].includes(user.role || '')
    || !!user.permissions?.some(p => p.module === 'confidential' && p.can_view));

/** السائق ومشرف الباص — يرون «باصي» فقط */
export const isBusCrew = (role?: string) => role === 'driver' || role === 'bus_supervisor';
/** طاقم النقل كله — ممنوع من بيانات المستفيدين */
export const isTransportStaff = (role?: string) => isBusCrew(role) || role === 'transport_officer';

export interface Classroom {
  id: number;
  name: string;
  branch: number;
  branch_name: string;
  teacher: number | null;
  teacher_name: string | null;
  student_count: number;
  /** معلم الفصل ربط حساب Zoho — شرط لجدولة حصة افتراضية */
  teacher_zoho_linked?: boolean;
  created_at: string;
  updated_at: string;
}

// ─────────────────────────────────────────────
// Virtual classes (Zoho Meeting)
// ─────────────────────────────────────────────
export type VirtualLiveState = 'upcoming' | 'live' | 'ended' | 'cancelled';

export interface SessionRecording {
  id: number;
  status: 'pending' | 'archived' | 'failed';
  status_display: string;
  size_bytes: number | null;
  recorded_at: string | null;
  archived_at: string | null;
  error: string;
  attempts: number;
}

export interface VirtualSession {
  id: number;
  classroom: number;
  classroom_name: string;
  branch_name: string;
  teacher_name: string | null;
  title: string;
  starts_at: string;
  ends_at: string;
  duration_minutes: number;
  status: 'scheduled' | 'cancelled';
  status_display: string;
  live_state: VirtualLiveState;
  zoho_meeting_key: string;
  zoho_join_url: string;
  zoho_password: string;
  recordings: SessionRecording[];
  recordings_checked_at: string | null;
  attendance_count: number;
  student_count: number;
  created_by_name: string | null;
  /** إيميل حساب Zoho المضيف، أو null = حساب المركز */
  host_email?: string | null;
  created_at: string;
}

export interface SessionAttendanceRow {
  student: number;
  student_name: string;
  file_number: string;
  attended: boolean;
  guardian_name?: string | null;
  first_joined_at?: string;
  last_joined_at?: string;
  join_count?: number;
}

export interface ZohoRecordingItem {
  recording_id: string;
  meeting_key: string;
  topic: string;
  recorded_at: string | null;
  date_label: string;
  file_size: string;
  imported: boolean;
  classroom_name: string | null;
}

// ─────────────────────────────────────────────
// Auth
// ─────────────────────────────────────────────
export type ModuleKey = 'students' | 'medical_file' | 'assessments' | 'reports' | 'attendance' | 'schedule' | 'buses' | 'classrooms' | 'individual_plans' | 'quarterly_plans' | 'virtual_classes' | 'confidential';

// الأقسام التخصصية الخمسة — قائمة ثابتة، تطابق Department.choices بالباك إند
export type Department = 'speech' | 'ot' | 'pt' | 'psych' | 'social';

export const DEPARTMENTS: { value: Department; label: string }[] = [
  { value: 'speech', label: 'النطق واللغة' },
  { value: 'ot',     label: 'العلاج الوظيفي' },
  { value: 'pt',     label: 'العلاج الطبيعي' },
  { value: 'psych',  label: 'النفسي وتعديل السلوك' },
  { value: 'social', label: 'الخدمة الاجتماعية' },
];

export interface ModulePermission {
  module: ModuleKey;
  can_view: boolean;
  can_edit: boolean;
  can_export: boolean;
  can_import: boolean;
}

export interface User {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  full_name: string;
  email: string;
  role: 'admin' | 'manager' | 'specialist' | 'reception' | 'viewer' | 'driver' | 'bus_supervisor' | 'transport_officer';
  role_display: string;
  can_write: boolean;
  can_delete: boolean;
  is_admin: boolean;
  can_view_confidential?: boolean;
  phone?: string;
  avatar?: string;
  is_active: boolean;
  created_at: string;
  permissions?: ModulePermission[];
  assigned_branch?: number | null;
  assigned_branch_name?: string | null;
  assigned_city?: string;
  department?: Department | null;
  department_display?: string | null;
}

export interface AuthTokens { access: string; refresh: string; }
export interface LoginResponse extends AuthTokens { user: User; }

// ─────────────────────────────────────────────
// Student
// ─────────────────────────────────────────────
export type StudentStatus =
  | 'pending' | 'active' | 'inactive'
  | 'graduated' | 'suspended' | 'transferred' | 'rejected';

export type Gender = 'male' | 'female';

export type DisabilityType =
  | 'intellectual' | 'autism' | 'down' | 'physical'
  | 'hearing' | 'visual' | 'speech' | 'learning'
  | 'behavioral' | 'multiple' | 'other' | '';

export type DisabilityDegree = 'mild' | 'moderate' | 'severe' | 'profound' | '';

// كل نوع إعاقة له درجته الخاصة (بدل درجة واحدة عامة تنطبق على كل الأنواع)
export interface DisabilityEntry {
  type: string;
  degree?: DisabilityDegree | string;
}

export type EducationalLevel =
  | 'none' | 'kindergarten' | 'elementary' | 'intermediate'
  | 'secondary' | 'university' | 'special' | '';

export type ReferralSource =
  | 'hospital' | 'school' | 'family' | 'ngo'
  | 'ministry' | 'specialist' | 'other' | '';

export type PaymentType = 'paid' | 'free';

export interface Student {
  id: number;
  file_number: string;
  branch?: number | null;
  branch_name?: string | null;
  bus?: number | null;
  bus_display?: string | null;
  bus_shift?: BusShiftType | '';
  bus_shift_display?: string | null;
  study_shift?: BusShiftType;
  study_shift_display?: string;
  residence_address?: string;
  classroom?: number | null;
  classroom_name?: string | null;
  first_name: string;
  middle_name: string;
  grandfather_name: string;
  family_name: string;
  full_name: string;
  national_id: string;
  date_of_birth: string;
  age: number;
  gender: Gender;
  gender_display: string;
  nationality: string;
  photo?: string | null;
  // إعاقة
  disability_type?: DisabilityEntry[];
  disability_type_display?: string;
  diagnosis?: string;
  iq_score?: number | null;
  // تعليم
  educational_level?: EducationalLevel;
  educational_level_display?: string;
  school_name?: string;
  grade?: string;
  // إحالة
  referral_source?: ReferralSource;
  referral_source_display?: string;
  referral_source_detail?: string;
  // حالة
  status: StudentStatus;
  status_display: string;
  payment_type: PaymentType;
  payment_type_display: string;
  registration_date: string;
  notes?: string;
  rejection_reason?: string;
  created_at: string;
  updated_at: string;
  created_by?: number | null;
  created_by_name?: string;
  primary_guardian?: { name: string; phone: string } | null;
  // Nested (detail only)
  guardians?: Guardian[];
  family_info?: FamilyInfo | null;
  attachments?: StudentAttachment[];
  specialist_assignments?: StudentSpecialistAssignment[];
}

export interface StudentFormData {
  first_name: string;
  middle_name: string;
  grandfather_name: string;
  family_name: string;
  national_id: string;
  date_of_birth: string;
  gender: Gender | '';
  nationality: string;
  photo?: File | null;
  // إعاقة
  disability_type?: DisabilityEntry[];
  diagnosis?: string;
  iq_score?: number | string;
  // تعليم
  educational_level?: EducationalLevel;
  school_name?: string;
  grade?: string;
  // إحالة
  referral_source?: ReferralSource;
  referral_source_detail?: string;
  // نقل
  bus?: number | string;
  bus_shift?: BusShiftType | '';
  residence_address?: string;
  study_shift?: BusShiftType;
  classroom?: number | string;
  // حالة
  status: StudentStatus;
  payment_type?: PaymentType;
  registration_date: string;
  notes?: string;
}

// ─────────────────────────────────────────────
// Guardian
// ─────────────────────────────────────────────
export type Relationship =
  | 'father' | 'mother' | 'brother' | 'sister'
  | 'grandfather' | 'grandmother' | 'uncle' | 'aunt' | 'other';

export interface Guardian {
  id: number;
  student: number;
  full_name: string;
  relationship: Relationship;
  relationship_display: string;
  national_id?: string;
  phone: string;
  phone_alt?: string;
  email?: string;
  address?: string;
  is_primary_contact: boolean;
  notes?: string;
  created_at: string;
}

export interface GuardianFormData {
  full_name: string;
  relationship: Relationship | '';
  national_id?: string;
  phone: string;
  phone_alt?: string;
  email?: string;
  address?: string;
  is_primary_contact: boolean;
  notes?: string;
}

// ─────────────────────────────────────────────
// Family Info
// ─────────────────────────────────────────────
export interface FamilyInfo {
  id: number;
  student: number;
  family_size: number;
  sibling_order: number;
  parents_status: string;
  parents_status_display: string;
  income_range?: string;
  income_range_display?: string;
  monthly_income?: number | null;
  housing_type?: string;
  housing_type_display?: string;
  other_special_needs: boolean;
  social_notes?: string;
  created_at: string;
}

export interface FamilyFormData {
  family_size: number | '';
  sibling_order: number | '';
  parents_status: string;
  income_range?: string;
  monthly_income?: number | '';
  housing_type?: string;
  other_special_needs?: boolean;
  social_notes?: string;
}

// ─────────────────────────────────────────────
// Attachment
// ─────────────────────────────────────────────
export interface StudentAttachment {
  id: number;
  student: number;
  attachment_type: string;
  attachment_type_display: string;
  file: string;
  name: string;
  uploaded_by?: number;
  uploaded_by_name?: string;
  created_at: string;
}

// ─────────────────────────────────────────────
// Attendance
// ─────────────────────────────────────────────
export type AttendanceStatus =
  | 'present' | 'absent' | 'late' | 'excused_absence' | 'early_leave';

export interface Attendance {
  id: number;
  student: number;
  student_name: string;
  branch?: number | null;
  branch_name?: string | null;
  attendance_date: string;
  check_in_time?: string | null;
  check_out_time?: string | null;
  status: AttendanceStatus;
  status_display: string;
  absence_reason?: string;
  late_reason?: string;
  early_leave_reason?: string;
  guardian_notified: boolean;
  notification_notes?: string;
  notes?: string;
  recorded_by?: number | null;
  recorded_by_name?: string | null;
  updated_by?: number | null;
  created_at: string;
  updated_at: string;
}

// Row returned by GET /api/attendance/sheet/
export interface AttendanceSheetRow {
  student_id: number;
  student_name: string;
  file_number: string;
  branch_id: number | null;
  branch_name: string | null;
  attendance: Attendance | null;
}

export interface AttendanceFormData {
  attendance_date: string;
  status: AttendanceStatus;
  check_in_time?: string;
  check_out_time?: string;
  absence_reason?: string;
  late_reason?: string;
  early_leave_reason?: string;
  guardian_notified?: boolean;
  notification_notes?: string;
  notes?: string;
  branch?: number | null;
}

// ─────────────────────────────────────────────
// الجدول الدراسي
// ─────────────────────────────────────────────
export type ScheduleDay = 'sunday' | 'monday' | 'tuesday' | 'wednesday' | 'thursday';

export const SCHEDULE_DAYS: { value: ScheduleDay; label: string }[] = [
  { value: 'sunday',    label: 'الأحد' },
  { value: 'monday',    label: 'الاثنين' },
  { value: 'tuesday',   label: 'الثلاثاء' },
  { value: 'wednesday', label: 'الأربعاء' },
  { value: 'thursday',  label: 'الخميس' },
];

// صفوف الجدول لكل فترة — نفس النموذج الورقي: 8 حصص نصف ساعة، بريك بالمنتصف
// وأعمال مكتبية بالنهاية. يجب أن تطابق SCHEDULE_SHIFTS في models.py
export type ScheduleRowKind = 'session' | 'break' | 'office';

export interface ScheduleRow {
  start: string;
  label: string;
  kind: ScheduleRowKind;
}

export const SCHEDULE_ROW_KIND_LABELS: Record<Exclude<ScheduleRowKind, 'session'>, string> = {
  break: 'بريك',
  office: 'أعمال مكتبية',
};

export const SCHEDULE_SHIFTS: { value: BusShiftType; label: string; rows: ScheduleRow[] }[] = [
  {
    value: 'morning', label: 'صباحي',
    rows: [
      { start: '06:30:00', label: '6:30 – 7:00',   kind: 'session' },
      { start: '07:00:00', label: '7:00 – 7:30',   kind: 'session' },
      { start: '07:30:00', label: '7:30 – 8:00',   kind: 'session' },
      { start: '08:00:00', label: '8:00 – 8:30',   kind: 'session' },
      { start: '08:30:00', label: '8:30 – 9:00',   kind: 'break' },
      { start: '09:00:00', label: '9:00 – 9:30',   kind: 'session' },
      { start: '09:30:00', label: '9:30 – 10:00',  kind: 'session' },
      { start: '10:00:00', label: '10:00 – 10:30', kind: 'session' },
      { start: '10:30:00', label: '10:30 – 11:00', kind: 'session' },
      { start: '11:00:00', label: '11:00 – 11:30', kind: 'office' },
    ],
  },
  {
    value: 'evening', label: 'مسائي',
    rows: [
      { start: '12:30:00', label: '12:30 – 1:00', kind: 'session' },
      { start: '13:00:00', label: '1:00 – 1:30',  kind: 'session' },
      { start: '13:30:00', label: '1:30 – 2:00',  kind: 'session' },
      { start: '14:00:00', label: '2:00 – 2:30',  kind: 'session' },
      { start: '14:30:00', label: '2:30 – 3:00',  kind: 'break' },
      { start: '15:00:00', label: '3:00 – 3:30',  kind: 'session' },
      { start: '15:30:00', label: '3:30 – 4:00',  kind: 'session' },
      { start: '16:00:00', label: '4:00 – 4:30',  kind: 'session' },
      { start: '16:30:00', label: '4:30 – 5:00',  kind: 'session' },
      { start: '17:00:00', label: '5:00 – 5:30',  kind: 'office' },
    ],
  },
];

export const shiftRows = (shift: BusShiftType | '' | undefined | null): ScheduleRow[] =>
  (SCHEDULE_SHIFTS.find(s => s.value === shift) || SCHEDULE_SHIFTS[0]).rows;

export const shiftSessions = (shift: BusShiftType | '' | undefined | null): ScheduleRow[] =>
  shiftRows(shift).filter(r => r.kind === 'session');

/** كل صفوف الفترتين — لعرض وقت أي حصة (حتى القديمة خارج أوقات الحصص) */
export const scheduleTimeLabel = (start: string): string =>
  SCHEDULE_SHIFTS.flatMap(s => s.rows).find(r => r.start === start)?.label || start.slice(0, 5);

export type ScheduleSheetShifts = BusShiftType | 'both';

/** «جدولي» — الخانات: {"sunday|06:30": "نص"} */
export interface SpecialistScheduleSheet {
  shifts: ScheduleSheetShifts;
  cells: Record<string, string>;
  updated_at: string | null;
  updated_by_name: string;
  term_name: string;
}

export interface ScheduleSlot {
  id: number;
  student: number;
  student_name: string;
  day: ScheduleDay;
  day_display: string;
  start_time: string;
  subject: string;
  specialist?: number | null;
  specialist_name?: string | null;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface ScheduleSlotFormData {
  day: ScheduleDay;
  start_time: string;
  subject: string;
  specialist?: number | null;
  notes?: string;
}

// ─────────────────────────────────────────────
// الخطة الشهرية
// ─────────────────────────────────────────────
export type PlanDomain =
  | 'social' | 'independence' | 'cognitive'
  | 'communication' | 'perceptual' | 'motor';

export const PLAN_DOMAINS: { value: PlanDomain; label: string }[] = [
  { value: 'social',        label: 'الاجتماعي' },
  { value: 'independence',  label: 'الاستقلالي' },
  { value: 'cognitive',     label: 'المعرفي' },
  { value: 'communication', label: 'التواصل' },
  { value: 'perceptual',    label: 'الإدراكي' },
  { value: 'motor',         label: 'الحركي' },
];

export interface PlanGoal {
  id: number;
  domain: PlanDomain;
  domain_display: string;
  goals_text: string;
}

export interface PlanAttachment {
  id: number;
  plan: number;
  file: string;
  uploaded_by?: number | null;
  uploaded_by_name?: string | null;
  created_at: string;
}

export interface Plan {
  id: number;
  student: number;
  student_name: string;
  teacher?: number | null;
  teacher_name?: string | null;
  start_date: string;
  end_date: string;
  goals: PlanGoal[];
  attachments: PlanAttachment[];
  created_by?: number | null;
  created_by_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlanFormData {
  teacher?: number | string | null;
  start_date: string;
  end_date: string;
  goals: { domain: PlanDomain; goals_text: string }[];
}

// ─────────────────────────────────────────────
// الخطة الفردية
// ─────────────────────────────────────────────
// المجال صار نص حر يضيفه المعلم بنفسه — هذي بس مجالات افتراضية جاهزة تُقترح
// عند إنشاء خطة جديدة (نقطة بداية)، مو قائمة مقفولة.
export const INDIVIDUAL_PLAN_DEFAULT_DOMAINS = [
  'الإدراكي', 'الحركي الدقيق', 'الحركي الكبير',
  'الاجتماعي', 'الاستقلالي', 'الانتباه والتركيز', 'التخاطب',
];

export type IndividualPlanEvaluation = 'achieved' | 'partial' | 'not_achieved' | 'not_applicable' | '';

export const INDIVIDUAL_PLAN_EVALUATIONS: { value: IndividualPlanEvaluation; label: string }[] = [
  { value: '',               label: '-- بدون تقييم --' },
  { value: 'achieved',       label: 'تحقق' },
  { value: 'partial',        label: 'نوعًا ما' },
  { value: 'not_achieved',   label: 'لم يتحقق' },
  { value: 'not_applicable', label: 'لم يطبق' },
];

export interface IndividualPlanSubGoal {
  id: number;
  text: string;
  post_evaluation: IndividualPlanEvaluation;
  post_evaluation_display?: string | null;
  order: number;
  achieved_date?: string | null;
}

export interface IndividualPlanGoal {
  id: number;
  domain: string;
  goal_text: string;
  start_date: string | null;
  end_date: string | null;
  post_evaluation: IndividualPlanEvaluation;
  post_evaluation_display?: string | null;
  /** المختص اختار التقييم يدويًا بدل الحساب التلقائي من الأهداف الفرعية */
  post_evaluation_manual: boolean;
  order: number;
  achieved_date?: string | null;
  sub_goals: IndividualPlanSubGoal[];
}

export interface IndividualPlan {
  id: number;
  student: number;
  student_name: string;
  notes?: string;
  goals: IndividualPlanGoal[];
  teacher_name?: string | null;
  created_by?: number | null;
  created_by_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface IndividualPlanGoalFormData {
  id?: number;
  domain: string;
  goal_text: string;
  start_date: string | null;
  end_date: string | null;
  post_evaluation: IndividualPlanEvaluation;
  post_evaluation_manual: boolean;
  order: number;
  sub_goals: { id?: number; text: string; post_evaluation: IndividualPlanEvaluation; order: number }[];
}

// نموذج تحليل الأهداف — شهر متابعة يومية (20 يوم دراسي) لهدف واحد،
// بنوده الأهداف الفرعية (أو الهدف نفسه بمفتاح "goal" لو ما له أهداف فرعية)
export type GoalAnalysisLevel = 0 | 1 | 2 | 3 | 4;

export const GOAL_ANALYSIS_LEVELS: { value: Exclude<GoalAnalysisLevel, 0>; label: string }[] = [
  { value: 1, label: 'مستقل (أنجز)' },
  { value: 2, label: 'إيمائية' },
  { value: 3, label: 'مساعدة لفظية' },
  { value: 4, label: 'مساعدة جزئية' },
];

export const GOAL_ANALYSIS_GOAL_ROW = 'goal';

export interface GoalAnalysisSheet {
  id: number;
  plan: number;
  goal: number;
  start_date: string;
  ratings: Record<string, GoalAnalysisLevel[]>;
  teaching_aids: string;
  teacher_note: string;
  created_at: string;
  updated_at: string;
}

export interface IndividualPlanFormData {
  notes?: string;
  goals: IndividualPlanGoalFormData[];
}

// ─────────────────────────────────────────────
// الخطة الفصلية — نفس هيكل الخطة الفردية + فترة فصلية ومختص مسؤول
// ─────────────────────────────────────────────
export interface QuarterlyPlanSubGoal {
  id?: number;
  text: string;
  post_evaluation: IndividualPlanEvaluation;
  post_evaluation_display?: string | null;
  order: number;
}

export interface QuarterlyPlanGoal {
  id: number;
  domain: string;
  goal_text: string;
  start_date: string | null;
  end_date: string | null;
  post_evaluation: IndividualPlanEvaluation;
  post_evaluation_display?: string | null;
  /** المختص اختار التقييم يدويًا بدل الحساب التلقائي من الأهداف الفرعية */
  post_evaluation_manual: boolean;
  order: number;
  sub_goals: QuarterlyPlanSubGoal[];
}

/** نفس منطق QuarterlyPlanGoal.evaluation_from_sub_goals في الخادم — null = لا أهداف فرعية */
export function evaluationFromSubGoals(evals: IndividualPlanEvaluation[]): IndividualPlanEvaluation | null {
  if (evals.length === 0) return null;
  const rated = evals.filter(e => e);
  const applicable = rated.filter(e => e !== 'not_applicable');
  if (rated.length === 0) return '';
  if (applicable.length === 0) return rated.length === evals.length ? 'not_applicable' : '';
  if (rated.length === evals.length && applicable.every(e => e === 'achieved')) return 'achieved';
  if (applicable.some(e => e === 'achieved' || e === 'partial')) return 'partial';
  return 'not_achieved';
}

export interface QuarterlyPlan {
  id: number;
  student: number;
  student_name: string;
  specialist?: number | null;
  specialist_name?: string | null;
  specialist_department?: string | null;
  start_date: string;
  end_date: string;
  report_date?: string | null;
  supervisor_name?: string;
  notes?: string;
  goals: QuarterlyPlanGoal[];
  created_by?: number | null;
  created_by_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface QuarterlyPlanGoalFormData {
  domain: string;
  goal_text: string;
  start_date: string | null;
  end_date: string | null;
  post_evaluation: IndividualPlanEvaluation;
  post_evaluation_manual: boolean;
  order: number;
  sub_goals: { text: string; post_evaluation: IndividualPlanEvaluation; order: number }[];
}

export interface QuarterlyPlanFormData {
  specialist?: number | string | null;
  start_date: string;
  end_date: string;
  notes?: string;
  goals: QuarterlyPlanGoalFormData[];
}

// ─────────────────────────────────────────────
// تكليفات الأخصائيين وملف الإنجاز المهني
// ─────────────────────────────────────────────
export interface StudentSpecialistAssignment {
  id: number;
  student: number;
  department: Department;
  department_display?: string;
  specialist: number;
  specialist_name?: string;
  assigned_by?: number | null;
  assigned_at: string;
}

export interface SpecialistCertificate {
  id: number;
  specialist: number;
  title: string;
  issuing_body?: string;
  date?: string | null;
  file: string;
  created_at: string;
}

// حصة جماعية — تجميع سجلات الجدول الفردية حسب (اليوم، الوقت، المادة، الأخصائي)
export interface ScheduleClassMember {
  slot_id: number;
  student_id: number;
  student_name: string;
}

export interface ScheduleClassGroup {
  day: ScheduleDay;
  day_display: string;
  start_time: string;
  subject: string;
  specialist?: number | null;
  specialist_name?: string | null;
  students: ScheduleClassMember[];
  student_count: number;
}

export interface ScheduleBulkCreateData {
  student_ids: number[];
  day: ScheduleDay;
  start_time: string;
  subject: string;
  specialist?: number | null;
  notes?: string;
}

export interface ScheduleBulkCreateResult {
  created: number;
  skipped: number;
  errors: { student_id: number; student_name: string; reason: string }[];
}

// ─────────────────────────────────────────────
// الملف الطبي
// ─────────────────────────────────────────────
export interface StudentMedicalProfile {
  id: number;
  student: number;
  height_cm: number | null;
  weight_kg: number | null;
  chronic_disease: string;
  medical_allergy: string;
  food_allergy: string;
  has_seizures: boolean;
  uses_nebulizer: boolean;
  notes: string;
  created_at: string;
  updated_at: string;
}

export type MedicalVisitStatus = 'stable' | 'unstable';

export interface MedicalVisit {
  id: number;
  student: number;
  visit_date: string;
  status: MedicalVisitStatus;
  status_display: string;
  temperature?: number | string | null;
  notes?: string;
  evaluated_by?: number | null;
  evaluated_by_name?: string | null;
  created_at: string;
}

export interface Medication {
  id: number;
  student: number;
  name: string;
  dose?: string;
  frequency?: string;
  notes?: string;
  is_active: boolean;
  created_at: string;
}

export interface MedicationAdministration {
  id: number;
  medication: number;
  medication_name: string;
  dose: string;
  given: boolean;
  given_at?: string | null;
  notes?: string;
}

export interface DailyMedicalCheckIn {
  id: number;
  student: number;
  student_name: string;
  check_date: string;
  check_time: string | null;
  blood_pressure_systolic?: number | null;
  blood_pressure_diastolic?: number | null;
  blood_sugar?: number | null;
  weight_kg?: number | null;
  temperature?: number | null;
  pulse?: number | null;
  notes?: string;
  checked_by?: number | null;
  checked_by_name?: string | null;
  medication_records: MedicationAdministration[];
  created_at: string;
  updated_at: string;
}

export interface MedicalSheetRow {
  student_id: number;
  student_name: string;
  file_number: string;
  active_medications_count: number;
  checkin: DailyMedicalCheckIn | null;
}

// ─────────────────────────────────────────────
// المقاييس والخطط الدراسية
// ─────────────────────────────────────────────
export type ScaleOptionKind = 'pre' | 'post';

export interface AssessmentScaleOption {
  id: number;
  kind: ScaleOptionKind;
  label: string;
  order: number;
}

export interface AssessmentQuestion {
  id: number;
  text: string;
  order: number;
}

export interface AssessmentSection {
  id: number;
  name: string;
  order: number;
  questions: AssessmentQuestion[];
}

// قائمة مكتبة المقاييس (خفيف)
export interface AssessmentListItem {
  id: number;
  name: string;
  description: string;
  is_active: boolean;
  section_count: number;
  question_count: number;
  created_at: string;
}

// قراءة كاملة لمقياس — لعرض/تعبئة نموذج التقييم
export interface AssessmentDetail {
  id: number;
  name: string;
  description: string;
  is_active: boolean;
  sections: AssessmentSection[];
  questions: AssessmentQuestion[]; // أسئلة بلا قسم
  pre_options: AssessmentScaleOption[];
  post_options: AssessmentScaleOption[];
}

// بناء/تعديل مقياس (مدير فقط) — نفس بنية القراءة تقريبًا لكن قابلة للإرسال
export interface AssessmentBuilderData {
  id?: number;
  name: string;
  description: string;
  is_active: boolean;
  sections: {
    id?: number;
    name: string;
    order: number;
    questions: { id?: number; text: string; order: number }[];
  }[];
  scale_options: { id?: number; kind: ScaleOptionKind; label: string; order: number }[];
}

export interface StudentAssessmentAnswer {
  id: number;
  question: number;
  question_text: string;
  pre_rating: number | null;
  pre_rating_label: string | null;
  plan_text: string;
  post_rating: number | null;
  post_rating_label: string | null;
  updated_at: string;
}

export interface StudentAssessment {
  id: number;
  student: number;
  student_name: string;
  assessment: number;
  assessment_name: string;
  started_by?: number | null;
  started_by_name?: string | null;
  started_at: string;
  notes?: string;
  answers: StudentAssessmentAnswer[];
  created_at: string;
  updated_at: string;
}

export interface StudentAssessmentAnswerInput {
  question: number;
  pre_rating?: number | null;
  plan_text?: string;
  post_rating?: number | null;
}

export interface StudentAssessmentFormData {
  assessment: number;
  started_at: string;
  notes?: string;
  answers?: StudentAssessmentAnswerInput[];
}

// ─────────────────────────────────────────────
// التقارير
// ─────────────────────────────────────────────
export interface AttendanceReportSummary {
  total: number;
  present: number;
  absent: number;
  late: number;
  excused_absence: number;
  early_leave: number;
  attendance_rate: number;
  student_count: number;
  expected_days: number;
}

export interface AttendanceReportStudentRow {
  student_id: number;
  student_name: string;
  file_number: string;
  branch_name: string | null;
  total: number;
  present: number;
  absent: number;
  late: number;
  excused_absence: number;
  early_leave: number;
  attendance_rate: number;
}

export interface AttendanceReport {
  date_from: string;
  date_to: string;
  summary: AttendanceReportSummary;
  by_student: AttendanceReportStudentRow[];
}

// ─────────────────────────────────────────────
// API Pagination
// ─────────────────────────────────────────────
export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

// ─────────────────────────────────────────────
// Filters
// ─────────────────────────────────────────────
export interface StudentFilters {
  search?: string;
  status?: StudentStatus | '';
  gender?: Gender | '';
  payment_type?: PaymentType | '';
  disability_type?: DisabilityType;
  branch?: number | string;
  nationality?: string;
  registration_from?: string;
  registration_to?: string;
  page?: number;
  ordering?: string;
}

export interface ZohoConnectStatus {
  connected: boolean;
  available: boolean;
  email?: string;
  connected_at?: string;
}

// ── الخطة الشهرية للأخصائي (نموذج ورقي: المجال | م | الهدف) ─────────────────
export interface SpecialistMonthlyPlanRow {
  domain: string;
  goal: string;
}

export interface SpecialistMonthlyPlan {
  id: number;
  student: number;
  student_name: string;
  department: Department;
  department_display?: string;
  number: number;
  specialist?: number | null;
  specialist_name?: string | null;
  start_date: string;
  end_date: string;
  rows: SpecialistMonthlyPlanRow[];
  has_report?: boolean;
  created_at: string;
  updated_at: string;
}

// ── التقرير الشهري للأخصائي — واحد لكل خطة شهرية ──────────────────────────────
export type MonthlyReportRating = '' | '1' | '2' | '3';

export const MONTHLY_REPORT_RATINGS: { value: Exclude<MonthlyReportRating, ''>; label: string; short: string }[] = [
  { value: '1', label: 'أنجز',                 short: 'أنجز' },
  { value: '2', label: 'أنجز بمساعدة',          short: 'بمساعدة' },
  { value: '3', label: 'الطفل في طور التدريب', short: 'طور التدريب' },
];

export interface SpecialistMonthlyReportRow {
  domain: string;
  goal: string;
  rating: MonthlyReportRating;
}

export interface SpecialistMonthlyReport {
  plan: number;
  exists: boolean;
  rows: SpecialistMonthlyReportRow[];
  recommendations: string;
  updated_at: string | null;
  updated_by_name: string;
}

// ── تقييم العلاج الوظيفي للأطفال ─────────────────────────────────────────────
export interface OTAssessment {
  id: number;
  student: number;
  student_name: string;
  assessment_date: string;
  specialist: number | null;
  specialist_name: string;
  lang: 'ar' | 'en';
  data: Record<string, string | string[]>;
  created_at: string;
  updated_at: string;
}

// ── سجل الجلسات — 36 خانة لكل مستفيد بكل قسم ─────────────────────────────────
export type SessionType = 'basic' | 'comp' | 'absent' | 'remote' | 'holiday';

export const SESSION_TYPES: { value: SessionType; label: string; bg: string; fg: string; counted: boolean }[] = [
  { value: 'basic',   label: 'جلسة المستفيد الأساسية', bg: '#c7ead2', fg: '#14532d', counted: true },
  { value: 'comp',    label: 'جلسة بديلة تعويضية',    bg: '#fde68a', fg: '#713f12', counted: true },
  { value: 'absent',  label: 'غياب المستفيد عن الجلسة', bg: '#f9b4b4', fg: '#7f1d1d', counted: false },
  { value: 'remote',  label: 'جلسة عن بُعد',          bg: '#ddd6fe', fg: '#4c1d95', counted: true },
  { value: 'holiday', label: 'إجازة',                 bg: '#bae6fd', fg: '#0c4a6e', counted: false },
];
export const SESSION_LOG_CELLS = 36;

export interface SessionLogCell {
  date: string;
  type: SessionType;
}

export interface SessionLogRow {
  student: number;
  student_name: string;
  file_number: string;
  study_shift: BusShiftType;
  status: string;
  cells: (SessionLogCell | null)[];
  note: string;
  updated_at: string | null;
}

// ── نموذج المتابعة اليومية ──────────────────────────────────────────────────
export type FollowUpResponse = 'response' | 'no_response' | '';

export interface DailyFollowUpRow {
  date: string;
  treatment: string;
  response: FollowUpResponse;
}

export interface DailyFollowUpStudent {
  student: number;
  student_name: string;
  file_number: string;
  study_shift: BusShiftType;
  rows: DailyFollowUpRow[];
  updated_at: string | null;
}

export interface DailyFollowUpResponse {
  term: number | null;
  terms: { id: number; name: string; start_date: string; end_date: string }[];
  has_unassigned: boolean;
  students: DailyFollowUpStudent[];
}

export interface SessionLogResponse {
  term: number | null;
  terms: { id: number; name: string; start_date: string; end_date: string }[];
  has_unassigned: boolean;
  rows: SessionLogRow[];
}

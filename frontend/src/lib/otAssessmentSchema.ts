// نموذج «تقييم العلاج الوظيفي للأطفال» — نفس أقسام النموذج الورقي بالعربي والإنجليزي.
// الإجابات تُحفظ بمفاتيح ثابتة (لا تعتمد على اللغة)، فتغيير لغة النموذج لا يغيّر البيانات.

export type OTLang = 'ar' | 'en';
export interface T { en: string; ar: string }
export interface Opt { value: string; label: T }

// المحرّك مشترك بين نماذج التقييم (العلاج الوظيفي، العلاج الطبيعي، …)
export type OTField = (
  | { kind: 'text'; key: string; label: T; multiline?: boolean; input?: 'date' }
  /** اختيار متعدد — otherKey: خانة نص تظهر عند اختيار «أخرى» */
  | { kind: 'checks'; key: string; label?: T; options: Opt[]; otherKey?: string; columns?: number }
  /** اختيار واحد — otherKey: خانة نص تظهر عند اختيار إحدى قيم otherOn (افتراضيًا «other») */
  | { kind: 'choice'; key: string; label: T; options: Opt[]; otherKey?: string; otherOn?: string[] }
  /** صفوف تقييم (ضعيف/مقبول/جيد أو نعم/لا أو options مخصصة) — المفتاح لكل صف */
  | { kind: 'ratings'; scale?: 'pfg' | 'yn'; options?: Opt[]; rows: Opt[] }
  /** جدول خانات نص: صفوف × أعمدة — المفتاح `${key}.${row}.${col}` */
  | { kind: 'grid'; key: string; rows: Opt[]; cols: Opt[]; corner?: T }
  /** صف واحد من خانات النص — المفتاح `${key}.${col}` */
  | { kind: 'textRow'; key: string; cols: Opt[]; multiline?: boolean }
  /** تقييم يمين/يسار لكل صف — المفتاح `${key}.${row}.right|left` */
  | { kind: 'sideRatings'; key: string; rows: Opt[] }
) & { /** ملاحظة صغيرة تحت الحقل (مفتاح التدرّج مثلًا) */ hint?: T };

export interface OTSection { key: string; title: T; fields: OTField[] }

/** تعريف نموذج تقييم كامل */
export interface AssessmentDef {
  title: T;
  therapist: T;
  /** السطر الثاني بالتوقيعات أسفل الورقة */
  secondSign: T;
  sections: OTSection[];
}

export type OTData = Record<string, string | string[]>;

const t = (en: string, ar: string): T => ({ en, ar });
const o = (value: string, en: string, ar: string): Opt => ({ value, label: t(en, ar) });

export const PFG: Opt[] = [o('poor', 'Poor', 'ضعيف'), o('fair', 'Fair', 'مقبول'), o('good', 'Good', 'جيد')];
export const YN: Opt[] = [o('yes', 'Yes', 'نعم'), o('no', 'No', 'لا')];
export const SIDES: Opt[] = [o('right', 'Right', 'يمين'), o('left', 'Left', 'يسار')];
const UE: Opt[] = [o('rue', 'RUE', 'الطرف العلوي الأيمن (RUE)'), o('lue', 'LUE', 'الطرف العلوي الأيسر (LUE)')];

export const OT_TITLE = t('Occupational therapy pediatric assessment', 'تقييم العلاج الوظيفي للأطفال');
export const OT_UI = {
  date: t('Date of assessment', 'تاريخ التقييم'),
  name: t('Name', 'الاسم'),
  therapist: t('Occupational therapist', 'أخصائي/ة العلاج الوظيفي'),
  supervisor: t('Educational supervisor', 'المشرفة التربوية'),
  comment: t('Comment', 'ملاحظات'),
  other: t('Other (specify)', 'أخرى (حدّد)'),
};

export const OT_SECTIONS: OTSection[] = [
  {
    key: 'subjective',
    title: t('Subjective information', 'المعلومات الذاتية'),
    fields: [
      { kind: 'text', key: 'source', label: t('Source of information', 'مصدر المعلومات') },
      { kind: 'text', key: 'diagnosis', label: t('Diagnosis', 'التشخيص'), multiline: true },
      { kind: 'text', key: 'family_goals', label: t('Family expectation and goals', 'توقعات الأسرة وأهدافها'), multiline: true },
      {
        kind: 'checks', key: 'equipment', label: t('Equipment in use', 'الأدوات المستخدمة'), otherKey: 'equipment_other', columns: 3,
        options: [
          o('wheelchair', 'Wheelchair', 'كرسي متحرك'),
          o('car_seat', 'Car seat', 'مقعد السيارة'),
          o('feeding_chair', 'Feeding chair', 'كرسي التغذية'),
          o('commode', 'Commode', 'كرسي الحمام'),
          o('shower_chair', 'Shower chair', 'كرسي الاستحمام'),
          o('splint', 'Splint or any orthosis', 'جبيرة أو جهاز تقويمي'),
          o('walker', 'Walker', 'مشّاية'),
          o('normal', 'Normal', 'لا يحتاج (طبيعي)'),
          o('other', 'Other', 'أخرى'),
        ],
      },
    ],
  },
  {
    key: 'behavior',
    title: t('1. Objective information — General behavior', '١. المعلومات الموضوعية — السلوك العام'),
    fields: [
      {
        kind: 'ratings', scale: 'pfg', rows: [
          o('attention_span', 'Attention span', 'مدى الانتباه'),
          o('concentration', 'Concentration', 'التركيز'),
          o('impulse_control', 'Impulse control', 'التحكم في الاندفاع'),
          o('endurance', 'Endurance', 'التحمّل'),
          o('eye_contact', 'Eye contact', 'التواصل البصري'),
        ],
      },
      {
        kind: 'ratings', scale: 'yn', rows: [
          o('self_injurious', 'Self-injurious behavior', 'سلوك إيذاء الذات'),
          o('stereotype', 'Stereotype behavior', 'سلوك نمطي'),
        ],
      },
    ],
  },
  {
    key: 'musculoskeletal',
    title: t('2. Musculoskeletal', '٢. الجهاز العضلي الهيكلي'),
    fields: [
      {
        kind: 'grid', key: 'msk', rows: UE, cols: [
          o('prom', 'PROM', 'المدى الحركي السلبي (PROM)'),
          o('arom', 'AROM', 'المدى الحركي النشط (AROM)'),
          o('strength', 'Muscle strength', 'قوة العضلات'),
        ],
      },
      {
        kind: 'choice', key: 'tone', label: t('Tone', 'التوتر العضلي'), options: [
          o('hypotonic', 'Hypotonic', 'منخفض (Hypotonic)'),
          o('normotonic', 'Normotonic', 'طبيعي (Normotonic)'),
          o('hypertonic', 'Hypertonic', 'مرتفع (Hypertonic)'),
        ],
      },
      { kind: 'text', key: 'msk_specify', label: t('Specify', 'توضيح') },
    ],
  },
  {
    key: 'sensation',
    title: t('3. Sensation', '٣. الإحساس'),
    fields: [
      {
        kind: 'grid', key: 'sensation', corner: t('Sensation', 'الإحساس'), rows: UE, cols: [
          o('light_touch', 'Light touch', 'اللمس الخفيف'),
          o('sharp_dull', 'Sharp / dull', 'حاد / كليل'),
          o('deep_pressure', 'Deep pressure', 'الضغط العميق'),
          o('stereognosis', 'Stereognosis', 'التعرّف باللمس'),
          o('proprioception', 'Proprioception', 'الإحساس بوضع الجسم'),
        ],
      },
    ],
  },
  {
    key: 'vision',
    title: t('4. Vision', '٤. البصر'),
    fields: [
      {
        kind: 'textRow', key: 'vision', cols: [
          o('tracking', 'Visual tracking', 'التتبع البصري'),
          o('field', 'Visual field', 'المجال البصري'),
          o('perception', 'Visual perception', 'الإدراك البصري'),
          o('acuity', 'Visual acuity', 'حدة البصر'),
        ],
      },
    ],
  },
  {
    key: 'cognitive',
    title: t('5. Cognitive issues', '٥. الجوانب المعرفية'),
    fields: [
      {
        kind: 'checks', key: 'cognitive', otherKey: 'cognitive_other', columns: 2, options: [
          o('memory', 'Memory', 'الذاكرة'),
          o('confusion', 'Confusion', 'التشوّش'),
          o('problem_solving', 'Problem solving', 'حل المشكلات'),
          o('impaired_judgment', 'Impaired judgment', 'ضعف الحكم'),
          o('identify_risk', 'Identify risk', 'إدراك الخطر'),
          o('other', 'Other', 'أخرى'),
        ],
      },
    ],
  },
  {
    key: 'gross_motor',
    title: t('6. Gross motor', '٦. المهارات الحركية الكبرى'),
    fields: [
      {
        kind: 'checks', key: 'gross_motor', columns: 4, options: [
          o('pull_to_sit', 'Pull to sit', 'السحب للجلوس'),
          o('prone', 'Prone', 'الانبطاح'),
          o('prone_elbows', 'Prone on elbows', 'الانبطاح على المرفقين'),
          o('prone_one_hand', 'Prone on one hand', 'الانبطاح على يد واحدة'),
          o('rolling', 'Rolling', 'التدحرج'),
          o('quadruped', 'Quadruped', 'وضعية الأربع'),
          o('crawling', 'Crawling', 'الحبو'),
          o('walk', 'Walk', 'المشي'),
          o('head_control', 'Head control', 'التحكم بالرأس'),
          o('trunk_control', 'Trunk control', 'التحكم بالجذع'),
          o('sitting_static', 'Sitting balance — static', 'اتزان الجلوس — ثابت'),
          o('sitting_dynamic', 'Sitting balance — dynamic', 'اتزان الجلوس — متحرك'),
          o('standing_static', 'Standing balance — static', 'اتزان الوقوف — ثابت'),
          o('standing_dynamic', 'Standing balance — dynamic', 'اتزان الوقوف — متحرك'),
        ],
      },
    ],
  },
  {
    key: 'fine_motor',
    title: t('7. Fine motor', '٧. المهارات الحركية الدقيقة'),
    fields: [
      {
        kind: 'choice', key: 'hand_dominance', label: t('Hand dominance', 'اليد المسيطرة'), options: [
          o('right', 'Right hand', 'اليد اليمنى'),
          o('left', 'Left hand', 'اليد اليسرى'),
          o('not_developed', 'Not developed', 'لم تتحدد بعد'),
        ],
      },
      {
        kind: 'grid', key: 'fine', rows: [
          o('reach', 'Reach', 'الوصول'),
          o('grasp', 'Grasp', 'القبض'),
          o('release', 'Release', 'الإفلات'),
        ], cols: [o('right', 'Right hand', 'اليد اليمنى'), o('left', 'Left hand', 'اليد اليسرى')],
      },
    ],
  },
  {
    key: 'coordination',
    title: t('8. Co-ordination', '٨. التآزر'),
    fields: [
      { kind: 'sideRatings', key: 'coordination', rows: [o('eye_hand', 'Eye – hand', 'العين – اليد'), o('arm_hand', 'Arm – hand', 'الذراع – اليد')] },
      { kind: 'text', key: 'coordination_comment', label: t('Comment', 'ملاحظات') },
    ],
  },
  {
    key: 'writing',
    title: t('9. Writing skill', '٩. مهارة الكتابة'),
    fields: [
      { kind: 'sideRatings', key: 'writing', rows: [o('writing', 'Writing', 'الكتابة')] },
      { kind: 'text', key: 'writing_comment', label: t('Comment', 'ملاحظات') },
    ],
  },
  {
    key: 'play',
    title: t('10. Response to play / behavioral observation', '١٠. الاستجابة للعب / الملاحظة السلوكية'),
    fields: [
      {
        kind: 'checks', key: 'play', otherKey: 'play_other', columns: 2, options: [
          o('unresponsive', 'Unresponsive', 'لا يستجيب'),
          o('crybaby', 'Crybaby', 'كثير البكاء'),
          o('passive', 'Passive', 'سلبي'),
          o('aggressive', 'Aggressive', 'عدواني'),
          o('autistic_like', 'Autistic-like behavior', 'سلوك شبيه بالتوحد'),
          o('hyperactive', 'Hyperactive', 'فرط الحركة'),
          o('stereotyped_movement', 'Stereotyped movement', 'حركات نمطية'),
          o('tantrums', 'Temper tantrums / anger', 'نوبات غضب'),
          o('self_harming', 'Self-harming', 'إيذاء الذات'),
          o('stranger_shy', 'Stranger aware / shy', 'يميّز الغرباء / خجول'),
          o('eye_contact', 'Makes / holds eye contact', 'يقيم ويحافظ على التواصل البصري'),
          o('other', 'Other', 'أخرى'),
        ],
      },
    ],
  },
  {
    key: 'adl',
    title: t('11. Independence range / ADLs', '١١. مستوى الاستقلالية / مهارات الحياة اليومية'),
    fields: [{ kind: 'text', key: 'adl', label: t('Independence range / ADLs', 'مستوى الاستقلالية'), multiline: true }],
  },
];

export const OT_FORM: AssessmentDef = {
  title: OT_TITLE, therapist: OT_UI.therapist, secondSign: OT_UI.supervisor, sections: OT_SECTIONS,
};

export const tr = (x: T, lang: OTLang) => x[lang];
export const scaleOf = (f: { scale?: 'pfg' | 'yn'; options?: Opt[] }) => f.options || (f.scale === 'yn' ? YN : PFG);
export const showsOther = (f: { otherOn?: string[] }, v: string) => !!v && (f.otherOn || ['other']).includes(v);
export const strVal = (d: OTData, key: string) => (typeof d[key] === 'string' ? (d[key] as string) : '');
export const listVal = (d: OTData, key: string) => (Array.isArray(d[key]) ? (d[key] as string[]) : []);

/** عدد الخانات المعبّأة — لعرض نسبة الإكمال */
export function filledCount(d: OTData) {
  return Object.values(d).filter(v => (Array.isArray(v) ? v.length > 0 : !!String(v).trim())).length;
}

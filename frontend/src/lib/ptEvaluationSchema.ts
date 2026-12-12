// استمارة تقييم العلاج الطبيعي (Evaluation Sheet) — نفس صفحات النموذج الورقي بالإنجليزي والعربي.
// المفاتيح ثابتة لا تعتمد على اللغة. صفحة «حضور العلاج» الشهري لا تُكرَّر هنا — يغطيها سجل الجلسات.
import type { AssessmentDef, Opt, OTData, OTSection, T } from './otAssessmentSchema';

const t = (en: string, ar: string): T => ({ en, ar });
const o = (value: string, en: string, ar: string): Opt => ({ value, label: t(en, ar) });

const OTHER = o('other', 'Others', 'أخرى');
const NORMAL = o('normal', 'Normal', 'طبيعي');
const NIU: Opt[] = [NORMAL, o('impaired', 'Impaired', 'ضعيف'), o('unable', 'Unable', 'غير قادر')];
const GRADE_0_6: Opt[] = ['0', '1', '2', '3', '4', '5', '6'].map(v => o(v, v, v));
const ROM_COLS: Opt[] = [
  o('p_rt', 'Passive Rt', 'سلبي يمين'), o('p_lt', 'Passive Lt', 'سلبي يسار'),
  o('a_rt', 'Active Rt', 'نشط يمين'), o('a_lt', 'Active Lt', 'نشط يسار'),
];
const LIMBS_4: Opt[] = [
  o('ul_rt', 'Upper limb — Right', 'الطرف العلوي — يمين'), o('ul_lt', 'Upper limb — Left', 'الطرف العلوي — يسار'),
  o('ll_rt', 'Lower limb — Right', 'الطرف السفلي — يمين'), o('ll_lt', 'Lower limb — Left', 'الطرف السفلي — يسار'),
];
const NOTES = o('notes', 'Notes', 'ملاحظات');
const DEP3: Opt[] = [
  o('dependent', 'Fully dependent', 'معتمد كليًا'),
  o('assist', 'Assistance required', 'يحتاج مساعدة'),
  o('independent', 'Fully independent', 'مستقل تمامًا'),
];

const ROM_HINT = t(
  'Abbreviations: (WNL) Within Normal Limits, (3/4 FOM) 3/4 Free of Motion, (1/2 FOM) 1/2 Free of Motion, (1/4 FOM) 1/4 Free of Motion, (CS) Completely stiff',
  'الاختصارات: (WNL) ضمن الحدود الطبيعية، (3/4 FOM) ثلاثة أرباع المدى، (1/2 FOM) نصف المدى، (1/4 FOM) ربع المدى، (CS) متيبّس تمامًا',
);
const GM_HINT = t(
  'Grading: 1- Total assistance (<25% effort) · 2- Maximal assistance (25–50%) · 3- Moderate assistance (50–75%) · 4- Minimal assistance (>75%) · 5- Standing supervision · 6- Modified independence, assistive may be used · 7- Complete independence, timely and safely',
  'التدرّج: ١- مساعدة كاملة (جهد المستفيد أقل من ٢٥٪) · ٢- مساعدة قصوى (٢٥–٥٠٪) · ٣- مساعدة متوسطة (٥٠–٧٥٪) · ٤- مساعدة بسيطة (أكثر من ٧٥٪) · ٥- إشراف أثناء الوقوف · ٦- استقلالية معدّلة، قد تُستخدم أداة مساعدة · ٧- استقلالية تامة بأمان وفي الوقت المناسب',
);

export const PT_SECTIONS: OTSection[] = [
  {
    key: 'info',
    title: t('Patient information', 'بيانات المستفيد'),
    fields: [
      { kind: 'text', key: 'dob', label: t('Date of birth', 'تاريخ الميلاد'), input: 'date' },
      { kind: 'choice', key: 'gender', label: t('Gender', 'الجنس'), options: [o('m', 'M', 'ذكر'), o('f', 'F', 'أنثى')] },
      { kind: 'text', key: 'nationality', label: t('Nationality', 'الجنسية') },
      { kind: 'text', key: 'admission_date', label: t('Date of admission', 'تاريخ الالتحاق'), input: 'date' },
      { kind: 'text', key: 'city', label: t('City of residence', 'مدينة السكن') },
      { kind: 'text', key: 'tel', label: t('Tel', 'الهاتف') },
      {
        kind: 'choice', key: 'procedure', label: t('Type of therapeutic procedure', 'نوع الخدمة العلاجية'),
        options: [o('in', 'In', 'داخلي'), o('out', 'Out', 'خارجي'), OTHER], otherKey: 'procedure_other',
      },
      {
        kind: 'textRow', key: 'admission',
        cols: [o('file_no', 'File No', 'رقم الملف'), o('room_no', 'Room No', 'رقم الغرفة'), o('bed_no', 'Bed No', 'رقم السرير')],
      },
    ],
  },
  {
    key: 'diagnosis',
    title: t('Diagnosis', 'التشخيص'),
    fields: [
      { kind: 'text', key: 'diagnosis', label: t('Diagnosis', 'التشخيص'), multiline: true },
      {
        kind: 'checks', key: 'diagnosis_type', columns: 3, otherKey: 'diagnosis_other',
        options: [
          o('cp', 'CP', 'شلل دماغي (CP)'), o('down', "Down's syndrome", 'متلازمة داون'), o('mr', 'MR', 'إعاقة ذهنية (MR)'),
          o('adhd', 'ADHD', 'فرط الحركة وتشتت الانتباه'), o('autism', 'Autism', 'التوحد'), o('other', 'Others (specify)', 'أخرى (حدّد)'),
        ],
      },
      {
        kind: 'checks', key: 'cp_type', label: t('CP type', 'نوع الشلل الدماغي'), columns: 3,
        options: [
          o('spastic', 'Spastic', 'تشنّجي'), o('hypotonic', 'Hypotonic', 'ارتخائي'),
          o('athetosis', 'Dyskinetic — Athetosis', 'خلل الحركة — كَنَعي'), o('dystonic', 'Dyskinetic — Dystonic', 'خلل الحركة — خلل التوتر'),
          o('ataxic', 'Ataxic', 'رنَحي'), o('mixed', 'Mixed', 'مختلط'),
        ],
      },
    ],
  },
  {
    key: 'past_history',
    title: t('Past history', 'التاريخ المرضي'),
    fields: [
      {
        kind: 'checks', key: 'etiology', label: t('Etiology', 'المسبّبات'), columns: 3, otherKey: 'etiology_other',
        options: [
          o('congenital', 'Congenital', 'خَلقي'), o('infection', 'Infection', 'عدوى'), o('injury', 'Injury', 'إصابة'),
          o('inherited', 'Inherited', 'وراثي'), o('pathological', 'Pathological', 'مرضي'), OTHER,
        ],
      },
      { kind: 'text', key: 'etiology_notes', label: t('Etiology details', 'تفاصيل المسبّبات') },
      { kind: 'text', key: 'family_history', label: t('Family history', 'التاريخ العائلي') },
      {
        kind: 'textRow', key: 'past', multiline: true,
        cols: [o('surgery', 'Surgery', 'عمليات جراحية'), o('injury', 'Injury', 'إصابات'), o('others', 'Others', 'أخرى')],
      },
      { kind: 'text', key: 'present_history', label: t('Present history', 'التاريخ الحالي'), multiline: true },
    ],
  },
  {
    key: 'health',
    title: t('Associated problems, health problems and medications', 'المشكلات المصاحبة والصحية والأدوية'),
    fields: [
      {
        kind: 'checks', key: 'associated', label: t('Associated problems', 'المشكلات المصاحبة'), columns: 3, otherKey: 'associated_other',
        options: [
          o('epilepsy', 'Epilepsy', 'صرع'), o('mr', 'MR', 'إعاقة ذهنية'), o('hyperactivity', 'Hyperactivity', 'فرط حركة'),
          o('psychiatric', 'Psychiatric problems', 'مشكلات نفسية'), o('other', 'Others (specify)', 'أخرى (حدّد)'),
        ],
      },
      {
        kind: 'choice', key: 'epilepsy_control', label: t('Epilepsy', 'الصرع'),
        options: [o('controlled', 'Controlled', 'مسيطر عليه'), o('uncontrolled', 'Uncontrolled', 'غير مسيطر عليه')],
      },
      {
        kind: 'checks', key: 'health_problems', label: t('Common health problems', 'المشكلات الصحية الشائعة'), columns: 3, otherKey: 'health_other',
        options: [
          o('diabetes', 'Diabetes mellitus', 'السكري'), o('hypertension', 'Hypertension', 'ارتفاع ضغط الدم'),
          o('osteopenia', 'Osteopenia', 'قلة كثافة العظام'), o('osteoporosis', 'Osteoporosis', 'هشاشة العظام'),
          o('hepatitis', 'Hepatitis', 'التهاب الكبد'), OTHER,
        ],
      },
      { kind: 'text', key: 'hepatitis_type', label: t('Hepatitis type', 'نوع التهاب الكبد') },
      {
        kind: 'checks', key: 'medications', label: t('Medications', 'الأدوية'), columns: 4, otherKey: 'medications_other',
        options: [
          o('antiepileptic', 'Antiepileptic', 'مضاد للصرع'), o('antidepressants', 'Antidepressants', 'مضاد للاكتئاب'),
          o('antispastic', 'Antispastic', 'مضاد للتشنّج'), o('other', 'Others (specify)', 'أخرى (حدّد)'),
        ],
      },
      {
        kind: 'grid', key: 'systems', corner: t('Impairment of body systems', 'اعتلال أجهزة الجسم'),
        rows: [
          o('cardio', 'Cardiovascular system', 'الجهاز القلبي الوعائي'), o('resp', 'Respiratory system', 'الجهاز التنفسي'),
          o('digestive', 'Digestive system', 'الجهاز الهضمي'), o('endocrine', 'Endocrine system', 'جهاز الغدد الصماء'),
        ],
        cols: [o('extent', 'Extent of impairment', 'درجة الاعتلال'), NOTES],
      },
    ],
  },
  {
    key: 'mental',
    title: t('Mental functions', 'الوظائف العقلية'),
    fields: [
      {
        kind: 'choice', key: 'consciousness', label: t('Consciousness (state of awareness)', 'الوعي (حالة الإدراك)'),
        options: [
          o('alert', 'Alert', 'منتبه'), o('drowsy', 'Drowsy (confused)', 'نعسان (مشوّش)'), o('stuporous', 'Stuporous', 'متبلّد'),
          o('deep_stupor', 'Deep stupor', 'تبلّد عميق'), o('no_response', 'Does not respond to any stimuli', 'لا يستجيب لأي مثير'),
        ],
      },
      {
        kind: 'choice', key: 'attention', label: t('Attention', 'الانتباه'),
        options: [
          o('almost_always', 'Almost always', 'دائمًا تقريبًا'), o('frequently', 'Frequently', 'غالبًا'),
          o('occasionally', 'Occasionally', 'أحيانًا'), o('seldom', 'Seldom', 'نادرًا'), o('almost_never', 'Almost never', 'لا يكاد ينتبه'),
        ],
      },
      {
        kind: 'grid', key: 'orientation', corner: t('Orientation', 'التوجّه'),
        rows: [o('time', 'Time', 'الزمان'), o('place', 'Place', 'المكان'), o('persons', 'Persons', 'الأشخاص')],
        cols: [NOTES],
      },
      {
        kind: 'choice', key: 'memory', label: t('Memory', 'الذاكرة'), otherKey: 'memory_other',
        options: [
          o('good', 'Good', 'جيدة'), o('transient', 'Transient', 'مؤقتة'), o('anterograde', 'Anterograde amnesia', 'فقدان ذاكرة تقدّمي'),
          o('retrograde', 'Retrograde amnesia', 'فقدان ذاكرة رجعي'), o('other', 'Others (specify)', 'أخرى (حدّد)'),
        ],
      },
      {
        kind: 'choice', key: 'intellectual', label: t('Intellectual', 'القدرات الذهنية'),
        options: [
          NORMAL, o('mild', 'Mild retarded', 'تأخر بسيط'), o('moderate', 'Moderate', 'متوسط'),
          o('severe', 'Severe', 'شديد'), o('profound', 'Profound', 'شديد جدًا'),
        ],
      },
      { kind: 'text', key: 'iq', label: t('IQ', 'معامل الذكاء (IQ)') },
      {
        kind: 'grid', key: 'communication', corner: t('Communication', 'التواصل'),
        rows: [o('expression', 'Expression', 'التعبير'), o('understanding', 'Understanding', 'الفهم')],
        cols: [NOTES],
      },
      {
        kind: 'ratings', options: GRADE_0_6,
        rows: [
          o('learn_watching', 'Watching', 'المشاهدة'), o('learn_listening', 'Listening', 'الاستماع'),
          o('learn_read', 'Learning to read', 'تعلّم القراءة'), o('learn_write', 'Learning to write', 'تعلّم الكتابة'),
          o('learn_calculate', 'Learning to calculate', 'تعلّم الحساب'), o('learn_problems', 'Solving problems', 'حل المشكلات'),
        ],
        hint: t(
          'Learning and applying knowledge (cognitive status): 0- No difficulty · 1- Mild · 2- Moderate · 3- Severe · 4- Complete difficulty · 5- Not specified · 6- Not applicable',
          'التعلّم وتطبيق المعرفة (الحالة المعرفية): ٠- لا صعوبة · ١- صعوبة بسيطة · ٢- متوسطة · ٣- شديدة · ٤- صعوبة كاملة · ٥- غير محدد · ٦- لا ينطبق',
        ),
      },
    ],
  },
  {
    key: 'senses',
    title: t('Speech, hearing and vision', 'النطق والسمع والبصر'),
    fields: [
      {
        kind: 'choice', key: 'speech', label: t('Speech', 'النطق'), otherKey: 'speech_other',
        options: [
          NORMAL, o('dysarthria', 'Dysarthria', 'عسر التلفّظ'), o('dysphonia', 'Dysphonia', 'بحّة / خلل الصوت'),
          o('aphasia', 'Aphasia', 'حُبسة'), o('language_delay', 'Language delay (MR)', 'تأخر لغوي'), o('other', 'Others (specify)', 'أخرى (حدّد)'),
        ],
      },
      {
        kind: 'choice', key: 'hearing', label: t('Hearing', 'السمع'), otherKey: 'hearing_other',
        options: [NORMAL, o('mild', 'Mild', 'ضعف بسيط'), o('deaf', 'Deaf', 'أصم'), o('other', 'Others (specify)', 'أخرى (حدّد)')],
      },
      { kind: 'text', key: 'hearing_aids', label: t('Hearing aids (specify)', 'المعينات السمعية (حدّد)') },
      {
        kind: 'choice', key: 'vision', label: t('Vision', 'البصر'), otherKey: 'vision_other',
        options: [
          NORMAL, o('weak', 'Weak', 'ضعيف'), o('blurred', 'Blurred vision', 'رؤية ضبابية'),
          o('blind', 'Blind', 'كفيف'), o('other', 'Others (specify)', 'أخرى (حدّد)'),
        ],
      },
      { kind: 'checks', key: 'vision_extra', options: [o('nystagmus', 'Nystagmus', 'رأرأة (Nystagmus)')] },
    ],
  },
  {
    key: 'psych',
    title: t('Psychological status and social participation', 'الحالة النفسية والمشاركة الاجتماعية'),
    fields: [
      {
        kind: 'choice', key: 'emotional', label: t('Emotional symptoms', 'الأعراض الانفعالية'), otherKey: 'emotional_other',
        options: [NORMAL, o('depression', 'Depression', 'اكتئاب'), o('anxiety', 'Anxiety', 'قلق'), o('other', 'Others (specify)', 'أخرى (حدّد)')],
      },
      {
        kind: 'choice', key: 'conduct', label: t('Conduct problems', 'مشكلات السلوك'),
        options: [
          o('aggressive', 'Aggressive', 'عدواني'), o('non_aggressive', 'Non aggressive (deceitfulness)', 'غير عدواني (مراوغة)'),
          o('rule_violations', 'Serious rule violations', 'مخالفات جسيمة للقواعد'), o('none', 'None', 'لا يوجد'),
        ],
      },
      { kind: 'text', key: 'personality', label: t('Personality disorders', 'اضطرابات الشخصية') },
      { kind: 'text', key: 'psych_notes', label: t('Notes', 'ملاحظات') },
      {
        kind: 'choice', key: 'sleep', label: t('Sleep disturbances', 'اضطرابات النوم'), otherKey: 'sleep_details', otherOn: ['yes'],
        options: [o('nil', 'Nil', 'لا يوجد'), o('yes', 'Yes (specify sleep behavior and causes)', 'نعم (حدّد سلوك النوم وأسبابه)')],
      },
      {
        kind: 'grid', key: 'social', corner: t('Domains', 'المجالات'),
        rows: [
          o('recreation', 'Active recreation (sports, walking out …)', 'الترفيه النشط (رياضة، نزهات …)'),
          o('socialization', 'Socialization (visiting, interaction with others, calling, family …)', 'التواصل الاجتماعي (زيارات، تفاعل مع الآخرين، اتصالات، الأسرة …)'),
        ],
        cols: [NOTES, o('restrictions', 'Restrictions', 'القيود')],
      },
    ],
  },
  {
    key: 'mobility',
    title: t('Ambulation, aids and orthotics', 'التنقّل والأدوات المساعدة والأجهزة التقويمية'),
    fields: [
      {
        kind: 'choice', key: 'ambulation', label: t('Ambulation', 'التنقّل'), otherKey: 'ambulation_assist', otherOn: ['assist'],
        options: [
          o('independent', 'Independent', 'مستقل'), o('supervision', 'Supervision', 'تحت الإشراف'),
          o('assist', 'Assist (specify)', 'بمساعدة (حدّد)'), o('non_ambulatory', 'Non-ambulatory', 'غير قادر على المشي'),
        ],
      },
      {
        kind: 'checks', key: 'aids', label: t('Aids', 'الأدوات المساعدة'), columns: 4, otherKey: 'aids_other',
        options: [
          o('none', 'None', 'لا يوجد'), o('cane', 'Cane', 'عصا'), o('walker', 'Walker', 'مشّاية'),
          o('wheelchair', 'Wheeled chair', 'كرسي متحرك'), o('electric_chair', 'Electronic chair', 'كرسي كهربائي'),
          o('med_shoes', 'Med. shoes', 'حذاء طبي'), o('crutch', 'Crutch', 'عكّاز'), o('other', 'Other', 'أخرى'),
        ],
      },
      {
        kind: 'textRow', key: 'orthotics',
        cols: [
          o('upper', 'Orthotics — Upper limb', 'جبيرة — الطرف العلوي'), o('lower', 'Lower limb', 'الطرف السفلي'),
          o('jacket', 'Body jacket', 'مشد الجسم'), o('head_cap', 'Head cap', 'خوذة الرأس'),
        ],
      },
    ],
  },
  {
    key: 'segment',
    title: t('Segment length, sensation, reflexes and tone', 'طول الأطراف والإحساس والمنعكسات والتوتر العضلي'),
    fields: [
      {
        kind: 'choice', key: 'leg_length', label: t('Leg length', 'طول الساقين'), otherKey: 'leg_length_specify', otherOn: ['discrepancy'],
        options: [NORMAL, o('discrepancy', 'Discrepancy (specify)', 'تفاوت (حدّد)')],
      },
      {
        kind: 'choice', key: 'arm_length', label: t('Arm length', 'طول الذراعين'), otherKey: 'arm_length_specify', otherOn: ['discrepancy'],
        options: [NORMAL, o('discrepancy', 'Discrepancy (specify)', 'تفاوت (حدّد)')],
      },
      {
        kind: 'grid', key: 'sensation', corner: t('Sensation', 'الإحساس'),
        rows: [
          o('superficial', 'Superficial (pain, temperature, touch …)', 'السطحي (الألم، الحرارة، اللمس …)'),
          o('deep', 'Deep (movement & position sense …)', 'العميق (حس الحركة والوضع …)'),
        ],
        cols: LIMBS_4,
        hint: t('Key to grading: Absent, Diminished, Exaggerated, Inaccurate, Intact or normal',
          'مفتاح التقييم: غائب، ضعيف، مبالغ فيه، غير دقيق، سليم أو طبيعي'),
      },
      {
        kind: 'grid', key: 'reflexes', corner: t('Deep tendon reflexes', 'المنعكسات الوترية العميقة'),
        rows: [o('right', 'Right', 'يمين'), o('left', 'Left', 'يسار')],
        cols: [
          o('biceps', 'Biceps jerk', 'منعكس ذات الرأسين'), o('triceps', 'Triceps jerk', 'منعكس ثلاثية الرؤوس'),
          o('knee', 'Knee jerk', 'منعكس الركبة'), o('ankle', 'Ankle jerk', 'منعكس الكاحل'), o('babinski', 'Babinski sign', 'علامة بابنسكي'),
        ],
      },
      {
        kind: 'textRow', key: 'tone', multiline: true, cols: LIMBS_4,
        hint: t('Muscle tone — specify degree & muscles involved', 'التوتر العضلي — حدّد الدرجة والعضلات المعنية'),
      },
    ],
  },
  {
    key: 'rom',
    title: t('Joint range of motion assessment', 'تقييم المدى الحركي للمفاصل'),
    fields: [
      {
        kind: 'grid', key: 'rom_shoulder', corner: t('Shoulder', 'الكتف'), cols: ROM_COLS,
        rows: [
          o('flx', 'Flexion', 'ثني'), o('ex', 'Extension', 'بسط'), o('ab', 'Abduction', 'تبعيد'),
          o('ir', 'Internal rotation', 'دوران داخلي'), o('er', 'External rotation', 'دوران خارجي'),
        ],
      },
      {
        kind: 'grid', key: 'rom_elbow', corner: t('Elbow / Wrist / Finger', 'المرفق / الرسغ / الأصابع'), cols: ROM_COLS,
        rows: [
          o('elbow_flx', 'Elbow flexion', 'ثني المرفق'), o('elbow_ext', 'Elbow extension', 'بسط المرفق'),
          o('sup', 'Supination', 'بَطح (لفّ للخارج)'), o('pro', 'Pronation', 'كَبّ (لفّ للداخل)'),
          o('wrist_ext', 'Wrist extension', 'بسط الرسغ'), o('wrist_flex', 'Wrist flexion', 'ثني الرسغ'),
          o('finger_flx', 'Finger flexion', 'ثني الأصابع'), o('finger_ext', 'Finger extension', 'بسط الأصابع'),
        ],
      },
      {
        kind: 'grid', key: 'rom_hip', corner: t('Hip', 'الورك'), cols: ROM_COLS,
        rows: [
          o('fx', 'Flexion', 'ثني'), o('ex', 'Extension', 'بسط'), o('ab', 'Abduction', 'تبعيد'),
          o('ad', 'Adduction', 'تقريب'), o('er', 'External rotation', 'دوران خارجي'), o('ir', 'Internal rotation', 'دوران داخلي'),
        ],
      },
      {
        kind: 'grid', key: 'rom_knee', corner: t('Knee / Ankle', 'الركبة / الكاحل'), cols: ROM_COLS,
        rows: [
          o('knee_fx', 'Knee flexion', 'ثني الركبة'), o('knee_ex', 'Knee extension', 'بسط الركبة'),
          o('df', 'Ankle dorsiflexion', 'ثني الكاحل للأعلى'), o('pf', 'Ankle plantarflexion', 'ثني الكاحل للأسفل'),
          o('in', 'Inversion', 'قلب للداخل'), o('ev', 'Eversion', 'قلب للخارج'),
        ],
        hint: ROM_HINT,
      },
    ],
  },
  {
    key: 'joints',
    title: t('Hip joint, pelvis and spine', 'مفصل الورك والحوض والعمود الفقري'),
    fields: [
      {
        kind: 'choice', key: 'hip_joint', label: t('Hip joint', 'مفصل الورك'), otherKey: 'hip_specify',
        otherOn: ['subluxation', 'dislocation', 'dysplasia', 'windswept', 'other'],
        options: [
          NORMAL, o('subluxation', 'Subluxation', 'خلع جزئي'), o('dislocation', 'Dislocation', 'خلع'),
          o('dysplasia', 'Dysplasia', 'خلل تنسّج'), o('windswept', 'Windswept deformity', 'تشوّه الورك المائل (Windswept)'), OTHER,
        ],
      },
      {
        kind: 'choice', key: 'pelvis', label: t('Pelvis', 'الحوض'), otherKey: 'pelvis_specify', otherOn: ['obliquity', 'other'],
        options: [NORMAL, o('obliquity', 'Pelvic obliquity', 'ميلان الحوض'), OTHER],
      },
      {
        kind: 'choice', key: 'pelvis_obliquity_type', label: t('Pelvic obliquity', 'ميلان الحوض'),
        options: [o('dynamic', 'Dynamic', 'متغيّر'), o('fixed', 'Fixed', 'ثابت')],
      },
      {
        kind: 'grid', key: 'spine', corner: t('Spine', 'العمود الفقري'), cols: [NOTES],
        rows: [o('cervical', 'Cervical', 'العنقي'), o('thoracic', 'Thoracic', 'الصدري'), o('lumbar', 'Lumbar', 'القطني'), o('sacrum', 'Sacrum', 'العجزي')],
      },
      { kind: 'text', key: 'deformities', label: t('Deformities and contracture of extremities', 'تشوّهات الأطراف وانقباضاتها'), multiline: true },
    ],
  },
  {
    key: 'motor',
    title: t('Muscle power, motor control and coordination', 'القوة العضلية والتحكم الحركي والتآزر'),
    fields: [
      { kind: 'textRow', key: 'power', multiline: true, cols: LIMBS_4, hint: t('Muscle power', 'القوة العضلية') },
      {
        kind: 'grid', key: 'svmc', corner: t('Selective voluntary motor control', 'التحكم الحركي الإرادي الانتقائي'),
        rows: [o('right', 'Right', 'يمين'), o('left', 'Left', 'يسار')],
        cols: [
          o('hip', 'Hip', 'الورك'), o('knee', 'Knee', 'الركبة'), o('ankle', 'Ankle', 'الكاحل'),
          o('stj', 'STJ (subtalar)', 'تحت الكاحل (STJ)'), o('toes', 'Toes', 'أصابع القدم'),
        ],
        hint: t('You can use this grading: Normal, Impaired, Unable', 'يمكن استخدام التدرّج: طبيعي، ضعيف، غير قادر'),
      },
      {
        kind: 'ratings', options: NIU,
        rows: [
          o('coord_finger_finger', 'Finger to finger', 'إصبع إلى إصبع'), o('coord_finger_nose', 'Finger to nose', 'إصبع إلى الأنف'),
          o('coord_heel_shin', 'Heel shin', 'الكعب على الساق'), o('coord_ram', 'Rapid alternating movement', 'الحركات المتبادلة السريعة'),
        ],
      },
      { kind: 'text', key: 'coord_notes', label: t('Coordination notes', 'ملاحظات التآزر') },
      {
        kind: 'grid', key: 'hand', corner: t('Hand functions', 'وظائف اليد'),
        rows: [
          o('picking', 'Picking up', 'الالتقاط'), o('grasping', 'Grasping', 'القبض'),
          o('manipulating', 'Manipulating', 'المعالجة اليدوية'), o('releasing', 'Releasing', 'الإفلات'),
        ],
        cols: [o('grade', 'Grade', 'الدرجة'), NOTES],
      },
      {
        kind: 'grid', key: 'postural', corner: t('Postural control', 'التحكم في وضعية الجسم'),
        rows: [o('sitting', 'Sitting', 'الجلوس'), o('standing', 'Standing', 'الوقوف'), o('walking', 'Walking', 'المشي')],
        cols: [o('static', 'Static', 'ثابت'), o('dynamic', 'Dynamic', 'متحرك')],
      },
    ],
  },
  {
    key: 'gross',
    title: t('Gross motor functions assessment', 'تقييم الوظائف الحركية الكبرى'),
    fields: [
      {
        kind: 'choice', key: 'head_control', label: t('Head control', 'التحكم بالرأس'),
        options: [o('none', 'None', 'لا يوجد'), o('poor', 'Poor', 'ضعيف'), o('fair', 'Fair', 'مقبول'), o('good', 'Good', 'جيد')],
      },
      {
        kind: 'grid', key: 'milestones', corner: t('Motor developmental milestones', 'مراحل النمو الحركي'),
        rows: [
          o('rolling', 'Rolling side to side', 'التدحرج من جانب لآخر'), o('supine_prone', 'Supine to prone', 'من الاستلقاء على الظهر إلى البطن'),
          o('prone_supine', 'Prone to supine', 'من البطن إلى الظهر'), o('lie_sit', 'Lie to sit', 'من الاستلقاء إلى الجلوس'),
          o('creeping', 'Creeping', 'الزحف على البطن'), o('crawling', 'Crawling', 'الحبو'),
          o('kneel4', '4 point kneeling', 'الارتكاز على ٤ نقاط'), o('kneel2', '2 point kneeling', 'الوقوف على الركبتين'),
          o('sitting', 'Sitting', 'الجلوس'), o('sit_stand', 'Sit to stand', 'من الجلوس إلى الوقوف'),
          o('standing', 'Standing', 'الوقوف'), o('walking', 'Walking', 'المشي'),
          o('stairs_up', 'Ascending stairs', 'صعود الدرج'), o('stairs_down', 'Descending stairs', 'نزول الدرج'),
        ],
        cols: [o('scale', 'Scale', 'الدرجة'), o('comments', 'Comments', 'ملاحظات')],
      },
      {
        kind: 'grid', key: 'transfers', corner: t('Transfers', 'الانتقالات'),
        rows: [
          o('floor_bed', 'Floor to bed', 'من الأرض إلى السرير'), o('bed_floor', 'Bed to floor', 'من السرير إلى الأرض'),
          o('bed_chair', 'Bed to chair', 'من السرير إلى الكرسي'), o('chair_bed', 'Chair to bed', 'من الكرسي إلى السرير'),
        ],
        cols: [o('scale', 'Scale', 'الدرجة'), o('comments', 'Comments', 'ملاحظات')],
        hint: GM_HINT,
      },
      {
        kind: 'grid', key: 'outcome', corner: t('Outcome measure', 'مقاييس النتائج'), cols: [o('result', 'Result', 'النتيجة')],
        rows: [
          o('gmfcs', 'Gross Motor Function Classification System (GMFCS)', 'نظام تصنيف الوظائف الحركية الكبرى (GMFCS)'),
          o('macs', 'Manual Ability Classification System (MACS)', 'نظام تصنيف القدرة اليدوية (MACS)'),
          o('others', 'Others', 'أخرى'),
        ],
      },
      {
        kind: 'checks', key: 'gait', label: t('Gait description', 'وصف المشية'), columns: 4,
        options: [
          NORMAL, o('circumduction', 'Circumduction', 'مشية دائرية'), o('scissoring', 'Scissoring', 'مشية مقصّية'),
          o('high_steppage', 'High steppage', 'خطوة عالية'), o('waddling', 'Waddling', 'مشية متمايلة'), o('stamping', 'Stamping', 'مشية ضاربة'),
          o('deviation', 'Deviation to one side', 'انحراف لجهة واحدة'), o('zigzag', 'Zigzag', 'متعرّجة'), o('short_steppage', 'Short steppage', 'خطوة قصيرة'),
          o('shuffling', 'Shuffling', 'جرّ القدمين'), o('dancing', 'Dancing', 'مشية راقصة'), o('unable', 'Unable to walk', 'لا يستطيع المشي'),
        ],
      },
      {
        kind: 'choice', key: 'gait_pattern', label: t('Gait pattern', 'نمط المشي'),
        options: [
          o('heel_toe', 'Heel to toe', 'من الكعب إلى الأصابع'), o('occasional', 'Occasional heel to toe', 'من الكعب إلى الأصابع أحيانًا'),
          o('toe_heel', 'Toe to heel', 'من الأصابع إلى الكعب'), o('toe_toe', 'Toe to toe', 'على الأصابع'),
        ],
      },
    ],
  },
  {
    key: 'self_care',
    title: t('Self care', 'العناية الذاتية'),
    fields: [
      {
        kind: 'grid', key: 'selfcare', corner: t('Activity', 'النشاط'),
        rows: [
          o('washing', 'Washing oneself', 'الاغتسال'), o('dressing', 'Dressing', 'ارتداء الملابس'),
          o('feeding', 'Eating — Feeding', 'الأكل — التغذية'), o('swallowing', 'Eating — Swallowing', 'الأكل — البلع'),
          o('chewing', 'Eating — Chewing', 'الأكل — المضغ'), o('drinking', 'Drinking', 'الشرب'),
        ],
        cols: [o('grading', 'Grading', 'التقييم'), NOTES],
      },
      {
        kind: 'choice', key: 'drooling', label: t('Excessive drooling', 'سيلان اللعاب الزائد'),
        options: [o('present', 'Present', 'موجود'), o('absent', 'Absent', 'غير موجود')],
      },
      { kind: 'choice', key: 'urination', label: t('Toileting — Urination', 'استخدام الحمام — التبوّل'), options: DEP3 },
      { kind: 'choice', key: 'bowels', label: t('Toileting — Bowels', 'استخدام الحمام — التبرّز'), options: DEP3 },
    ],
  },
  {
    key: 'plan',
    title: t('Problem list, goals and plan of treatment', 'قائمة المشكلات والأهداف والخطة العلاجية'),
    fields: [
      { kind: 'text', key: 'problems', label: t('Problem list (indicate priority)', 'قائمة المشكلات (حسب الأولوية)'), multiline: true },
      { kind: 'text', key: 'goals_short', label: t('Goals — Short term', 'الأهداف — قصيرة المدى'), multiline: true },
      { kind: 'text', key: 'goals_long', label: t('Goals — Long term', 'الأهداف — طويلة المدى'), multiline: true },
      { kind: 'text', key: 'treatment_plan', label: t('Plan of treatment', 'الخطة العلاجية'), multiline: true },
    ],
  },
  {
    key: 'conclusion',
    title: t('Conclusions', 'الخلاصة'),
    fields: [
      {
        kind: 'text', key: 'conclusions', multiline: true,
        label: t('Conclusions & recommendations & precautions', 'الخلاصة والتوصيات والاحتياطات'),
      },
      { kind: 'text', key: 'frequency', label: t('Frequency of Rx (sessions / week)', 'عدد الجلسات العلاجية أسبوعيًا') },
    ],
  },
];

export const PT_FORM: AssessmentDef = {
  title: t('Physical therapy evaluation sheet', 'استمارة تقييم العلاج الطبيعي'),
  therapist: t('Evaluated by', 'المقيِّم'),
  secondSign: t('Signature', 'التوقيع'),
  sections: PT_SECTIONS,
};

/** تعبئة أولية للتقييم الجديد من ملف الطالب — تقدر تعدّلها */
export function ptPrefill(s: {
  date_of_birth?: string; gender?: string; nationality?: string; registration_date?: string;
  file_number?: string; diagnosis?: string; primary_guardian?: { phone: string } | null;
}): OTData {
  const d: OTData = {};
  if (s.date_of_birth) d.dob = s.date_of_birth.slice(0, 10);
  if (s.gender === 'male') d.gender = 'm';
  if (s.gender === 'female') d.gender = 'f';
  if (s.nationality) d.nationality = s.nationality;
  if (s.registration_date) d.admission_date = s.registration_date.slice(0, 10);
  if (s.file_number) d['admission.file_no'] = s.file_number;
  if (s.diagnosis) d.diagnosis = s.diagnosis;
  if (s.primary_guardian?.phone) d.tel = s.primary_guardian.phone;
  return d;
}

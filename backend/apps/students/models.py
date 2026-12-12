from django.db import models, transaction
from django.utils import timezone

from apps.core.models import Department


class Student(models.Model):
    class Status(models.TextChoices):
        PENDING     = 'pending',     'في انتظار القبول'
        ACTIVE      = 'active',      'نشط'
        INACTIVE    = 'inactive',    'غير نشط'
        GRADUATED   = 'graduated',   'خرّيج'
        SUSPENDED   = 'suspended',   'موقوف'
        TRANSFERRED = 'transferred', 'محوّل'
        REJECTED    = 'rejected',    'مرفوض'

    class Gender(models.TextChoices):
        MALE   = 'male',   'ذكر'
        FEMALE = 'female', 'أنثى'

    class DisabilityType(models.TextChoices):
        INTELLECTUAL = 'intellectual', 'إعاقة ذهنية'
        AUTISM       = 'autism',       'طيف التوحد'
        DOWN         = 'down',         'متلازمة داون'
        PHYSICAL     = 'physical',     'إعاقة حركية'
        HEARING      = 'hearing',      'إعاقة سمعية'
        VISUAL       = 'visual',       'إعاقة بصرية'
        SPEECH       = 'speech',       'إعاقة لغوية / نطقية'
        LEARNING     = 'learning',     'صعوبات تعلم'
        BEHAVIORAL   = 'behavioral',   'اضطراب سلوكي'
        MULTIPLE     = 'multiple',     'إعاقة مركّبة'
        OTHER        = 'other',        'أخرى'

    class DisabilityDegree(models.TextChoices):
        MILD     = 'mild',     'بسيطة'
        MODERATE = 'moderate', 'متوسطة'
        SEVERE   = 'severe',   'شديدة'
        PROFOUND = 'profound', 'شديدة جداً'

    class EducationalLevel(models.TextChoices):
        NONE         = 'none',         'لا يتعلم'
        KINDERGARTEN = 'kindergarten', 'رياض أطفال'
        ELEMENTARY   = 'elementary',   'ابتدائي'
        INTERMEDIATE = 'intermediate', 'متوسط'
        SECONDARY    = 'secondary',    'ثانوي'
        UNIVERSITY   = 'university',   'جامعي'
        SPECIAL      = 'special',      'برنامج تربية خاصة'

    class ReferralSource(models.TextChoices):
        HOSPITAL   = 'hospital',   'مستشفى / عيادة'
        SCHOOL     = 'school',     'مدرسة'
        FAMILY     = 'family',     'الأسرة مباشرة'
        NGO        = 'ngo',        'جمعية / مؤسسة'
        MINISTRY   = 'ministry',   'وزارة / جهة حكومية'
        SPECIALIST = 'specialist', 'طبيب / معالج'
        OTHER      = 'other',      'أخرى'

    class PaymentType(models.TextChoices):
        PAID = 'paid', 'مدفوع'
        FREE = 'free', 'مجاني'

    # ── بيانات التعريف ─────────────────────────────────────────────────
    file_number = models.CharField(
        max_length=30, unique=True, blank=True, verbose_name='رقم الملف'
    )
    branch = models.ForeignKey(
        'core.Branch',
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='students',
        verbose_name='الفرع',
    )
    bus = models.ForeignKey(
        'core.Bus',
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='students',
        verbose_name='الباص',
    )
    classroom = models.ForeignKey(
        'core.Classroom',
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='students',
        verbose_name='الفصل',
    )

    class BusShiftChoice(models.TextChoices):
        MORNING = 'morning', 'صباحي'
        EVENING = 'evening', 'مسائي'

    bus_shift = models.CharField(
        max_length=10, choices=BusShiftChoice.choices, blank=True,
        verbose_name='فترة الباص',
    )
    # فترة الدراسة تحدد أوقات جدول الطالب (SCHEDULE_SHIFTS) — منفصلة عن فترة الباص
    study_shift = models.CharField(
        max_length=10, choices=BusShiftChoice.choices, default=BusShiftChoice.MORNING,
        verbose_name='الفترة الدراسية',
    )
    # منفصل تمامًا عن عنوان ولي الأمر — قد يسكن الطالب عند أقارب أو غير ولي أمره
    residence_address = models.TextField(blank=True, verbose_name='عنوان السكن')

    registration_date = models.DateField(
        default=timezone.now, verbose_name='تاريخ التسجيل'
    )

    # ── البيانات الشخصية ───────────────────────────────────────────────
    first_name       = models.CharField(max_length=50, verbose_name='الاسم الأول')
    middle_name      = models.CharField(max_length=50, blank=True, default='', verbose_name='اسم الأب')
    grandfather_name = models.CharField(max_length=50, blank=True, default='', verbose_name='اسم الجد')
    family_name      = models.CharField(max_length=50, verbose_name='اسم العائلة')
    national_id = models.CharField(
        max_length=20, unique=True, verbose_name='رقم الهوية / الإقامة'
    )
    date_of_birth = models.DateField(verbose_name='تاريخ الميلاد')
    gender        = models.CharField(
        max_length=10, choices=Gender.choices, verbose_name='الجنس'
    )
    nationality = models.CharField(max_length=100, verbose_name='الجنسية')
    photo = models.ImageField(
        upload_to='students/photos/%Y/%m/',
        null=True, blank=True,
        verbose_name='صورة المستفيد',
    )

    # ── الإعاقة والتشخيص ──────────────────────────────────────────────
    # قائمة كائنات: [{'type': 'autism', 'degree': 'moderate'}, ...] — كل نوع إعاقة
    # له درجته الخاصة (بدل درجة واحدة عامة تنطبق على كل الأنواع المختارة).
    disability_type = models.JSONField(
        default=list, verbose_name='نوع الإعاقة ودرجتها',
    )
    diagnosis = models.TextField(blank=True, verbose_name='التشخيص التفصيلي')
    iq_score = models.PositiveIntegerField(
        null=True, blank=True, verbose_name='درجة الذكاء',
    )

    # ── المعلومات التعليمية ────────────────────────────────────────────
    educational_level = models.CharField(
        max_length=20, choices=EducationalLevel.choices,
        blank=True, verbose_name='المستوى التعليمي',
    )
    school_name = models.CharField(
        max_length=200, blank=True, verbose_name='اسم المدرسة / المؤسسة التعليمية'
    )
    grade = models.CharField(
        max_length=50, blank=True, verbose_name='الصف / المرحلة'
    )

    # ── جهة الإحالة ───────────────────────────────────────────────────
    referral_source = models.CharField(
        max_length=20, choices=ReferralSource.choices,
        blank=True, verbose_name='جهة الإحالة',
    )
    referral_source_detail = models.CharField(
        max_length=200, blank=True, verbose_name='تفاصيل جهة الإحالة'
    )

    # ── الحالة والملاحظات ─────────────────────────────────────────────
    status = models.CharField(
        max_length=20, choices=Status.choices,
        default=Status.PENDING, verbose_name='الحالة',
    )
    rejection_reason = models.TextField(blank=True, verbose_name='سبب الرفض')
    notes = models.TextField(blank=True, verbose_name='ملاحظات')

    # بعض الطلاب يُستقبلون مجانًا بدون مقابل
    payment_type = models.CharField(
        max_length=10, choices=PaymentType.choices,
        default=PaymentType.PAID, verbose_name='نوع التسجيل',
    )

    # ── بيانات النظام ─────────────────────────────────────────────────
    created_by = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='created_students',
        verbose_name='أضيف بواسطة',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'مستفيد'
        verbose_name_plural = 'المستفيدون'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['file_number']),
            models.Index(fields=['national_id']),
            models.Index(fields=['status']),
            models.Index(fields=['first_name']),
            models.Index(fields=['family_name']),

        ]

    @property
    def full_name(self):
        parts = [self.first_name, self.middle_name, self.grandfather_name, self.family_name]
        return ' '.join(p for p in parts if p)

    @property
    def disability_display(self):
        """Comma-joined 'نوع (درجة)' pairs, e.g. 'طيف التوحد (متوسطة)، إعاقة حركية (شديدة)'."""
        type_map   = dict(self.DisabilityType.choices)
        degree_map = dict(self.DisabilityDegree.choices)
        entries = self.disability_type if isinstance(self.disability_type, list) else []
        parts = []
        for e in entries:
            if isinstance(e, dict):
                t, d = e.get('type', ''), e.get('degree', '')
            else:
                t, d = e, ''  # شكل قديم (نص فقط) — شبكة أمان
            if not t:
                continue
            label = type_map.get(t, t)
            if d:
                label += f' ({degree_map.get(d, d)})'
            parts.append(label)
        return '، '.join(parts)

    def __str__(self):
        return f"{self.full_name} ({self.file_number})"

    @property
    def age(self):
        from datetime import date
        today = date.today()
        dob = self.date_of_birth
        return today.year - dob.year - (
            (today.month, today.day) < (dob.month, dob.day)
        )

    def save(self, *args, **kwargs):
        if not self.file_number:
            with transaction.atomic():
                year = timezone.now().year
                prefix = f'RW-{year}-'
                max_fn = (
                    Student.objects
                    .select_for_update()
                    .filter(file_number__startswith=prefix)
                    .order_by('-file_number')
                    .values_list('file_number', flat=True)
                    .first()
                )
                if max_fn:
                    try:
                        num = int(max_fn[len(prefix):]) + 1
                    except (ValueError, IndexError):
                        num = 1
                else:
                    num = 1
                self.file_number = f"{prefix}{num:04d}"
                super().save(*args, **kwargs)
        else:
            super().save(*args, **kwargs)


class Guardian(models.Model):
    class Relationship(models.TextChoices):
        FATHER      = 'father',      'أب'
        MOTHER      = 'mother',      'أم'
        BROTHER     = 'brother',     'أخ'
        SISTER      = 'sister',      'أخت'
        GRANDFATHER = 'grandfather', 'جد'
        GRANDMOTHER = 'grandmother', 'جدة'
        UNCLE       = 'uncle',       'عم / خال'
        AUNT        = 'aunt',        'عمة / خالة'
        OTHER       = 'other',       'أخرى'

    student            = models.ForeignKey(
        Student, on_delete=models.CASCADE,
        related_name='guardians', verbose_name='المستفيد',
    )
    full_name          = models.CharField(max_length=200, verbose_name='اسم ولي الأمر')
    relationship       = models.CharField(
        max_length=20, choices=Relationship.choices, verbose_name='صلة القرابة'
    )
    national_id        = models.CharField(max_length=20, blank=True, verbose_name='رقم الهوية')
    phone              = models.CharField(max_length=20, verbose_name='رقم الجوال')
    phone_alt          = models.CharField(max_length=20, blank=True, verbose_name='رقم جوال إضافي')
    email              = models.EmailField(blank=True, verbose_name='البريد الإلكتروني')
    address            = models.TextField(blank=True, verbose_name='العنوان')
    is_primary_contact = models.BooleanField(default=False, verbose_name='جهة التواصل الرئيسية')
    notes              = models.TextField(blank=True, verbose_name='ملاحظات')
    created_at         = models.DateTimeField(auto_now_add=True)
    updated_at         = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'ولي أمر'
        verbose_name_plural = 'أولياء الأمور'

    def __str__(self):
        return f"{self.full_name} ({self.get_relationship_display()}) — {self.student.full_name}"

    def save(self, *args, **kwargs):
        if self.is_primary_contact:
            Guardian.objects.filter(
                student=self.student, is_primary_contact=True
            ).exclude(pk=self.pk).update(is_primary_contact=False)
        super().save(*args, **kwargs)


class FamilyInfo(models.Model):
    class ParentsStatus(models.TextChoices):
        MARRIED         = 'married',         'متزوجان'
        DIVORCED        = 'divorced',         'مطلقان'
        FATHER_DECEASED = 'father_deceased',  'الأب متوفى'
        MOTHER_DECEASED = 'mother_deceased',  'الأم متوفاة'
        BOTH_DECEASED   = 'both_deceased',    'كلاهما متوفى'
        SEPARATED       = 'separated',        'منفصلان'

    class HousingType(models.TextChoices):
        OWNED      = 'owned',      'ملك'
        RENTED     = 'rented',     'إيجار'
        RELATIVE   = 'relative',   'مع الأقارب'
        GOVERNMENT = 'government', 'سكن حكومي'
        OTHER      = 'other',      'أخرى'

    class IncomeRange(models.TextChoices):
        VERY_LOW  = 'very_low',  'أقل من 3,000 ريال'
        LOW       = 'low',       '3,000 – 6,000 ريال'
        MEDIUM    = 'medium',    '6,000 – 10,000 ريال'
        HIGH      = 'high',      '10,000 – 20,000 ريال'
        VERY_HIGH = 'very_high', 'أكثر من 20,000 ريال'

    student        = models.OneToOneField(
        Student, on_delete=models.CASCADE,
        related_name='family_info', verbose_name='المستفيد',
    )
    family_size    = models.PositiveIntegerField(verbose_name='عدد أفراد الأسرة')
    sibling_order  = models.PositiveIntegerField(verbose_name='ترتيب المستفيد بين الإخوة')
    parents_status = models.CharField(
        max_length=20, choices=ParentsStatus.choices, verbose_name='حالة الوالدين'
    )
    income_range   = models.CharField(
        max_length=20, choices=IncomeRange.choices,
        blank=True, verbose_name='الدخل الشهري التقريبي',
    )
    monthly_income = models.PositiveIntegerField(
        null=True, blank=True, verbose_name='الدخل الشهري (بالرقم)'
    )
    housing_type   = models.CharField(
        max_length=20, choices=HousingType.choices,
        blank=True, verbose_name='نوع السكن',
    )
    other_special_needs = models.BooleanField(
        default=False, verbose_name='يوجد أفراد آخرون بحاجات خاصة في الأسرة'
    )
    social_notes   = models.TextField(blank=True, verbose_name='ملاحظات اجتماعية')
    created_at     = models.DateTimeField(auto_now_add=True)
    updated_at     = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'دراسة الحالة الاجتماعية'
        verbose_name_plural = 'دراسات الحالة الاجتماعية'

    def __str__(self):
        return f"أسرة {self.student.full_name}"


class StudentAttachment(models.Model):
    class AttachmentType(models.TextChoices):
        NATIONAL_ID          = 'national_id',          'صورة الهوية'
        BIRTH_CERTIFICATE    = 'birth_certificate',    'شهادة الميلاد'
        FAMILY_CARD          = 'family_card',          'كرت العائلة'
        MEDICAL_REPORT       = 'medical_report',       'تقرير طبي'
        PSYCHOLOGICAL_REPORT = 'psychological_report', 'تقرير نفسي'
        DISABILITY_CARD      = 'disability_card',      'بطاقة إعاقة'
        REFERRAL_LETTER      = 'referral_letter',      'خطاب إحالة'
        OTHER                = 'other',                'أخرى'

    student         = models.ForeignKey(
        Student, on_delete=models.CASCADE,
        related_name='attachments', verbose_name='المستفيد',
    )
    attachment_type = models.CharField(
        max_length=30, choices=AttachmentType.choices, verbose_name='نوع المرفق'
    )
    file            = models.FileField(
        upload_to='students/attachments/%Y/%m/', verbose_name='الملف'
    )
    name            = models.CharField(max_length=200, verbose_name='اسم المرفق')
    uploaded_by     = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL,
        null=True, blank=True, verbose_name='رُفع بواسطة',
    )
    created_at      = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name        = 'مرفق'
        verbose_name_plural = 'المرفقات'

    def __str__(self):
        return f"{self.name} — {self.student.full_name}"


class StudentAttendance(models.Model):
    class Status(models.TextChoices):
        PRESENT         = 'present',         'حاضر'
        ABSENT          = 'absent',          'غائب'
        LATE            = 'late',            'متأخر'
        EXCUSED_ABSENCE = 'excused_absence', 'غياب بعذر'
        EARLY_LEAVE     = 'early_leave',     'انصراف مبكر'

    student        = models.ForeignKey(
        Student, on_delete=models.CASCADE,
        related_name='attendances', verbose_name='المستفيد',
    )
    branch         = models.ForeignKey(
        'core.Branch', on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='attendances', verbose_name='الفرع',
    )
    attendance_date   = models.DateField(verbose_name='تاريخ الحضور')
    check_in_time     = models.TimeField(null=True, blank=True, verbose_name='وقت الحضور')
    check_out_time    = models.TimeField(null=True, blank=True, verbose_name='وقت الانصراف')
    status            = models.CharField(
        max_length=20, choices=Status.choices, default=Status.PRESENT,
        verbose_name='الحالة',
    )
    absence_reason    = models.TextField(blank=True, verbose_name='سبب الغياب')
    late_reason       = models.TextField(blank=True, verbose_name='سبب التأخر')
    early_leave_reason= models.TextField(blank=True, verbose_name='سبب الانصراف المبكر')
    guardian_notified = models.BooleanField(default=False, verbose_name='تم إخطار ولي الأمر')
    notification_notes= models.TextField(blank=True, verbose_name='ملاحظات الإخطار')
    notes             = models.TextField(blank=True, verbose_name='ملاحظات')
    recorded_by       = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='recorded_attendances', verbose_name='سُجّل بواسطة',
    )
    updated_by        = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='updated_attendances', verbose_name='عُدِّل بواسطة',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'سجل حضور'
        verbose_name_plural = 'سجلات الحضور'
        ordering            = ['-attendance_date', '-created_at']
        unique_together     = ('student', 'attendance_date')

    def __str__(self):
        return f"{self.student.full_name} | {self.attendance_date} | {self.get_status_display()}"


# ── الجدول الدراسي الأسبوعي ──────────────────────────────────────────────────────

# أوقات الجدول الثابتة لكل فترة — نفس النموذج الورقي: 8 حصص نصف ساعة، بريك
# بالمنتصف وأعمال مكتبية بالنهاية. يجب أن تطابق SCHEDULE_SHIFTS في types/index.ts
from datetime import time as _time  # noqa: E402
SCHEDULE_SHIFTS = {
    'morning': {
        'sessions': [_time(6, 30), _time(7, 0), _time(7, 30), _time(8, 0),
                     _time(9, 0), _time(9, 30), _time(10, 0), _time(10, 30)],
        'break': _time(8, 30),
        'office': _time(11, 0),
    },
    'evening': {
        'sessions': [_time(12, 30), _time(13, 0), _time(13, 30), _time(14, 0),
                     _time(15, 0), _time(15, 30), _time(16, 0), _time(16, 30)],
        'break': _time(14, 30),
        'office': _time(17, 0),
    },
}
SCHEDULE_TIME_SLOTS = [t for s in SCHEDULE_SHIFTS.values() for t in s['sessions']]


class StudentSchedule(models.Model):
    """حصة واحدة (خلية) في الجدول الدراسي الأسبوعي المتكرر لطالب معيّن."""

    class Day(models.TextChoices):
        SUNDAY    = 'sunday',    'الأحد'
        MONDAY    = 'monday',    'الاثنين'
        TUESDAY   = 'tuesday',   'الثلاثاء'
        WEDNESDAY = 'wednesday', 'الأربعاء'
        THURSDAY  = 'thursday',  'الخميس'

    student    = models.ForeignKey(
        Student, on_delete=models.CASCADE,
        related_name='schedule_slots', verbose_name='المستفيد',
    )
    day        = models.CharField(max_length=10, choices=Day.choices, verbose_name='اليوم')
    start_time = models.TimeField(verbose_name='وقت البداية')
    subject    = models.CharField(max_length=100, verbose_name='المادة / الحصة')
    specialist = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='schedule_slots', verbose_name='الأخصائي المسؤول',
    )
    notes      = models.CharField(max_length=200, blank=True, verbose_name='ملاحظات')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'حصة'
        verbose_name_plural  = 'الجدول الدراسي'
        ordering             = ['day', 'start_time']
        unique_together      = ('student', 'day', 'start_time')

    def __str__(self):
        return f"{self.student.full_name} | {self.get_day_display()} {self.start_time} | {self.subject}"


class SpecialistWeeklySchedule(models.Model):
    """«جدولي» — جدول الأخصائي بشكل النموذج الورقي: خانات نص حر يعبّئها بنفسه.
    الخانات: {"sunday|06:30": "نص"} — أوقات الجلسات فقط من SCHEDULE_SHIFTS."""

    class Shifts(models.TextChoices):
        MORNING = 'morning', 'صباحي'
        EVENING = 'evening', 'مسائي'
        BOTH    = 'both',    'الفترتان'

    specialist = models.OneToOneField(
        'accounts.User', on_delete=models.CASCADE,
        related_name='weekly_schedule', verbose_name='الأخصائي',
    )
    shifts     = models.CharField(max_length=10, choices=Shifts.choices, default=Shifts.MORNING,
                                  verbose_name='فترات العمل')
    cells      = models.JSONField(default=dict, blank=True, verbose_name='خانات الجدول')
    updated_by = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='+', verbose_name='آخر تعديل بواسطة',
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'جدول أخصائي'
        verbose_name_plural = 'جداول الأخصائيين'

    def __str__(self):
        return f"جدول {self.specialist}"


# ── الخطة الشهرية ─────────────────────────────────────────────────────────────

class Plan(models.Model):
    """خطة شهرية لطالب معيّن — معلم مسؤول + أهداف حسب المجال النمائي."""
    student    = models.ForeignKey(
        Student, on_delete=models.CASCADE,
        related_name='plans', verbose_name='المستفيد',
    )
    teacher    = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='plans_as_teacher', verbose_name='المعلم/ة',
    )
    start_date = models.DateField(verbose_name='تاريخ بدء الخطة')
    end_date   = models.DateField(verbose_name='تاريخ انتهاء الخطة')
    created_by = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='created_plans', verbose_name='أُنشئت بواسطة',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'خطة شهرية'
        verbose_name_plural  = 'الخطط الشهرية'
        ordering             = ['-start_date']

    def __str__(self):
        return f'{self.student.full_name} — {self.start_date} إلى {self.end_date}'


class PlanGoal(models.Model):
    """أهداف خطة لمجال نمائي واحد — صف ثابت لكل مجال من الـ6 بالنموذج الورقي."""
    class Domain(models.TextChoices):
        SOCIAL        = 'social',        'الاجتماعي'
        INDEPENDENCE  = 'independence',  'الاستقلالي'
        COGNITIVE     = 'cognitive',     'المعرفي'
        COMMUNICATION = 'communication', 'التواصل'
        PERCEPTUAL    = 'perceptual',    'الإدراكي'
        MOTOR         = 'motor',         'الحركي'

    plan       = models.ForeignKey(
        Plan, on_delete=models.CASCADE,
        related_name='goals', verbose_name='الخطة',
    )
    domain     = models.CharField(max_length=20, choices=Domain.choices, verbose_name='المجال')
    goals_text = models.TextField(blank=True, verbose_name='الأهداف')

    class Meta:
        verbose_name        = 'أهداف مجال'
        verbose_name_plural  = 'أهداف المجالات'
        unique_together      = ('plan', 'domain')
        ordering             = ['plan']

    def __str__(self):
        return f'{self.plan} — {self.get_domain_display()}'


class PlanAttachment(models.Model):
    """ملف Excel أو Word جاهز للخطة — بديل/إضافة لتعبئة الأهداف يدويًا بالنظام."""
    plan        = models.ForeignKey(
        Plan, on_delete=models.CASCADE,
        related_name='attachments', verbose_name='الخطة',
    )
    file        = models.FileField(
        upload_to='plans/attachments/%Y/%m/', verbose_name='الملف'
    )
    uploaded_by = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL,
        null=True, blank=True, verbose_name='رُفع بواسطة',
    )
    created_at  = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name        = 'مرفق خطة'
        verbose_name_plural  = 'مرفقات الخطط'
        ordering             = ['-created_at']

    def __str__(self):
        return f'{self.plan} — {self.file.name}'


# ── تكليفات الأخصائيين (بوابة الأقسام التخصصية) ───────────────────────────────

class StudentSpecialistAssignment(models.Model):
    """مختص واحد مسؤول عن المستفيد بكل قسم تخصصي — وجود الصف نفسه هو التكليف
    (لا يوجد قسم بلا مختص فعلي؛ إلغاء التكليف = حذف الصف)."""
    student     = models.ForeignKey(
        'Student', on_delete=models.CASCADE,
        related_name='specialist_assignments', verbose_name='المستفيد',
    )
    department  = models.CharField(max_length=10, choices=Department.choices, verbose_name='القسم')
    specialist  = models.ForeignKey(
        'accounts.User', on_delete=models.CASCADE,
        related_name='caseload_assignments', verbose_name='الأخصائي',
    )
    assigned_by = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL,
        null=True, blank=True, related_name='made_specialist_assignments', verbose_name='عُيِّن بواسطة',
    )
    assigned_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name        = 'تكليف أخصائي'
        verbose_name_plural  = 'تكليفات الأخصائيين'
        unique_together      = ('student', 'department')

    def __str__(self):
        return f'{self.student.full_name} — {self.get_department_display()} — {self.specialist}'


# ── الخطة الفردية ─────────────────────────────────────────────────────────────

class IndividualPlan(models.Model):
    """الخطة الفردية للفصل التأهيلي — أغنى من الخطة الشهرية: عدة أهداف لكل
    مجال، كل هدف له تاريخ بدء/انتهاء وتقييم بعدي خاص فيه."""
    student    = models.ForeignKey(
        Student, on_delete=models.CASCADE,
        related_name='individual_plans', verbose_name='المستفيد',
    )
    notes      = models.TextField(blank=True, verbose_name='ملاحظات')
    created_by = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL,
        null=True, blank=True, related_name='created_individual_plans', verbose_name='أُنشئت بواسطة',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'خطة فردية'
        verbose_name_plural  = 'الخطط الفردية'
        ordering             = ['-created_at']

    def __str__(self):
        return f'{self.student.full_name} — خطة فردية — {self.created_at:%Y-%m-%d}'


class IndividualPlanGoal(models.Model):
    # القائمة الأصلية — تُستخدم الآن بس كمجالات افتراضية جاهزة عند إنشاء خطة
    # جديدة (وبترحيل بيانات الهجرة)، مو كقيد على الحقل. المعلم يقدر يضيف أي
    # مجال نص حر بالإضافة لها، أو يحذفها.
    DEFAULT_DOMAINS = [
        'الإدراكي', 'الحركي الدقيق', 'الحركي الكبير',
        'الاجتماعي', 'الاستقلالي', 'الانتباه والتركيز', 'التخاطب',
    ]

    class Evaluation(models.TextChoices):
        ACHIEVED       = 'achieved',       'تحقق'
        PARTIAL        = 'partial',        'نوعًا ما'
        NOT_ACHIEVED   = 'not_achieved',   'لم يتحقق'
        NOT_APPLICABLE = 'not_applicable', 'لم يطبق'

    plan            = models.ForeignKey(
        IndividualPlan, on_delete=models.CASCADE,
        related_name='goals', verbose_name='الخطة',
    )
    domain          = models.CharField(max_length=100, verbose_name='المجال')
    goal_text       = models.TextField(verbose_name='الهدف')
    start_date      = models.DateField(null=True, blank=True, verbose_name='تاريخ البدء')
    end_date        = models.DateField(null=True, blank=True, verbose_name='تاريخ الانتهاء')
    post_evaluation = models.CharField(
        max_length=20, choices=Evaluation.choices, blank=True, verbose_name='التقييم البعدي'
    )
    # التقييم يُحسب تلقائيًا من الأهداف الفرعية، إلا إذا اختاره المختص يدويًا.
    post_evaluation_manual = models.BooleanField(default=False, verbose_name='تقييم يدوي')
    order           = models.PositiveSmallIntegerField(default=1, verbose_name='الترتيب')
    # يُسجَّل من نموذج تحليل الأهداف — ثابت للهدف عبر كل الأشهر (للهدف بلا أهداف فرعية)
    achieved_date   = models.DateField(null=True, blank=True, verbose_name='تاريخ إنجاز الهدف')

    class Meta:
        verbose_name        = 'هدف خطة فردية'
        verbose_name_plural  = 'أهداف الخطط الفردية'
        ordering             = ['domain', 'order']

    def __str__(self):
        return f'{self.plan} — {self.domain} #{self.order}'

    @classmethod
    def evaluation_from_sub_goals(cls, evaluations):
        """تقييم الهدف من تقييمات أهدافه الفرعية — None لو ما له أهداف فرعية.
        نفس المنطق في الواجهة (evaluationFromSubGoals) حتى تتطابق المعاينة مع المحفوظ."""
        if not evaluations:
            return None
        E = cls.Evaluation
        rated = [e for e in evaluations if e]
        applicable = [e for e in rated if e != E.NOT_APPLICABLE]
        if not rated:
            return ''
        if not applicable:
            return E.NOT_APPLICABLE if len(rated) == len(evaluations) else ''
        if len(rated) == len(evaluations) and all(e == E.ACHIEVED for e in applicable):
            return E.ACHIEVED
        if any(e in (E.ACHIEVED, E.PARTIAL) for e in applicable):
            return E.PARTIAL
        return E.NOT_ACHIEVED


class IndividualPlanSubGoal(models.Model):
    """خطوة من خطوات الهدف — تصير بندًا في نموذج تحليل الهدف."""
    goal            = models.ForeignKey(
        IndividualPlanGoal, on_delete=models.CASCADE,
        related_name='sub_goals', verbose_name='الهدف',
    )
    text            = models.TextField(verbose_name='الهدف الفرعي')
    post_evaluation = models.CharField(
        max_length=20, choices=IndividualPlanGoal.Evaluation.choices, blank=True, verbose_name='التقييم البعدي'
    )
    order           = models.PositiveSmallIntegerField(default=1, verbose_name='الترتيب')
    achieved_date   = models.DateField(null=True, blank=True, verbose_name='تاريخ الإنجاز')

    class Meta:
        verbose_name        = 'هدف فرعي لخطة فردية'
        verbose_name_plural  = 'الأهداف الفرعية للخطط الفردية'
        ordering             = ['order', 'id']

    def __str__(self):
        return f'{self.goal} — فرعي #{self.order}'


class GoalAnalysisSheet(models.Model):
    """نموذج تحليل الأهداف — متابعة يومية لهدف واحد من الخطة الفردية لمدة شهر
    (20 يوم دراسي، الأحد–الخميس، تبدأ من start_date). بنود النموذج هي الأهداف
    الفرعية للهدف، أو الهدف نفسه لو ما له أهداف فرعية. كل شهر جديد = صف جديد."""
    DAYS = 20
    LEVELS = {1: 'مستقل (أنجز)', 2: 'إيمائية', 3: 'مساعدة لفظية', 4: 'مساعدة جزئية'}
    GOAL_ROW = 'goal'  # مفتاح بند الهدف نفسه في ratings

    plan          = models.ForeignKey(
        IndividualPlan, on_delete=models.CASCADE,
        related_name='analysis_sheets', verbose_name='الخطة الفردية',
    )
    goal          = models.ForeignKey(
        IndividualPlanGoal, on_delete=models.CASCADE,
        related_name='analysis_sheets', verbose_name='الهدف',
    )
    start_date    = models.DateField(verbose_name='بداية الشهر')
    # {"<sub_goal_id>" | "goal": [0..4] × 20} — 0 = لم يُقيَّم بعد
    ratings       = models.JSONField(default=dict, blank=True, verbose_name='التقييمات اليومية')
    teaching_aids = models.TextField(blank=True, verbose_name='الوسائل التعليمية المقترحة')
    teacher_note  = models.TextField(blank=True, verbose_name='ملاحظة المعلمة')
    created_by    = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL,
        null=True, blank=True, related_name='created_analysis_sheets', verbose_name='أُنشئ بواسطة',
    )
    created_at    = models.DateTimeField(auto_now_add=True)
    updated_at    = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'نموذج تحليل أهداف'
        verbose_name_plural  = 'نماذج تحليل الأهداف'
        unique_together      = ('goal', 'start_date')
        ordering             = ['goal__domain', 'goal__order', 'start_date']

    def __str__(self):
        return f'{self.goal} — {self.start_date}'

    def row_keys(self):
        """مفاتيح بنود النموذج حسب أهداف الهدف الفرعية الحالية."""
        subs = [str(s.id) for s in self.goal.sub_goals.all()]
        return subs or [self.GOAL_ROW]


# ── الخطة الفصلية (بوابة الأقسام التخصصية) ────────────────────────────────────

class QuarterlyPlan(models.Model):
    """خطة فصلية لمستفيد — نفس هيكل الخطة الفردية (مجالات حرة + أهداف متعددة
    بتقييم بعدي)، مع فترة فصلية ثابتة ومختص مسؤول."""
    student    = models.ForeignKey(
        Student, on_delete=models.CASCADE,
        related_name='quarterly_plans', verbose_name='المستفيد',
    )
    specialist = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL,
        null=True, blank=True, related_name='quarterly_plans_as_specialist', verbose_name='الأخصائي المسؤول',
    )
    start_date = models.DateField(verbose_name='تاريخ بدء الفصل')
    end_date   = models.DateField(verbose_name='تاريخ انتهاء الفصل')
    # خانات النموذج الورقي «المعلومات الأولية»
    report_date     = models.DateField(null=True, blank=True, verbose_name='تاريخ التقرير')
    supervisor_name = models.CharField(max_length=150, blank=True, verbose_name='المشرفة التربوية')
    notes      = models.TextField(blank=True, verbose_name='ملاحظات')
    created_by = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL,
        null=True, blank=True, related_name='created_quarterly_plans', verbose_name='أُنشئت بواسطة',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'خطة فصلية'
        verbose_name_plural  = 'الخطط الفصلية'
        ordering             = ['-start_date']

    def __str__(self):
        return f'{self.student.full_name} — خطة فصلية — {self.start_date} إلى {self.end_date}'


class QuarterlyPlanGoal(models.Model):
    DEFAULT_DOMAINS = IndividualPlanGoal.DEFAULT_DOMAINS

    class Evaluation(models.TextChoices):
        ACHIEVED       = 'achieved',       'تحقق'
        PARTIAL        = 'partial',        'نوعًا ما'
        NOT_ACHIEVED   = 'not_achieved',   'لم يتحقق'
        NOT_APPLICABLE = 'not_applicable', 'لم يطبق'

    plan            = models.ForeignKey(
        QuarterlyPlan, on_delete=models.CASCADE,
        related_name='goals', verbose_name='الخطة',
    )
    domain          = models.CharField(max_length=100, verbose_name='المجال')
    goal_text       = models.TextField(verbose_name='الهدف')
    start_date      = models.DateField(null=True, blank=True, verbose_name='تاريخ البدء')
    end_date        = models.DateField(null=True, blank=True, verbose_name='تاريخ الانتهاء')
    post_evaluation = models.CharField(
        max_length=20, choices=Evaluation.choices, blank=True, verbose_name='التقييم البعدي'
    )
    # التقييم يُحسب تلقائيًا من الأهداف الفرعية، إلا إذا اختاره المختص يدويًا.
    post_evaluation_manual = models.BooleanField(default=False, verbose_name='تقييم يدوي')
    order           = models.PositiveSmallIntegerField(default=1, verbose_name='الترتيب')

    class Meta:
        verbose_name        = 'هدف خطة فصلية'
        verbose_name_plural  = 'أهداف الخطط الفصلية'
        ordering             = ['domain', 'order']

    def __str__(self):
        return f'{self.plan} — {self.domain} #{self.order}'

    # نفس قيم التقييم ونفس منطق الحساب في الخطة الفردية
    evaluation_from_sub_goals = IndividualPlanGoal.evaluation_from_sub_goals


class QuarterlyPlanSubGoal(models.Model):
    """خطوة من خطوات الهدف — مثلًا «يرمي الكرة» ثم «تدخل الكرة السلة»."""
    goal            = models.ForeignKey(
        QuarterlyPlanGoal, on_delete=models.CASCADE,
        related_name='sub_goals', verbose_name='الهدف',
    )
    text            = models.TextField(verbose_name='الهدف الفرعي')
    post_evaluation = models.CharField(
        max_length=20, choices=QuarterlyPlanGoal.Evaluation.choices, blank=True, verbose_name='التقييم البعدي'
    )
    order           = models.PositiveSmallIntegerField(default=1, verbose_name='الترتيب')

    class Meta:
        verbose_name        = 'هدف فرعي لخطة فصلية'
        verbose_name_plural  = 'الأهداف الفرعية للخطط الفصلية'
        ordering             = ['order', 'id']

    def __str__(self):
        return f'{self.goal} — فرعي #{self.order}'


class SpecialistMonthlyPlan(models.Model):
    """الخطة الشهرية للأخصائي — نموذج ورقي: رقم الخطة (١)(٢)…، من/إلى، وصفوف
    «المجال | م | الهدف». منفصلة عن خطة المعلم الشهرية (Plan).
    الصفوف: [{"domain": "...", "goal": "..."}]."""
    student    = models.ForeignKey(
        Student, on_delete=models.CASCADE,
        related_name='specialist_monthly_plans', verbose_name='المستفيد',
    )
    department = models.CharField(max_length=10, choices=Department.choices, verbose_name='القسم')
    number     = models.PositiveSmallIntegerField(verbose_name='رقم الخطة')
    specialist = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='specialist_monthly_plans', verbose_name='الأخصائي',
    )
    start_date = models.DateField(verbose_name='من تاريخ')
    end_date   = models.DateField(verbose_name='حتى تاريخ')
    rows       = models.JSONField(default=list, blank=True, verbose_name='الأهداف')
    created_by = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='+', verbose_name='أُنشئت بواسطة',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'خطة شهرية للأخصائي'
        verbose_name_plural = 'الخطط الشهرية للأخصائيين'
        ordering            = ['department', 'number']
        unique_together     = ('student', 'department', 'number')

    def __str__(self):
        return f'{self.student.full_name} — {self.get_department_display()} — خطة ({self.number})'


class SpecialistMonthlyReport(models.Model):
    """التقرير الشهري للأخصائي — واحد لكل خطة شهرية (التقرير الأول ↔ الخطة (١)).
    الأهداف تُنسخ من الخطة عند الإنشاء ثم تُقيَّم: 1 أنجز / 2 أنجز بمساعدة / 3 طور التدريب.
    الصفوف: [{"domain": "...", "goal": "...", "rating": "1"|"2"|"3"|""}]."""
    plan            = models.OneToOneField(
        SpecialistMonthlyPlan, on_delete=models.CASCADE,
        related_name='report', verbose_name='الخطة الشهرية',
    )
    rows            = models.JSONField(default=list, blank=True, verbose_name='الأهداف والتقييم')
    recommendations = models.TextField(blank=True, verbose_name='التوصيات')
    updated_by      = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='+', verbose_name='آخر تعديل بواسطة',
    )
    created_at      = models.DateTimeField(auto_now_add=True)
    updated_at      = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'تقرير شهري للأخصائي'
        verbose_name_plural = 'التقارير الشهرية للأخصائيين'

    def __str__(self):
        return f'تقرير {self.plan}'


class SessionLog(models.Model):
    """سجل الجلسات — صف لكل مستفيد بكل قسم: 36 خانة، كل خانة تاريخ + نوع الجلسة.
    الخانات: [null | {"date": "2026-09-01", "type": "basic"|"comp"|"absent"|"remote"|"holiday"}] × 36.
    عدد الجلسات = الأساسية + التعويضية + عن بُعد."""
    CELLS = 36
    TYPES = ('basic', 'comp', 'absent', 'remote', 'holiday')
    COUNTED = ('basic', 'comp', 'remote')

    student    = models.ForeignKey(
        Student, on_delete=models.CASCADE,
        related_name='session_logs', verbose_name='المستفيد',
    )
    department = models.CharField(max_length=10, choices=Department.choices, verbose_name='القسم')
    # كل فصل دراسي له سجل جديد — السجلات السابقة تبقى أرشيفًا. null = بدون فصل مسجّل
    term       = models.ForeignKey(
        'core.AcademicTerm', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='session_logs', verbose_name='الفصل الدراسي',
    )
    cells      = models.JSONField(default=list, blank=True, verbose_name='خانات الجلسات')
    note       = models.CharField(max_length=500, blank=True, verbose_name='الملاحظات')
    updated_by = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='+', verbose_name='آخر تعديل بواسطة',
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'سجل جلسات'
        verbose_name_plural = 'سجلات الجلسات'
        # التفرّد (مستفيد، قسم، فصل) يُضمن بالكود — null لا يدخل بقيد التفرّد

    def __str__(self):
        return f'سجل جلسات {self.student.full_name} — {self.get_department_display()}'


class DailyFollowUp(models.Model):
    """نموذج المتابعة اليومية — ورقة لكل مستفيد بكل قسم بكل فصل دراسي.
    الصفوف: [{"date": "2026-09-01"|"", "treatment": "...", "response": "response"|"no_response"|""}]."""
    MAX_ROWS = 200
    RESPONSES = ('response', 'no_response')

    student    = models.ForeignKey(
        Student, on_delete=models.CASCADE,
        related_name='daily_followups', verbose_name='المستفيد',
    )
    department = models.CharField(max_length=10, choices=Department.choices, verbose_name='القسم')
    term       = models.ForeignKey(
        'core.AcademicTerm', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='daily_followups', verbose_name='الفصل الدراسي',
    )
    rows       = models.JSONField(default=list, blank=True, verbose_name='الصفوف')
    updated_by = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='+', verbose_name='آخر تعديل بواسطة',
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'متابعة يومية'
        verbose_name_plural = 'نماذج المتابعة اليومية'
        # التفرّد (مستفيد، قسم، فصل) يُضمن بالكود — مثل سجل الجلسات

    def __str__(self):
        return f'متابعة يومية {self.student.full_name} — {self.get_department_display()}'


class OTAssessment(models.Model):
    """تقييم العلاج الوظيفي للأطفال (Occupational therapy pediatric assessment).
    الإجابات في data بمفاتيح ثابتة لا تعتمد على اللغة — النموذج يُعرض ويُطبع بالعربي أو الإنجليزي."""
    class Lang(models.TextChoices):
        AR = 'ar', 'عربي'
        EN = 'en', 'English'

    student         = models.ForeignKey(
        Student, on_delete=models.CASCADE,
        related_name='ot_assessments', verbose_name='المستفيد',
    )
    assessment_date = models.DateField(verbose_name='تاريخ التقييم')
    specialist      = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='ot_assessments', verbose_name='الأخصائي',
    )
    lang            = models.CharField(max_length=2, choices=Lang.choices, default=Lang.AR, verbose_name='لغة النموذج')
    data            = models.JSONField(default=dict, blank=True, verbose_name='الإجابات')
    created_by      = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='+', verbose_name='أُنشئ بواسطة',
    )
    created_at      = models.DateTimeField(auto_now_add=True)
    updated_at      = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'تقييم علاج وظيفي'
        verbose_name_plural = 'تقييمات العلاج الوظيفي'
        ordering            = ['-assessment_date', '-id']

    def __str__(self):
        return f'تقييم علاج وظيفي — {self.student.full_name} — {self.assessment_date}'


class PTEvaluation(models.Model):
    """استمارة تقييم العلاج الطبيعي (Evaluation Sheet) — نفس فكرة تقييم العلاج الوظيفي:
    الإجابات في data بمفاتيح ثابتة، والنموذج يُعرض ويُطبع بالعربي أو الإنجليزي."""
    student         = models.ForeignKey(
        Student, on_delete=models.CASCADE,
        related_name='pt_evaluations', verbose_name='المستفيد',
    )
    assessment_date = models.DateField(verbose_name='تاريخ التقييم')
    specialist      = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='pt_evaluations', verbose_name='الأخصائي',
    )
    lang            = models.CharField(max_length=2, choices=OTAssessment.Lang.choices,
                                       default=OTAssessment.Lang.EN, verbose_name='لغة النموذج')
    data            = models.JSONField(default=dict, blank=True, verbose_name='الإجابات')
    created_by      = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL, null=True, blank=True,
        related_name='+', verbose_name='أُنشئ بواسطة',
    )
    created_at      = models.DateTimeField(auto_now_add=True)
    updated_at      = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'تقييم علاج طبيعي'
        verbose_name_plural = 'تقييمات العلاج الطبيعي'
        ordering            = ['-assessment_date', '-id']

    def __str__(self):
        return f'تقييم علاج طبيعي — {self.student.full_name} — {self.assessment_date}'


# ── الملف الطبي ───────────────────────────────────────────────────────────────

class StudentMedicalProfile(models.Model):
    """بيانات طبية شبه ثابتة — تُعدَّل نادرًا، بخلاف التشيك إن اليومي."""
    student         = models.OneToOneField(
        Student, on_delete=models.CASCADE,
        related_name='medical_profile', verbose_name='المستفيد',
    )
    height_cm       = models.PositiveIntegerField(null=True, blank=True, verbose_name='الطول (سم)')
    weight_kg       = models.PositiveIntegerField(null=True, blank=True, verbose_name='الوزن (كجم)')
    chronic_disease = models.TextField(blank=True, verbose_name='الأمراض المزمنة')
    medical_allergy = models.TextField(blank=True, verbose_name='الحساسية الطبية')
    food_allergy    = models.TextField(blank=True, verbose_name='الحساسية الغذائية')
    has_seizures    = models.BooleanField(default=False, verbose_name='يعاني من تشنجات')
    uses_nebulizer  = models.BooleanField(default=False, verbose_name='يستخدم جهاز الاستنشاق')
    notes           = models.TextField(blank=True, verbose_name='ملاحظات إضافية')
    created_at      = models.DateTimeField(auto_now_add=True)
    updated_at      = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'ملف طبي'
        verbose_name_plural  = 'الملفات الطبية'

    def __str__(self):
        return f'الملف الطبي — {self.student.full_name}'


class MedicalVisit(models.Model):
    """سجل زيارات التقييم الدورية (مستقر / غير مستقر)."""
    class Status(models.TextChoices):
        STABLE   = 'stable',   'مستقر'
        UNSTABLE = 'unstable', 'غير مستقر'

    student      = models.ForeignKey(
        Student, on_delete=models.CASCADE,
        related_name='medical_visits', verbose_name='المستفيد',
    )
    visit_date   = models.DateField(verbose_name='تاريخ الزيارة')
    status       = models.CharField(max_length=10, choices=Status.choices, verbose_name='الحالة')
    temperature  = models.DecimalField(
        max_digits=4, decimal_places=1, null=True, blank=True, verbose_name='درجة الحرارة',
    )  # متطلب وزاري — تُسجَّل بكل زيارة تقييم دورية
    notes        = models.TextField(blank=True, verbose_name='ملاحظات')
    evaluated_by = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='medical_visits', verbose_name='قُيِّم بواسطة',
    )
    created_at   = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name        = 'زيارة تقييم طبي'
        verbose_name_plural  = 'زيارات التقييم الطبي'
        ordering             = ['-visit_date']

    def __str__(self):
        return f'{self.student.full_name} — {self.visit_date} — {self.get_status_display()}'


class Medication(models.Model):
    """قائمة الأدوية الثابتة لكل طالب — يُبنى عليها التشيك إن اليومي."""
    student    = models.ForeignKey(
        Student, on_delete=models.CASCADE,
        related_name='medications', verbose_name='المستفيد',
    )
    name       = models.CharField(max_length=150, verbose_name='اسم الدواء')
    dose       = models.CharField(max_length=100, blank=True, verbose_name='الجرعة')
    frequency  = models.CharField(max_length=100, blank=True, verbose_name='عدد المرات باليوم')
    notes      = models.TextField(blank=True, verbose_name='ملاحظات')
    is_active  = models.BooleanField(default=True, verbose_name='نشط')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name        = 'دواء'
        verbose_name_plural  = 'الأدوية'
        ordering             = ['-is_active', 'name']

    def __str__(self):
        return f'{self.name} — {self.student.full_name}'


class DailyMedicalCheckIn(models.Model):
    """تشيك إن طبي واحد لكل طالب في اليوم — منفصل تمامًا عن حضور/غياب الطالب العام."""
    student    = models.ForeignKey(
        Student, on_delete=models.CASCADE,
        related_name='medical_checkins', verbose_name='المستفيد',
    )
    check_date = models.DateField(verbose_name='التاريخ')
    check_time = models.TimeField(null=True, blank=True, verbose_name='وقت الوصول')
    # القياسات الأساسية — تُقاس مرة واحدة يوميًا مع الوصول
    blood_pressure_systolic  = models.PositiveIntegerField(null=True, blank=True, verbose_name='الضغط الانقباضي')
    blood_pressure_diastolic = models.PositiveIntegerField(null=True, blank=True, verbose_name='الضغط الانبساطي')
    blood_sugar  = models.PositiveIntegerField(null=True, blank=True, verbose_name='سكر الدم')
    weight_kg    = models.PositiveIntegerField(null=True, blank=True, verbose_name='الوزن (كجم)')
    temperature  = models.DecimalField(max_digits=4, decimal_places=1, null=True, blank=True, verbose_name='درجة الحرارة')
    pulse        = models.PositiveIntegerField(null=True, blank=True, verbose_name='النبض')
    notes      = models.TextField(blank=True, verbose_name='ملاحظات')
    checked_by = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='medical_checkins', verbose_name='سُجِّل بواسطة',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'تشيك إن طبي'
        verbose_name_plural  = 'التشيك إن الطبي'
        ordering             = ['-check_date']
        unique_together      = ('student', 'check_date')

    def __str__(self):
        return f'{self.student.full_name} — {self.check_date}'


class MedicationAdministration(models.Model):
    """هل أُعطي دواء معيّن ضمن تشيك إن يوم معيّن."""
    checkin    = models.ForeignKey(
        DailyMedicalCheckIn, on_delete=models.CASCADE,
        related_name='medication_records', verbose_name='التشيك إن',
    )
    medication = models.ForeignKey(
        Medication, on_delete=models.CASCADE,
        related_name='administrations', verbose_name='الدواء',
    )
    given      = models.BooleanField(default=False, verbose_name='أُعطي')
    given_at   = models.TimeField(null=True, blank=True, verbose_name='وقت الإعطاء')
    notes      = models.CharField(max_length=200, blank=True, verbose_name='ملاحظات')

    class Meta:
        verbose_name        = 'إعطاء دواء'
        verbose_name_plural  = 'سجلات إعطاء الأدوية'
        unique_together      = ('checkin', 'medication')

    def __str__(self):
        return f'{self.medication.name} — {"أُعطي" if self.given else "لم يُعطَ"}'


# ── Guardian Portal Auth Token ─────────────────────────────────────────────────

class GuardianAuthToken(models.Model):
    """One-row-per-session token issued to a guardian for the Flutter portal."""
    guardian   = models.ForeignKey(
        Guardian, on_delete=models.CASCADE,
        related_name='auth_tokens', verbose_name='ولي الأمر',
    )
    key        = models.CharField(max_length=64, unique=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name        = 'رمز تحقق ولي الأمر'
        verbose_name_plural = 'رموز تحقق أولياء الأمور'

    def save(self, *args, **kwargs):
        if not self.key:
            import secrets
            self.key = secrets.token_hex(32)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"Token for {self.guardian.full_name}"

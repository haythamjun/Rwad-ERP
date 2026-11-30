from django.db import models
from django.contrib.contenttypes.models import ContentType
from django.contrib.contenttypes.fields import GenericForeignKey


class Department(models.TextChoices):
    """الأقسام التخصصية الخمسة — قائمة ثابتة، مشتركة بين apps.accounts وapps.students
    (كلا التطبيقين يستوردانها من هنا لتجنب تكرارها أو استيراد متبادل بينهما)."""
    SPEECH = 'speech', 'النطق واللغة'
    OT     = 'ot',     'العلاج الوظيفي'
    PT     = 'pt',     'العلاج الطبيعي'
    PSYCH  = 'psych',  'النفسي وتعديل السلوك'
    SOCIAL = 'social', 'الخدمة الاجتماعية'


class Branch(models.Model):
    name        = models.CharField(max_length=100, unique=True, verbose_name='اسم الفرع')
    city        = models.CharField(max_length=100, blank=True, verbose_name='المدينة')
    location    = models.CharField(max_length=200, blank=True, verbose_name='الموقع')
    phone       = models.CharField(max_length=20,  blank=True, verbose_name='هاتف الفرع')
    is_active   = models.BooleanField(default=True, verbose_name='نشط')
    created_at  = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name        = 'فرع'
        verbose_name_plural = 'الفروع'
        ordering            = ['name']

    def __str__(self):
        return self.name


class SiteSettings(models.Model):
    """صف واحد فقط (Singleton) — معلومات المركز الظاهرة في المستندات الرسمية مثل إشعار القبول."""
    center_name_ar = models.CharField(max_length=200, default='مركز رؤية للتأهيل', verbose_name='اسم المركز (عربي)')
    center_name_en = models.CharField(max_length=200, blank=True, default='Roya Rehabilitation Center', verbose_name='اسم المركز (إنجليزي)')
    phone          = models.CharField(max_length=20,  blank=True, verbose_name='رقم التواصل')
    email          = models.EmailField(blank=True, verbose_name='البريد الإلكتروني')
    website        = models.CharField(max_length=200, blank=True, verbose_name='الموقع الإلكتروني')
    address        = models.CharField(max_length=300, blank=True, verbose_name='العنوان')
    logo           = models.ImageField(upload_to='site/', null=True, blank=True, verbose_name='الشعار')
    weekly_off_days = models.JSONField(
        default=list, blank=True, verbose_name='أيام الإجازة الأسبوعية',
    )  # قائمة من: sunday/monday/tuesday/wednesday/thursday/friday/saturday
    caseload_limit_per_shift = models.PositiveSmallIntegerField(
        default=21, verbose_name='الحد الأقصى لمستفيدي الأخصائي في الفترة',
    )  # 0 = بلا حد
    updated_at     = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'إعدادات المركز'
        verbose_name_plural  = 'إعدادات المركز'

    def save(self, *args, **kwargs):
        self.pk = 1
        super().save(*args, **kwargs)

    @classmethod
    def get_solo(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    def __str__(self):
        return self.center_name_ar or 'إعدادات المركز'


class AcademicTerm(models.Model):
    """فصل دراسي — يُستخدم لتحديد نطاق أيام الدراسة المتوقعة عند احتساب نسبة الحضور."""
    name       = models.CharField(max_length=100, verbose_name='اسم الفصل الدراسي')
    start_date = models.DateField(verbose_name='تاريخ البداية')
    end_date   = models.DateField(verbose_name='تاريخ النهاية')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name        = 'فصل دراسي'
        verbose_name_plural  = 'الفصول الدراسية'
        ordering             = ['-start_date']

    def __str__(self):
        return self.name


class Holiday(models.Model):
    """عطلة رسمية أو مناسبة — تُستبعد من أيام الدراسة المتوقعة عند احتساب نسبة الحضور."""
    name       = models.CharField(max_length=200, verbose_name='اسم المناسبة/العطلة')
    start_date = models.DateField(verbose_name='من تاريخ')
    end_date   = models.DateField(verbose_name='إلى تاريخ')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name        = 'عطلة رسمية'
        verbose_name_plural  = 'العطل الرسمية'
        ordering             = ['-start_date']

    def __str__(self):
        return self.name


class Bus(models.Model):
    chassis_number = models.CharField(max_length=50, unique=True, verbose_name='رقم الهيكل')
    plate_number   = models.CharField(max_length=20,  unique=True, verbose_name='رقم اللوحة')
    brand          = models.CharField(max_length=100, verbose_name='ماركة المركبة')
    manufacture_year = models.PositiveIntegerField(verbose_name='سنة الصنع')
    serial_number  = models.CharField(max_length=50, blank=True, verbose_name='الرقم التسلسلي')
    branch = models.ForeignKey(
        Branch, on_delete=models.CASCADE,
        related_name='buses', verbose_name='الفرع',
    )
    registration_expiry = models.DateField(verbose_name='تاريخ انتهاء الاستمارة')
    inspection_expiry   = models.DateField(verbose_name='تاريخ انتهاء الفحص الدوري')
    # اختياري — الباصات القديمة سُجّلت قبل إضافة التأمين
    insurance_start     = models.DateField(null=True, blank=True, verbose_name='تاريخ بداية التأمين')
    insurance_expiry    = models.DateField(null=True, blank=True, verbose_name='تاريخ انتهاء التأمين')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'باص'
        verbose_name_plural  = 'الباصات'
        ordering             = ['-created_at']

    def __str__(self):
        return f'{self.brand} — {self.plate_number}'


class BusShift(models.Model):
    """فترة تشغيل على باص معيّن (صباحي/مسائي) — لكل فترة سائق ومشرف/ة مستقلان،
    بما إن نفس الباص (المركبة) قد يشتغل عليه طاقم مختلف صباحًا عن مساءً."""
    class Shift(models.TextChoices):
        MORNING = 'morning', 'صباحي'
        EVENING = 'evening', 'مسائي'

    bus = models.ForeignKey(
        Bus, on_delete=models.CASCADE,
        related_name='shifts', verbose_name='الباص',
    )
    shift = models.CharField(max_length=10, choices=Shift.choices, verbose_name='الفترة')
    driver = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL,
        null=True, blank=True, limit_choices_to={'role': 'driver'},
        related_name='driven_bus_shifts', verbose_name='السائق',
    )
    supervisor = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL,
        null=True, blank=True, limit_choices_to={'role': 'bus_supervisor'},
        related_name='supervised_bus_shifts', verbose_name='المشرف/ة',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'فترة تشغيل الباص'
        verbose_name_plural  = 'فترات تشغيل الباصات'
        unique_together      = ('bus', 'shift')
        ordering             = ['bus', 'shift']

    def __str__(self):
        return f'{self.bus} — {self.get_shift_display()}'


class Classroom(models.Model):
    """فصل دراسي (صف) — معلم/ة ثابت لمجموعة طلاب، لأغراض التصنيف والعرض فقط
    حاليًا (بلا أي تكامل مع الحضور أو الجدول)."""
    name    = models.CharField(max_length=100, verbose_name='اسم الفصل')
    branch  = models.ForeignKey(
        Branch, on_delete=models.CASCADE,
        related_name='classrooms', verbose_name='الفرع',
    )
    teacher = models.ForeignKey(
        'accounts.User', on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='taught_classrooms', verbose_name='المعلم/ة',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name        = 'فصل'
        verbose_name_plural  = 'الفصول'
        unique_together      = ('branch', 'name')
        ordering             = ['branch', 'name']

    def __str__(self):
        return f'{self.name} — {self.branch}'


class AuditLog(models.Model):
    class Action(models.TextChoices):
        CREATE = 'create', 'إضافة'
        UPDATE = 'update', 'تعديل'
        DELETE = 'delete', 'حذف'
        VIEW = 'view', 'عرض'
        LOGIN = 'login', 'تسجيل دخول'
        LOGOUT = 'logout', 'تسجيل خروج'
        EXPORT = 'export', 'تصدير'

    user = models.ForeignKey(
        'accounts.User',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        verbose_name='المستخدم',
    )
    action = models.CharField(max_length=20, choices=Action.choices, verbose_name='العملية')

    content_type = models.ForeignKey(
        ContentType, on_delete=models.SET_NULL, null=True, blank=True
    )
    object_id = models.PositiveIntegerField(null=True, blank=True)
    content_object = GenericForeignKey('content_type', 'object_id')

    object_repr = models.CharField(max_length=200, blank=True, verbose_name='العنصر')
    changes = models.JSONField(default=dict, verbose_name='التغييرات')
    ip_address = models.GenericIPAddressField(null=True, blank=True, verbose_name='عنوان IP')
    timestamp = models.DateTimeField(auto_now_add=True, verbose_name='الوقت')

    class Meta:
        verbose_name = 'سجل مراجعة'
        verbose_name_plural = 'سجلات المراجعة'
        ordering = ['-timestamp']

    def __str__(self):
        return f"{self.user} | {self.get_action_display()} | {self.object_repr} | {self.timestamp:%Y-%m-%d %H:%M}"

from rest_framework import generics, status, filters
from rest_framework import serializers as drf_serializers
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.exceptions import PermissionDenied
from django_filters.rest_framework import DjangoFilterBackend
from django.http import HttpResponse
from django.shortcuts import get_object_or_404

import csv
import io
import re

import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment

from .models import Student, Guardian, FamilyInfo, StudentAttachment
from .serializers import (
    StudentListSerializer,
    StudentDetailSerializer,
    StudentCreateUpdateSerializer,
    GuardianSerializer,
    FamilyInfoSerializer,
    StudentAttachmentSerializer,
)
from .filters import StudentFilter
from .permissions import (
    CanWrite, CanDelete, CanExport, CanImport, CanViewMedical, CanEditMedical, CanViewConfidential,
)
from .serializers import can_view_confidential, CONFIDENTIAL_ATTACHMENT_TYPES
from rest_framework.filters import SearchFilter


class _StudentSearchFilter(SearchFilter):
    """البحث برقم الهوية فقط لمن يرى البيانات السرية — وإلا يقدر يتحقق من هوية."""
    def get_search_fields(self, view, request):
        fields = super().get_search_fields(view, request) or []
        if can_view_confidential(request):
            return fields
        return [f for f in fields if f != 'national_id']
from apps.core.utils import log_action


def _teacher_classroom_ids(user):
    """أرقام الفصول اللي المستخدم معلم/ة فيها، أو None لو مو معلم فصل إطلاقًا.
    يُفحص قبل الفرع/المدينة بكل دوال النطاق أدناه — أضيق منهما ويستبدلهما بالكامل."""
    from apps.core.models import Classroom
    ids = list(Classroom.objects.filter(teacher=user).values_list('id', flat=True))
    return ids or None


def _specialist_caseload_ids(user):
    """أرقام الطلاب الموكَلين لهذا الأخصائي بأي قسم تخصصي، أو None لو ماله أي
    تكليف. يُفحص بعد فصل المعلم مباشرة (فقط لو المستخدم ليس معلم فصل) — نفس
    أسبقية _teacher_classroom_ids تمامًا، أضيق من الفرع/المدينة ويستبدلهما بالكامل."""
    from .models import StudentSpecialistAssignment
    ids = list(
        StudentSpecialistAssignment.objects.filter(specialist=user).values_list('student_id', flat=True).distinct()
    )
    return ids or None


def _apply_scope(user, qs):
    """Restrict a Student queryset to the user's classroom (if a classroom teacher),
    else specialist caseload (if a specialist with assignments), else assigned
    branch/city. Admin sees all."""
    if user.is_admin:
        return qs
    if user.is_transport_staff:
        return qs.none()
    classroom_ids = _teacher_classroom_ids(user)
    if classroom_ids is not None:
        return qs.filter(classroom_id__in=classroom_ids)
    caseload_ids = _specialist_caseload_ids(user)
    if caseload_ids is not None:
        return qs.filter(id__in=caseload_ids)
    if user.assigned_branch_id:
        return qs.filter(branch_id=user.assigned_branch_id)
    if user.assigned_city:
        return qs.filter(branch__city=user.assigned_city)
    # بلا فرع/مدينة: المدير العام يرى الكل، وغيره لا يرى شيئًا حتى يُعيَّن له فرع
    # (كان يرى كل الطلاب — ثغرة: استقبال/مشاهد بلا فرع يطّلع على كل المستفيدين)
    return qs if user.is_manager_or_above else qs.none()


def _scope_branch_ids(user):
    """أرقام الفروع المسموح بها للمستخدم: None تعني بلا تقييد (مدير النظام، أو
    مدير بلا فرع/مدينة معيَّنة)؛ [] = ولا فرع (غير المدير بلا فرع يُعيَّن له). لمعلم الفصل أو المختص: فروع فصوله/مستفيديه
    (بوابة خشنة لمسارات معامل branch الصريح — التضييق الحقيقي لطلابه تحديدًا
    يصير عبر _apply_scope/_scope_by_student)."""
    if user.is_admin:
        return None
    if user.is_transport_staff:
        return []  # ولا فرع — يُسقط كل بيانات الطلاب
    classroom_ids = _teacher_classroom_ids(user)
    if classroom_ids is not None:
        from apps.core.models import Classroom
        return list(
            Classroom.objects.filter(id__in=classroom_ids).values_list('branch_id', flat=True).distinct()
        )
    caseload_ids = _specialist_caseload_ids(user)
    if caseload_ids is not None:
        return list(
            Student.objects.filter(id__in=caseload_ids).values_list('branch_id', flat=True).distinct()
        )
    if user.assigned_branch_id:
        return [user.assigned_branch_id]
    if user.assigned_city:
        from apps.core.models import Branch
        return list(
            Branch.objects.filter(city=user.assigned_city).values_list('id', flat=True)
        )
    return None if user.is_manager_or_above else []


def _scope_by_student(user, qs, path='student'):
    """يقصر queryset لنموذج مرتبط بـ Student على فصل المستخدم (لو معلم فصل)،
    أو عهدته (لو مختص له تكليفات)، وإلا على فروعه، عبر <path>__classroom_id
    أو <path>_id أو <path>__branch_id."""
    if user.is_admin:
        return qs
    if user.is_transport_staff:
        return qs.none()
    classroom_ids = _teacher_classroom_ids(user)
    if classroom_ids is not None:
        return qs.filter(**{f'{path}__classroom_id__in': classroom_ids})
    caseload_ids = _specialist_caseload_ids(user)
    if caseload_ids is not None:
        return qs.filter(**{f'{path}_id__in': caseload_ids})
    ids = _scope_branch_ids(user)
    if ids is None:
        return qs
    return qs.filter(**{f'{path}__branch_id__in': ids})


def _student_in_scope(user, student):
    """نفس منطق _assert_student_in_scope لكن ترجع True/False بدل رفع استثناء —
    مناسبة لحلقات تخطي-وتكمل بدل إيقاف الطلب كامل."""
    if user.is_admin:
        return True
    if user.is_transport_staff:
        return False
    classroom_ids = _teacher_classroom_ids(user)
    if classroom_ids is not None:
        return student.classroom_id in classroom_ids
    caseload_ids = _specialist_caseload_ids(user)
    if caseload_ids is not None:
        return student.id in caseload_ids
    ids = _scope_branch_ids(user)
    return ids is None or student.branch_id in ids


def _assert_student_in_scope(user, student):
    """يرفع 403 إن كان الطالب خارج نطاق المستخدم (فصله لو معلم، وإلا فروعه) —
    يُستخدم عند الإنشاء/التعديل حيث نجلب الطالب بـ get_object_or_404."""
    if not _student_in_scope(user, student):
        raise PermissionDenied('لا تملك صلاحية الوصول لبيانات هذا الطالب')


def _assert_branch_in_scope(user, branch_id):
    """يرفع 403 إن طلب مستخدم مقيَّد فرعًا خارج نطاقه (لمسارات معامل branch الصريح)."""
    ids = _scope_branch_ids(user)
    if ids is None or branch_id is None:
        return
    try:
        branch_id = int(branch_id)
    except (TypeError, ValueError):
        raise PermissionDenied('معامل الفرع غير صالح')
    if branch_id not in ids:
        raise PermissionDenied('لا تملك صلاحية الوصول لبيانات هذا الفرع')


class StudentListCreateView(generics.ListCreateAPIView):
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    filter_backends = [DjangoFilterBackend, _StudentSearchFilter, filters.OrderingFilter]
    filterset_class = StudentFilter
    search_fields = ['first_name', 'middle_name', 'grandfather_name', 'family_name', 'national_id', 'file_number']
    ordering_fields = ['first_name', 'family_name', 'registration_date', 'created_at', 'file_number']
    ordering = ['-created_at']

    def get_queryset(self):
        qs = Student.objects.select_related('created_by').prefetch_related('guardians', 'family_info')
        qs = _apply_scope(self.request.user, qs)
        # فلتر "عهدة مختص بقسم معيّن" — يدوي (لا عبر StudentFilter/django_filters)
        # لتجنب فلترة مزدوجة على علاقة عكسية بصفين مختلفين. لازم للمدير المتصفّح
        # عهدة مختص آخر من صفحة القسم (النطاق التلقائي أعلاه يخدم المختص نفسه فقط).
        specialist_id = self.request.query_params.get('specialist')
        department = self.request.query_params.get('department')
        if specialist_id and department:
            if not (self.request.user.is_admin or str(self.request.user.id) == str(specialist_id)):
                raise PermissionDenied('لا تملك صلاحية عرض عهدة أخصائي آخر')
            qs = qs.filter(
                specialist_assignments__specialist_id=specialist_id,
                specialist_assignments__department=department,
            )
        return qs

    def get_serializer_class(self):
        if self.request.method == 'POST':
            return StudentCreateUpdateSerializer
        return StudentListSerializer

    def get_permissions(self):
        if self.request.method == 'POST':
            # التسجيل يُدخل الهوية وتواصل أولياء الأمر ودراسة الحالة
            return [CanWrite(), CanViewConfidential()]
        return [IsAuthenticated()]

    def perform_create(self, serializer):
        student = serializer.save()
        log_action(self.request, 'create', student, str(student))


class StudentDetailView(generics.RetrieveUpdateDestroyAPIView):
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_queryset(self):
        qs = Student.objects.select_related('created_by').prefetch_related('guardians', 'family_info', 'attachments')
        return _apply_scope(self.request.user, qs)

    def get_serializer_class(self):
        if self.request.method in ['PUT', 'PATCH']:
            return StudentCreateUpdateSerializer
        return StudentDetailSerializer

    def get_permissions(self):
        if self.request.method in ['PUT', 'PATCH']:
            return [CanWrite()]
        if self.request.method == 'DELETE':
            return [CanDelete()]
        return [IsAuthenticated()]

    def perform_update(self, serializer):
        student = serializer.save()
        log_action(self.request, 'update', student, str(student))

    def perform_destroy(self, instance):
        log_action(self.request, 'delete', instance, str(instance))
        instance.delete()


# ──────────────────────────────────────────────────────────────────────────────
# Accept / Reject student
# ──────────────────────────────────────────────────────────────────────────────

class AcceptStudentView(APIView):
    """Activate a pending student. Requires CanDelete (manager+) so the same
    person who registers a student cannot also approve their own submission —
    mirrors RejectStudentView's permission level for a real approval workflow."""
    permission_classes = [CanDelete]

    def post(self, request, pk):
        student = get_object_or_404(Student, pk=pk)
        if student.status != Student.Status.PENDING:
            return Response(
                {'detail': 'لا يمكن قبول طالب حالته الحالية ليست "قيد انتظار القبول".'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        student.status = Student.Status.ACTIVE
        student.save(update_fields=['status', 'updated_at'])
        log_action(request, 'update', student, f'قبول الطالب: {student}')
        return Response({'status': 'active'})


class RejectStudentView(APIView):
    permission_classes = [CanDelete]

    def post(self, request, pk):
        student = get_object_or_404(Student, pk=pk)
        reason = (request.data.get('reason') or '').strip()
        if not reason:
            return Response(
                {'reason': ['سبب الرفض مطلوب']},
                status=status.HTTP_400_BAD_REQUEST,
            )
        student.status = Student.Status.REJECTED
        student.rejection_reason = reason
        student.save(update_fields=['status', 'rejection_reason', 'updated_at'])
        log_action(request, 'update', student, f'رفض الطالب: {student}')
        return Response({'status': 'rejected', 'rejection_reason': reason})


class RestoreStudentView(APIView):
    permission_classes = [CanDelete]

    def post(self, request, pk):
        student = get_object_or_404(Student, pk=pk)
        student.status = Student.Status.PENDING
        student.rejection_reason = ''
        student.save(update_fields=['status', 'rejection_reason', 'updated_at'])
        log_action(request, 'update', student, f'استعادة الطالب: {student}')
        return Response({'status': 'pending'})


# ──────────────────────────────────────────────────────────────────────────────
# Guardian views
# ──────────────────────────────────────────────────────────────────────────────

class GuardianListCreateView(generics.ListCreateAPIView):
    serializer_class = GuardianSerializer

    def get_queryset(self):
        return _scope_by_student(
            self.request.user,
            Guardian.objects.filter(student_id=self.kwargs['student_pk']),
        )

    def get_permissions(self):
        if self.request.method == 'POST':
            return [CanWrite(), CanViewConfidential()]
        return [IsAuthenticated()]

    def perform_create(self, serializer):
        student = get_object_or_404(Student, pk=self.kwargs['student_pk'])
        _assert_student_in_scope(self.request.user, student)
        guardian = serializer.save(student=student)
        log_action(self.request, 'create', guardian, str(guardian))


class GuardianDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = GuardianSerializer

    def get_queryset(self):
        return _scope_by_student(
            self.request.user,
            Guardian.objects.filter(student_id=self.kwargs['student_pk']),
        )

    def get_permissions(self):
        if self.request.method in ['PUT', 'PATCH']:
            return [CanWrite(), CanViewConfidential()]
        if self.request.method == 'DELETE':
            return [CanDelete(), CanViewConfidential()]
        return [IsAuthenticated()]

    def perform_update(self, serializer):
        guardian = serializer.save()
        log_action(self.request, 'update', guardian, str(guardian))

    def perform_destroy(self, instance):
        log_action(self.request, 'delete', instance, str(instance))
        instance.delete()


# ──────────────────────────────────────────────────────────────────────────────
# FamilyInfo views
# ──────────────────────────────────────────────────────────────────────────────

class FamilyInfoView(APIView):
    """دراسة الحالة — بيانات سرية كاملة (قراءة وكتابة)."""
    def get_permissions(self):
        if self.request.method in ['POST', 'PUT', 'PATCH']:
            return [CanWrite(), CanViewConfidential()]
        return [IsAuthenticated(), CanViewConfidential()]

    def get(self, request, student_pk):
        student = get_object_or_404(Student, pk=student_pk)
        _assert_student_in_scope(request.user, student)
        try:
            family = student.family_info
        except FamilyInfo.DoesNotExist:
            return Response(
                {'detail': 'لا توجد بيانات أسرة لهذا الطالب بعد'},
                status=status.HTTP_404_NOT_FOUND,
            )
        serializer = FamilyInfoSerializer(family)
        return Response(serializer.data)

    def post(self, request, student_pk):
        student = get_object_or_404(Student, pk=student_pk)
        _assert_student_in_scope(request.user, student)
        if hasattr(student, 'family_info'):
            return Response(
                {'detail': 'يوجد بالفعل سجل أسرة لهذا الطالب. استخدم PUT للتعديل.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        serializer = FamilyInfoSerializer(data=request.data)
        if serializer.is_valid():
            family = serializer.save(student=student)
            log_action(request, 'create', family, str(family))
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def put(self, request, student_pk):
        student = get_object_or_404(Student, pk=student_pk)
        _assert_student_in_scope(request.user, student)
        try:
            family = student.family_info
        except FamilyInfo.DoesNotExist:
            return Response(
                {'detail': 'لا توجد بيانات أسرة. استخدم POST لإنشائها أولاً.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        serializer = FamilyInfoSerializer(family, data=request.data, partial=True)
        if serializer.is_valid():
            family = serializer.save()
            log_action(request, 'update', family, str(family))
            return Response(serializer.data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


# ──────────────────────────────────────────────────────────────────────────────
# Attachment views
# ──────────────────────────────────────────────────────────────────────────────

class StudentAttachmentListView(generics.ListCreateAPIView):
    serializer_class = StudentAttachmentSerializer
    parser_classes = [MultiPartParser, FormParser]

    def get_queryset(self):
        qs = _scope_by_student(
            self.request.user,
            StudentAttachment.objects.filter(student_id=self.kwargs['student_pk']),
        )
        if not can_view_confidential(self.request):
            qs = qs.exclude(attachment_type__in=CONFIDENTIAL_ATTACHMENT_TYPES)
        return qs

    def get_permissions(self):
        if self.request.method == 'POST':
            return [CanWrite()]
        return [IsAuthenticated()]

    def perform_create(self, serializer):
        student = get_object_or_404(Student, pk=self.kwargs['student_pk'])
        _assert_student_in_scope(self.request.user, student)
        attachment = serializer.save(student=student, uploaded_by=self.request.user)
        log_action(self.request, 'create', attachment, str(attachment))


class StudentAttachmentDeleteView(generics.DestroyAPIView):
    serializer_class = StudentAttachmentSerializer
    permission_classes = [CanDelete]

    def get_queryset(self):
        return _scope_by_student(
            self.request.user,
            StudentAttachment.objects.filter(student_id=self.kwargs['student_pk']),
        )

    def perform_destroy(self, instance):
        log_action(self.request, 'delete', instance, str(instance))
        instance.file.delete(save=False)
        instance.delete()


# ──────────────────────────────────────────────────────────────────────────────
# Export
# ──────────────────────────────────────────────────────────────────────────────

class StudentExportView(APIView):
    # التصدير يشمل الهويات والجوالات ودراسة الحالة كاملة
    permission_classes = [CanExport, CanViewConfidential]

    def get(self, request):
        students = _apply_scope(
            request.user,
            Student.objects.all()
            .prefetch_related('guardians')
            .select_related('family_info')
            .order_by('file_number'),
        )

        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = 'بيانات المستفيدين'
        ws.sheet_view.rightToLeft = True

        # ── Group headers (row 1) ──────────────────────────────────────
        GROUP_HEADERS = [
            ('بيانات المستفيد',          1,  15),
            ('بيانات ولي الأمر',         16, 24),
            ('دراسة الحالة الاجتماعية',  25, 31),
        ]
        group_fill = PatternFill(start_color='0F2A47', end_color='0F2A47', fill_type='solid')
        group_font = Font(color='FFFFFF', bold=True, size=13)
        for title, start_col, end_col in GROUP_HEADERS:
            ws.merge_cells(start_row=1, start_column=start_col,
                           end_row=1,   end_column=end_col)
            cell = ws.cell(row=1, column=start_col, value=title)
            cell.fill      = group_fill
            cell.font      = group_font
            cell.alignment = Alignment(horizontal='center', vertical='center')

        # ── Column headers (row 2) ─────────────────────────────────────
        headers = [
            # بيانات المستفيد
            'رقم الملف', 'تاريخ التسجيل', 'الاسم الأول', 'اسم الأب', 'اسم الجد', 'اسم العائلة',
            'رقم الهوية', 'تاريخ الميلاد', 'الجنس', 'الجنسية', 'الحالة',
            'نوع الإعاقة ودرجتها', 'التشخيص', 'درجة الذكاء', 'جهة الإحالة',
            # بيانات ولي الأمر
            'اسم ولي الأمر', 'صلة القرابة', 'رقم هوية ولي الأمر',
            'رقم الجوال', 'جوال إضافي', 'البريد الإلكتروني',
            'العنوان', 'جهة التواصل الرئيسية', 'ملاحظات ولي الأمر',
            # دراسة الحالة
            'عدد أفراد الأسرة', 'ترتيب المستفيد', 'حالة الوالدين',
            'الدخل الشهري (ريال)', 'الدخل التقريبي', 'نوع السكن',
            'ملاحظات اجتماعية',
        ]

        header_fill = PatternFill(start_color='1E3A5F', end_color='1E3A5F', fill_type='solid')
        header_font = Font(color='FFFFFF', bold=True, size=11)
        ws.row_dimensions[1].height = 22
        ws.row_dimensions[2].height = 22

        for col_idx, header in enumerate(headers, 1):
            cell = ws.cell(row=2, column=col_idx, value=header)
            cell.fill      = header_fill
            cell.font      = header_font
            cell.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
            ws.column_dimensions[cell.column_letter].width = 17

        # ── Data rows ─────────────────────────────────────────────────
        alt_fill = PatternFill(start_color='EEF2F8', end_color='EEF2F8', fill_type='solid')

        for row_idx, student in enumerate(students, 3):
            guardian = (
                student.guardians.filter(is_primary_contact=True).first()
                or student.guardians.first()
            )
            fam = getattr(student, 'family_info', None)
            row_fill = alt_fill if row_idx % 2 == 0 else None

            data = [
                # بيانات المستفيد
                student.file_number,
                str(student.registration_date),
                student.first_name,
                student.middle_name,
                student.grandfather_name,
                student.family_name,
                student.national_id,
                str(student.date_of_birth),
                student.get_gender_display(),
                student.nationality,
                student.get_status_display(),
                student.disability_display,
                student.diagnosis or '',
                student.iq_score if student.iq_score is not None else '',
                student.get_referral_source_display()  if student.referral_source  else '',
                # بيانات ولي الأمر
                guardian.full_name          if guardian else '',
                guardian.get_relationship_display() if guardian else '',
                guardian.national_id        if guardian else '',
                guardian.phone              if guardian else '',
                guardian.phone_alt          if guardian else '',
                guardian.email              if guardian else '',
                guardian.address            if guardian else '',
                'نعم' if (guardian and guardian.is_primary_contact) else 'لا',
                guardian.notes              if guardian else '',
                # دراسة الحالة
                fam.family_size    if fam else '',
                fam.sibling_order  if fam else '',
                fam.get_parents_status_display() if fam else '',
                fam.monthly_income if fam else '',
                fam.get_income_range_display()   if fam else '',
                fam.get_housing_type_display()   if fam else '',
                fam.social_notes   if fam else '',
            ]
            for col_idx, value in enumerate(data, 1):
                cell = ws.cell(row=row_idx, column=col_idx, value=value)
                cell.alignment = Alignment(horizontal='right', vertical='center')
                if row_fill:
                    cell.fill = row_fill

        response = HttpResponse(
            content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )
        response['Content-Disposition'] = 'attachment; filename="students_roya.xlsx"'
        wb.save(response)

        log_action(request, 'export', None, 'تصدير قائمة الطلاب إلى Excel')
        return response


# ──────────────────────────────────────────────────────────────────────────────
# Import
# ──────────────────────────────────────────────────────────────────────────────

GENDER_MAP = {'ذكر': 'male', 'أنثى': 'female', 'male': 'male', 'female': 'female'}

STATUS_MAP = {
    'في انتظار القبول': 'pending',    'pending':     'pending',
    'نشط':              'active',     'active':      'active',
    'غير نشط':          'inactive',   'inactive':    'inactive',
    'خرّيج':            'graduated',  'graduated':   'graduated',
    'موقوف':            'suspended',  'suspended':   'suspended',
    'محوّل':            'transferred','transferred': 'transferred',
    'مرفوض':            'rejected',   'rejected':    'rejected',
}

DISABILITY_MAP = {
    'إعاقة ذهنية': 'intellectual', 'intellectual': 'intellectual',
    'طيف التوحد': 'autism', 'autism': 'autism',
    'متلازمة داون': 'down', 'down': 'down',
    'إعاقة حركية': 'physical', 'physical': 'physical',
    'إعاقة سمعية': 'hearing', 'hearing': 'hearing',
    'إعاقة بصرية': 'visual', 'visual': 'visual',
    'إعاقة لغوية / نطقية': 'speech', 'speech': 'speech',
    'صعوبات تعلم': 'learning', 'learning': 'learning',
    'اضطراب سلوكي': 'behavioral', 'behavioral': 'behavioral',
    'إعاقة مركّبة': 'multiple', 'multiple': 'multiple',
    'أخرى': 'other', 'other': 'other',
}

DEGREE_MAP = {
    'بسيطة': 'mild', 'mild': 'mild',
    'متوسطة': 'moderate', 'moderate': 'moderate',
    'شديدة': 'severe', 'severe': 'severe',
    'شديدة جداً': 'profound', 'profound': 'profound',
}


def _parse_disability_cell(raw):
    """Parse a 'نوع (درجة)، نوع (درجة)' cell into [{'type', 'degree'}, ...].
    Degree in parentheses is optional; entries are separated by an Arabic or
    Latin comma. Unrecognized type tokens are silently skipped."""
    if not raw:
        return []
    entries = []
    for chunk in re.split(r'[,،]', raw):
        chunk = chunk.strip()
        if not chunk:
            continue
        m = re.match(r'^(.+?)\s*\((.+?)\)\s*$', chunk)
        type_label, degree_label = (m.group(1).strip(), m.group(2).strip()) if m else (chunk, '')
        t = DISABILITY_MAP.get(type_label)
        if not t:
            continue
        entries.append({'type': t, 'degree': DEGREE_MAP.get(degree_label, '')})
    return entries


EDU_MAP = {
    'لا يتعلم': 'none', 'none': 'none',
    'رياض أطفال': 'kindergarten', 'kindergarten': 'kindergarten',
    'ابتدائي': 'elementary', 'elementary': 'elementary',
    'متوسط': 'intermediate', 'intermediate': 'intermediate',
    'ثانوي': 'secondary', 'secondary': 'secondary',
    'جامعي': 'university', 'university': 'university',
    'برنامج تربية خاصة': 'special', 'special': 'special',
}

REFERRAL_MAP = {
    'مستشفى / عيادة': 'hospital', 'hospital': 'hospital',
    'مدرسة': 'school', 'school': 'school',
    'الأسرة مباشرة': 'family', 'family': 'family',
    'جمعية / مؤسسة': 'ngo', 'ngo': 'ngo',
    'وزارة / جهة حكومية': 'ministry', 'ministry': 'ministry',
    'طبيب / معالج': 'specialist', 'specialist': 'specialist',
    'أخرى': 'other', 'other': 'other',
}


def _cell(row, idx):
    val = row[idx].value
    return str(val).strip() if val is not None else ''


class StudentImportView(APIView):
    parser_classes = [MultiPartParser, FormParser]
    permission_classes = [CanImport]

    def post(self, request):
        from datetime import date as date_type

        file = request.FILES.get('file')
        if not file:
            return Response({'detail': 'لم يتم إرفاق ملف.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            wb = openpyxl.load_workbook(file, data_only=True)
            ws = wb.active
        except Exception:
            return Response({'detail': 'تعذّر قراءة الملف. تأكد أنه ملف Excel صحيح.'}, status=status.HTTP_400_BAD_REQUEST)

        rows = list(ws.iter_rows(min_row=2))
        if not rows:
            return Response({'detail': 'الملف فارغ.'}, status=status.HTTP_400_BAD_REQUEST)

        created, skipped, errors = 0, 0, []

        for i, row in enumerate(rows, start=2):
            if len(row) < 8:
                continue

            first_name       = _cell(row, 0)
            middle_name      = _cell(row, 1)
            grandfather_name = _cell(row, 2)
            family_name      = _cell(row, 3)
            national_id      = _cell(row, 4)
            dob_raw          = _cell(row, 5)
            gender_raw       = _cell(row, 6)
            nationality      = _cell(row, 7)

            if not any([first_name, family_name, national_id, dob_raw]):
                continue  # صف فارغ

            row_errors = []

            if not first_name:
                row_errors.append('الاسم الأول مطلوب')
            if not family_name:
                row_errors.append('اسم العائلة مطلوب')
            if not national_id:
                row_errors.append('رقم الهوية مطلوب')
            elif not national_id.isdigit() or len(national_id) != 10:
                row_errors.append('رقم الهوية يجب أن يكون 10 أرقام')
            if not nationality:
                row_errors.append('الجنسية مطلوبة')

            gender = GENDER_MAP.get(gender_raw)
            if not gender:
                row_errors.append(f'الجنس غير صحيح: "{gender_raw}" — استخدم: ذكر أو أنثى')

            try:
                if isinstance(row[5].value, date_type):
                    dob = row[5].value
                else:
                    from datetime import datetime
                    dob = datetime.strptime(dob_raw, '%Y-%m-%d').date()
                today = date_type.today()
                if dob > today:
                    row_errors.append('تاريخ الميلاد في المستقبل')
                elif dob < today.replace(year=today.year - 100):
                    row_errors.append('تاريخ الميلاد أكبر من 100 سنة')
            except (ValueError, TypeError):
                row_errors.append(f'تاريخ الميلاد غير صحيح: "{dob_raw}" — الصيغة المطلوبة: YYYY-MM-DD')
                dob = None

            full_name_display = f"{first_name} {family_name}".strip()

            if row_errors:
                errors.append({'row': i, 'name': full_name_display or '—', 'errors': row_errors})
                skipped += 1
                continue

            if Student.objects.filter(national_id=national_id).exists():
                errors.append({'row': i, 'name': full_name_display, 'errors': [f'رقم الهوية {national_id} مسجّل مسبقاً']})
                skipped += 1
                continue

            status_val        = STATUS_MAP.get(_cell(row, 8) if len(row) > 8 else '', 'pending') or 'pending'
            reg_date_raw      = _cell(row, 9) if len(row) > 9 else ''
            disability_raw    = _cell(row, 10) if len(row) > 10 else ''
            diagnosis         = _cell(row, 11) if len(row) > 11 else ''
            iq_score_raw      = _cell(row, 12) if len(row) > 12 else ''
            edu_raw           = _cell(row, 13) if len(row) > 13 else ''
            school_name       = _cell(row, 14) if len(row) > 14 else ''
            grade             = _cell(row, 15) if len(row) > 15 else ''
            referral_raw      = _cell(row, 16) if len(row) > 16 else ''
            notes             = _cell(row, 17) if len(row) > 17 else ''

            iq_score = None
            if iq_score_raw:
                try:
                    parsed_iq = int(float(iq_score_raw))
                    if 1 <= parsed_iq <= 200:
                        iq_score = parsed_iq
                except (ValueError, TypeError):
                    pass  # قيمة غير رقمية — تُترك فارغة بدل رفض الصف بالكامل

            from datetime import date as date_type2
            try:
                if len(row) > 9 and isinstance(row[9].value, date_type2):
                    reg_date = row[9].value
                elif reg_date_raw:
                    from datetime import datetime
                    reg_date = datetime.strptime(reg_date_raw, '%Y-%m-%d').date()
                else:
                    reg_date = date_type2.today()
            except (ValueError, TypeError):
                reg_date = date_type2.today()

            Student.objects.create(
                first_name        = first_name,
                middle_name       = middle_name,
                grandfather_name  = grandfather_name,
                family_name       = family_name,
                national_id       = national_id,
                date_of_birth     = dob,
                gender            = gender,
                nationality       = nationality,
                status            = status_val,
                registration_date = reg_date,
                disability_type   = _parse_disability_cell(disability_raw),
                diagnosis         = diagnosis,
                iq_score          = iq_score,
                educational_level = EDU_MAP.get(edu_raw, ''),
                school_name       = school_name,
                grade             = grade,
                referral_source   = REFERRAL_MAP.get(referral_raw, ''),
                notes             = notes,
                created_by        = request.user,
            )
            created += 1

        log_action(request, 'create', None, f'استيراد {created} طالب من Excel')
        return Response({
            'created': created,
            'skipped': skipped,
            'errors':  errors,
        }, status=status.HTTP_200_OK)


class StudentImportTemplateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = 'قالب استيراد الطلاب'
        ws.sheet_view.rightToLeft = True

        headers = [
            'الاسم الأول *',
            'اسم الأب *',
            'اسم الجد',
            'اسم العائلة *',
            'رقم الهوية * (10 أرقام)',
            'تاريخ الميلاد * (YYYY-MM-DD)',
            'الجنس * (ذكر/أنثى)',
            'الجنسية *',
            'الحالة (نشط / في انتظار القبول / غير نشط / خرّيج / موقوف / محوّل)',
            'تاريخ التسجيل (YYYY-MM-DD)',
            'نوع الإعاقة ودرجتها — نوع (درجة)، نوع (درجة)... — الأنواع: إعاقة ذهنية / طيف التوحد / متلازمة داون / '
            'إعاقة حركية / إعاقة سمعية / إعاقة بصرية / إعاقة لغوية / نطقية / صعوبات تعلم / اضطراب سلوكي / إعاقة مركّبة / أخرى '
            '— الدرجات: بسيطة / متوسطة / شديدة / شديدة جداً (اختيارية)',
            'التشخيص التفصيلي',
            'درجة الذكاء (رقم، اختياري)',
            'المستوى التعليمي (لا يتعلم / رياض أطفال / ابتدائي / متوسط / ثانوي / جامعي / برنامج تربية خاصة)',
            'اسم المدرسة',
            'الصف / المرحلة',
            'جهة الإحالة (مستشفى / عيادة / مدرسة / الأسرة مباشرة / جمعية / مؤسسة / وزارة / جهة حكومية / طبيب / معالج / أخرى)',
            'ملاحظات',
        ]

        header_fill = PatternFill(start_color='1E3A5F', end_color='1E3A5F', fill_type='solid')
        header_font = Font(color='FFFFFF', bold=True, size=11)
        ws.row_dimensions[1].height = 30

        for col, header in enumerate(headers, 1):
            cell = ws.cell(row=1, column=col, value=header)
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
            ws.column_dimensions[cell.column_letter].width = 22

        # صف مثال
        example = [
            'محمد', 'أحمد', 'سعد', 'العتيبي', '1234567890', '2010-05-15', 'ذكر', 'سعودي',
            'نشط', '2024-01-10', 'طيف التوحد (متوسطة)، إعاقة حركية (شديدة)', 'تشخيص طيف التوحد درجة 2', '85',
            'برنامج تربية خاصة', 'مدرسة الأمل', 'الثالث الابتدائي', 'مستشفى / عيادة', '',
        ]
        ex_fill = PatternFill(start_color='EEF2F8', end_color='EEF2F8', fill_type='solid')
        for col, val in enumerate(example, 1):
            cell = ws.cell(row=2, column=col, value=val)
            cell.fill = ex_fill
            cell.alignment = Alignment(horizontal='right', vertical='center')

        response = HttpResponse(
            content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )
        response['Content-Disposition'] = 'attachment; filename="import_template_roya.xlsx"'
        wb.save(response)
        return response


# ──────────────────────────────────────────────────────────────────────────────
# CSV Export / Import
# ──────────────────────────────────────────────────────────────────────────────

class StudentExportCsvView(APIView):
    permission_classes = [CanExport, CanViewConfidential]

    def get(self, request):
        students = _apply_scope(
            request.user,
            Student.objects.all()
            .prefetch_related('guardians')
            .select_related('family_info')
            .order_by('file_number'),
        )

        response = HttpResponse(content_type='text/csv; charset=utf-8-sig')
        response['Content-Disposition'] = 'attachment; filename="students_roya.csv"'

        writer = csv.writer(response)
        writer.writerow([
            'رقم الملف', 'تاريخ التسجيل', 'الاسم الأول', 'اسم الأب', 'اسم الجد', 'اسم العائلة',
            'رقم الهوية', 'تاريخ الميلاد', 'الجنس', 'الجنسية', 'الحالة',
            'نوع الإعاقة ودرجتها', 'التشخيص', 'درجة الذكاء', 'جهة الإحالة',
            'اسم ولي الأمر', 'صلة القرابة', 'رقم هوية ولي الأمر',
            'رقم الجوال', 'جوال إضافي', 'البريد الإلكتروني',
            'العنوان', 'جهة التواصل الرئيسية', 'ملاحظات ولي الأمر',
            'عدد أفراد الأسرة', 'ترتيب المستفيد', 'حالة الوالدين',
            'الدخل الشهري (ريال)', 'الدخل التقريبي', 'نوع السكن',
            'ملاحظات اجتماعية',
        ])

        for student in students:
            guardian = (
                student.guardians.filter(is_primary_contact=True).first()
                or student.guardians.first()
            )
            fam = getattr(student, 'family_info', None)
            writer.writerow([
                student.file_number,
                str(student.registration_date),
                student.first_name,
                student.middle_name,
                student.grandfather_name,
                student.family_name,
                student.national_id,
                str(student.date_of_birth),
                student.get_gender_display(),
                student.nationality,
                student.get_status_display(),
                student.disability_display,
                student.diagnosis or '',
                student.iq_score if student.iq_score is not None else '',
                student.get_referral_source_display() if student.referral_source else '',
                guardian.full_name if guardian else '',
                guardian.get_relationship_display() if guardian else '',
                guardian.national_id if guardian else '',
                guardian.phone if guardian else '',
                guardian.phone_alt if guardian else '',
                guardian.email if guardian else '',
                guardian.address if guardian else '',
                'نعم' if (guardian and guardian.is_primary_contact) else 'لا',
                guardian.notes if guardian else '',
                fam.family_size if fam else '',
                fam.sibling_order if fam else '',
                fam.get_parents_status_display() if fam else '',
                fam.monthly_income if fam else '',
                fam.get_income_range_display() if fam else '',
                fam.get_housing_type_display() if fam else '',
                fam.social_notes if fam else '',
            ])

        log_action(request, 'export', None, 'تصدير قائمة الطلاب إلى CSV')
        return response


class StudentImportCsvView(APIView):
    parser_classes = [MultiPartParser, FormParser]
    permission_classes = [CanImport]

    def post(self, request):
        from datetime import date as date_type, datetime

        file = request.FILES.get('file')
        if not file:
            return Response({'detail': 'لم يتم إرفاق ملف.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            content = file.read().decode('utf-8-sig')
            rows = list(csv.reader(io.StringIO(content)))
        except Exception:
            return Response(
                {'detail': 'تعذّر قراءة الملف. تأكد أنه ملف CSV بترميز UTF-8.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if len(rows) < 2:
            return Response({'detail': 'الملف فارغ.'}, status=status.HTTP_400_BAD_REQUEST)

        data_rows = rows[1:]
        created, skipped, errors = 0, 0, []

        for i, row in enumerate(data_rows, start=2):
            def _c(idx, r=row):
                return r[idx].strip() if idx < len(r) else ''

            first_name       = _c(0)
            middle_name      = _c(1)
            grandfather_name = _c(2)
            family_name      = _c(3)
            national_id      = _c(4)
            dob_raw          = _c(5)
            gender_raw       = _c(6)
            nationality      = _c(7)

            if not any([first_name, family_name, national_id, dob_raw]):
                continue

            row_errors = []

            if not first_name:
                row_errors.append('الاسم الأول مطلوب')
            if not family_name:
                row_errors.append('اسم العائلة مطلوب')
            if not national_id:
                row_errors.append('رقم الهوية مطلوب')
            elif not national_id.isdigit() or len(national_id) != 10:
                row_errors.append('رقم الهوية يجب أن يكون 10 أرقام')
            if not nationality:
                row_errors.append('الجنسية مطلوبة')

            gender = GENDER_MAP.get(gender_raw)
            if not gender:
                row_errors.append(f'الجنس غير صحيح: "{gender_raw}" — استخدم: ذكر أو أنثى')

            dob = None
            try:
                dob = datetime.strptime(dob_raw, '%Y-%m-%d').date()
                today = date_type.today()
                if dob > today:
                    row_errors.append('تاريخ الميلاد في المستقبل')
                elif dob < today.replace(year=today.year - 100):
                    row_errors.append('تاريخ الميلاد أكبر من 100 سنة')
            except (ValueError, TypeError):
                row_errors.append(f'تاريخ الميلاد غير صحيح: "{dob_raw}" — الصيغة: YYYY-MM-DD')

            full_name_display = f"{first_name} {family_name}".strip()

            if row_errors:
                errors.append({'row': i, 'name': full_name_display or '—', 'errors': row_errors})
                skipped += 1
                continue

            if Student.objects.filter(national_id=national_id).exists():
                errors.append({
                    'row': i,
                    'name': full_name_display,
                    'errors': [f'رقم الهوية {national_id} مسجّل مسبقاً'],
                })
                skipped += 1
                continue

            status_val     = STATUS_MAP.get(_c(8), 'pending') or 'pending'
            reg_date_raw   = _c(9)
            disability_raw = _c(10)
            diagnosis      = _c(11)
            iq_score_raw   = _c(12)
            edu_raw        = _c(13)
            school_name    = _c(14)
            grade          = _c(15)
            referral_raw   = _c(16)
            notes          = _c(17)

            iq_score = None
            if iq_score_raw:
                try:
                    parsed_iq = int(float(iq_score_raw))
                    if 1 <= parsed_iq <= 200:
                        iq_score = parsed_iq
                except (ValueError, TypeError):
                    pass  # قيمة غير رقمية — تُترك فارغة بدل رفض الصف بالكامل

            try:
                reg_date = (
                    datetime.strptime(reg_date_raw, '%Y-%m-%d').date()
                    if reg_date_raw else date_type.today()
                )
            except (ValueError, TypeError):
                reg_date = date_type.today()

            Student.objects.create(
                first_name        = first_name,
                middle_name       = middle_name,
                grandfather_name  = grandfather_name,
                family_name       = family_name,
                national_id       = national_id,
                date_of_birth     = dob,
                gender            = gender,
                nationality       = nationality,
                status            = status_val,
                registration_date = reg_date,
                disability_type   = _parse_disability_cell(disability_raw),
                diagnosis         = diagnosis,
                iq_score          = iq_score,
                educational_level = EDU_MAP.get(edu_raw, ''),
                school_name       = school_name,
                grade             = grade,
                referral_source   = REFERRAL_MAP.get(referral_raw, ''),
                notes             = notes,
                created_by        = request.user,
            )
            created += 1

        log_action(request, 'create', None, f'استيراد {created} طالب من CSV')
        return Response({'created': created, 'skipped': skipped, 'errors': errors}, status=status.HTTP_200_OK)


class StudentImportCsvTemplateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        response = HttpResponse(content_type='text/csv; charset=utf-8-sig')
        response['Content-Disposition'] = 'attachment; filename="import_template_roya.csv"'

        writer = csv.writer(response)
        writer.writerow([
            'الاسم الأول',
            'اسم الأب',
            'اسم الجد',
            'اسم العائلة',
            'رقم الهوية',
            'تاريخ الميلاد (YYYY-MM-DD)',
            'الجنس (ذكر/أنثى)',
            'الجنسية',
            'الحالة (نشط / في انتظار القبول / غير نشط / خرّيج / موقوف / محوّل)',
            'تاريخ التسجيل (YYYY-MM-DD)',
            'نوع الإعاقة ودرجتها (نوع (درجة)، نوع (درجة)... — الدرجة اختيارية)',
            'التشخيص التفصيلي',
            'درجة الذكاء (رقم، اختياري)',
            'المستوى التعليمي',
            'اسم المدرسة',
            'الصف / المرحلة',
            'جهة الإحالة',
            'ملاحظات',
        ])
        writer.writerow([
            'محمد', 'أحمد', 'سعد', 'العتيبي', '1234567890', '2010-05-15', 'ذكر', 'سعودي',
            'نشط', '2024-01-10', 'طيف التوحد (متوسطة)، إعاقة حركية (شديدة)', 'تشخيص طيف التوحد درجة 2', '85',
            'برنامج تربية خاصة', 'مدرسة الأمل', 'الثالث الابتدائي', 'مستشفى / عيادة', '',
        ])
        return response


# ── Attendance ─────────────────────────────────────────────────────────────────
from .models import StudentAttendance
from .serializers import StudentAttendanceSerializer
from django.db.models import Q, Count


class AttendanceListCreateView(generics.ListCreateAPIView):
    serializer_class   = StudentAttendanceSerializer
    pagination_class   = None          # always return full list (no pagination)
    filter_backends    = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_fields   = ['status', 'attendance_date', 'branch', 'guardian_notified']
    ordering_fields    = ['attendance_date', 'created_at']
    ordering           = ['-attendance_date']
    module_permission_key = 'attendance'

    def get_permissions(self):
        if self.request.method == 'POST':
            return [CanWrite()]
        return [IsAuthenticated()]

    def get_queryset(self):
        student_pk = self.kwargs.get('student_pk')
        qs = StudentAttendance.objects.select_related(
            'student', 'branch', 'recorded_by', 'updated_by'
        )
        if student_pk:
            qs = qs.filter(student_id=student_pk)
        return _scope_by_student(self.request.user, qs)

    def perform_create(self, serializer):
        from django.db import IntegrityError
        student_pk = self.kwargs.get('student_pk')
        try:
            if student_pk:
                student = get_object_or_404(Student, pk=student_pk)
                _assert_student_in_scope(self.request.user, student)
                # Manual duplicate-date check (UniqueTogetherValidator removed from serializer)
                date = serializer.validated_data.get('attendance_date')
                if StudentAttendance.objects.filter(student=student, attendance_date=date).exists():
                    raise drf_serializers.ValidationError(
                        {'non_field_errors': ['تم تسجيل حضور هذا الطالب مسبقاً في هذا اليوم']}
                    )
                serializer.save(student=student)
            else:
                student = serializer.validated_data.get('student')
                if student is not None:
                    _assert_student_in_scope(self.request.user, student)
                serializer.save()
        except IntegrityError:
            raise drf_serializers.ValidationError(
                {'non_field_errors': ['تم تسجيل حضور هذا الطالب مسبقاً في هذا اليوم']}
            )


class AttendanceDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class   = StudentAttendanceSerializer
    module_permission_key = 'attendance'

    def get_permissions(self):
        if self.request.method in ['PUT', 'PATCH']:
            return [CanWrite()]
        if self.request.method == 'DELETE':
            return [CanDelete()]
        return [IsAuthenticated()]

    def get_queryset(self):
        student_pk = self.kwargs.get('student_pk')
        qs = StudentAttendance.objects.select_related('student', 'branch', 'recorded_by', 'updated_by')
        if student_pk:
            qs = qs.filter(student_id=student_pk)
        return _scope_by_student(self.request.user, qs)


# ── الجدول الدراسي ─────────────────────────────────────────────────────────────
from .models import StudentSchedule, SCHEDULE_SHIFTS


def _slot_shift_error(student, start_time):
    """رسالة خطأ لو الوقت مو من حصص فترة الطالب الدراسية، وإلا None."""
    if start_time in SCHEDULE_SHIFTS[student.study_shift]['sessions']:
        return None
    return f'هذا الوقت ليس من أوقات حصص الفترة ال{student.get_study_shift_display()}ة للطالب.'
from .serializers import StudentScheduleSerializer


class ScheduleListCreateView(generics.ListCreateAPIView):
    serializer_class   = StudentScheduleSerializer
    pagination_class   = None  # الجدول كامل دائمًا — لا حاجة للترقيم
    module_permission_key = 'schedule'

    def get_permissions(self):
        if self.request.method == 'POST':
            return [CanWrite()]
        return [IsAuthenticated()]

    def get_queryset(self):
        student_pk = self.kwargs.get('student_pk')
        qs = StudentSchedule.objects.select_related('student', 'specialist')
        if student_pk:
            qs = qs.filter(student_id=student_pk)
        return _scope_by_student(self.request.user, qs)

    def perform_create(self, serializer):
        from django.db import IntegrityError
        student_pk = self.kwargs.get('student_pk')
        try:
            if student_pk:
                student = get_object_or_404(Student, pk=student_pk)
                _assert_student_in_scope(self.request.user, student)
                day = serializer.validated_data.get('day')
                start_time = serializer.validated_data.get('start_time')
                shift_error = _slot_shift_error(student, start_time)
                if shift_error:
                    raise drf_serializers.ValidationError({'start_time': [shift_error]})
                if StudentSchedule.objects.filter(student=student, day=day, start_time=start_time).exists():
                    raise drf_serializers.ValidationError(
                        {'non_field_errors': ['هذه الحصة محجوزة مسبقاً لهذا الطالب']}
                    )
                serializer.save(student=student)
            else:
                student = serializer.validated_data.get('student')
                if student is not None:
                    _assert_student_in_scope(self.request.user, student)
                    shift_error = _slot_shift_error(student, serializer.validated_data.get('start_time'))
                    if shift_error:
                        raise drf_serializers.ValidationError({'start_time': [shift_error]})
                serializer.save()
        except IntegrityError:
            raise drf_serializers.ValidationError(
                {'non_field_errors': ['هذه الحصة محجوزة مسبقاً لهذا الطالب']}
            )


class ScheduleDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class   = StudentScheduleSerializer
    module_permission_key = 'schedule'

    def get_permissions(self):
        if self.request.method in ['PUT', 'PATCH']:
            return [CanWrite()]
        if self.request.method == 'DELETE':
            return [CanDelete()]
        return [IsAuthenticated()]

    def get_queryset(self):
        student_pk = self.kwargs.get('student_pk')
        qs = StudentSchedule.objects.select_related('student', 'specialist')
        if student_pk:
            qs = qs.filter(student_id=student_pk)
        return _scope_by_student(self.request.user, qs)

    def perform_update(self, serializer):
        # الحصص القديمة خارج أوقات الفترة تبقى قابلة للتعديل (المادة/الأخصائي)، لكن
        # تغيير الوقت لازم يكون لوقت من فترة الطالب.
        start_time = serializer.validated_data.get('start_time')
        if start_time is not None and start_time != serializer.instance.start_time:
            shift_error = _slot_shift_error(serializer.instance.student, start_time)
            if shift_error:
                raise drf_serializers.ValidationError({'start_time': [shift_error]})
        serializer.save()


class ScheduleBulkCreateView(APIView):
    """POST /api/schedule/bulk/ — ينشئ نفس الحصة (يوم/وقت/مادة/أخصائي) لعدة طلاب دفعة واحدة."""
    permission_classes = [CanWrite]
    module_permission_key = 'schedule'

    def post(self, request):
        student_ids = request.data.get('student_ids') or []
        day         = request.data.get('day')
        start_time  = request.data.get('start_time')
        subject     = (request.data.get('subject') or '').strip()
        specialist_id = request.data.get('specialist') or None
        notes       = request.data.get('notes') or ''

        if not student_ids:
            return Response({'detail': 'يرجى اختيار طالب واحد على الأقل.'}, status=status.HTTP_400_BAD_REQUEST)
        if day not in StudentSchedule.Day.values:
            return Response({'detail': 'اليوم غير صحيح.'}, status=status.HTTP_400_BAD_REQUEST)
        if not subject:
            return Response({'detail': 'اسم المادة / الحصة مطلوب.'}, status=status.HTTP_400_BAD_REQUEST)

        # يتحقق من صحة الوقت عبر نفس الـ serializer المستخدم للإنشاء الفردي
        time_check = StudentScheduleSerializer(data={'day': day, 'start_time': start_time, 'subject': subject})
        if not time_check.is_valid():
            return Response(time_check.errors, status=status.HTTP_400_BAD_REQUEST)
        start_time = time_check.validated_data['start_time']

        created, skipped, errors = 0, 0, []
        for sid in student_ids:
            student = Student.objects.filter(pk=sid).first()
            if not student:
                continue
            if not _student_in_scope(request.user, student):
                skipped += 1
                errors.append({'student_id': sid, 'student_name': student.full_name, 'reason': 'خارج نطاقك'})
                continue
            shift_error = _slot_shift_error(student, start_time)
            if shift_error:
                skipped += 1
                errors.append({'student_id': sid, 'student_name': student.full_name, 'reason': shift_error})
                continue
            if StudentSchedule.objects.filter(student=student, day=day, start_time=start_time).exists():
                skipped += 1
                errors.append({'student_id': sid, 'student_name': student.full_name, 'reason': 'لديه حصة أخرى في هذا الوقت'})
                continue
            StudentSchedule.objects.create(
                student=student, day=day, start_time=start_time,
                subject=subject, specialist_id=specialist_id, notes=notes,
            )
            created += 1

        log_action(request, 'create', None, f'إنشاء حصة جماعية "{subject}" لـ {created} طالب')
        return Response({'created': created, 'skipped': skipped, 'errors': errors})


class ScheduleClassesView(APIView):
    """
    GET /api/schedule/classes/?branch=ID
    يجمع سجلات الجدول الفردية حسب (اليوم، الوقت، المادة، الأخصائي) لطلاب فرع معيّن،
    فيعرض كل "حصة جماعية" مع قائمة الطلاب المسجّلين فيها.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        branch_id = request.query_params.get('branch')
        if not branch_id:
            return Response({'detail': 'معامل branch مطلوب.'}, status=status.HTTP_400_BAD_REQUEST)
        _assert_branch_in_scope(request.user, branch_id)

        slots = (
            StudentSchedule.objects
            .filter(student__branch_id=branch_id)
            .select_related('student', 'specialist')
            .order_by('day', 'start_time', 'student__first_name')
        )
        slots = _scope_by_student(request.user, slots)

        day_order = {d: i for i, d in enumerate(StudentSchedule.Day.values)}
        day_labels = dict(StudentSchedule.Day.choices)

        groups = {}
        for slot in slots:
            key = (slot.day, slot.start_time, slot.subject, slot.specialist_id)
            if key not in groups:
                groups[key] = {
                    'day': slot.day,
                    'day_display': day_labels.get(slot.day, slot.day),
                    'start_time': slot.start_time,
                    'subject': slot.subject,
                    'specialist': slot.specialist_id,
                    'specialist_name': (slot.specialist.get_full_name() or slot.specialist.username) if slot.specialist else None,
                    'students': [],
                }
            groups[key]['students'].append({
                'slot_id': slot.id,
                'student_id': slot.student_id,
                'student_name': slot.student.full_name,
            })

        result = list(groups.values())
        for g in result:
            g['student_count'] = len(g['students'])
        result.sort(key=lambda g: (day_order.get(g['day'], 99), g['start_time']))

        return Response(result)


class SpecialistScheduleView(APIView):
    """GET /api/schedule/specialist/<id>/ — «جدولي»: كل حصص الطلاب المسندة لهذا المختص.
    يُبنى من خانة «الأخصائي المسؤول» بجداول الطلاب — لا إدخال منفصل.
    للمختص نفسه وللمدير فقط."""
    permission_classes = [IsAuthenticated]

    def get(self, request, specialist_pk):
        if not (request.user.is_admin or request.user.id == specialist_pk):
            raise PermissionDenied('لا تملك صلاحية عرض جدول مختص آخر')
        slots = (
            StudentSchedule.objects
            .filter(specialist_id=specialist_pk)
            .select_related('student', 'specialist')
            .order_by('day', 'start_time', 'student__first_name')
        )
        return Response(StudentScheduleSerializer(slots, many=True).data)


SHEET_CELL_MAX = 100


def _sheet_cell_keys():
    """المفاتيح المسموحة: يوم|وقت جلسة — البريك والأعمال المكتبية ثابتة فلا تُخزّن."""
    days = [d for d, _ in StudentSchedule.Day.choices]
    times = [t.strftime('%H:%M') for s in SCHEDULE_SHIFTS.values() for t in s['sessions']]
    return {f'{d}|{t}' for d in days for t in times}


class SpecialistScheduleSheetView(APIView):
    """GET/PUT /api/schedule/specialist/<id>/sheet/ — «جدولي» بشكل النموذج الورقي.
    الأخصائي يعبّئ خاناته بنفسه (نص حر). للمختص نفسه وللمدير فقط."""
    permission_classes = [IsAuthenticated]

    def _check(self, request, specialist_pk):
        if not (request.user.is_admin or request.user.id == specialist_pk):
            raise PermissionDenied('لا تملك صلاحية جدول مختص آخر')

    @staticmethod
    def _payload(sheet):
        from apps.core.models import AcademicTerm
        from datetime import date
        today = date.today()
        term = (AcademicTerm.objects.filter(start_date__lte=today, end_date__gte=today).first()
                or AcademicTerm.objects.first())
        return {
            'shifts':          sheet.shifts if sheet else 'morning',
            'cells':           sheet.cells if sheet else {},
            'updated_at':      sheet.updated_at if sheet else None,
            'updated_by_name': (sheet.updated_by.get_full_name() or sheet.updated_by.username)
                               if sheet and sheet.updated_by else '',
            'term_name':       term.name if term else '',
        }

    def get(self, request, specialist_pk):
        self._check(request, specialist_pk)
        from .models import SpecialistWeeklySchedule
        sheet = SpecialistWeeklySchedule.objects.filter(specialist_id=specialist_pk).select_related('updated_by').first()
        return Response(self._payload(sheet))

    def put(self, request, specialist_pk):
        self._check(request, specialist_pk)
        from .models import SpecialistWeeklySchedule
        from apps.accounts.models import User
        specialist = get_object_or_404(User, pk=specialist_pk)

        shifts = request.data.get('shifts', 'morning')
        if shifts not in SpecialistWeeklySchedule.Shifts.values:
            return Response({'error': 'فترة غير معروفة'}, status=status.HTTP_400_BAD_REQUEST)
        raw = request.data.get('cells') or {}
        if not isinstance(raw, dict):
            return Response({'error': 'صيغة الخانات غير صحيحة'}, status=status.HTTP_400_BAD_REQUEST)
        allowed = _sheet_cell_keys()
        cells = {}
        for key, value in raw.items():
            text = str(value or '').strip()[:SHEET_CELL_MAX]
            if key in allowed and text:
                cells[key] = text

        sheet, _ = SpecialistWeeklySchedule.objects.update_or_create(
            specialist=specialist,
            defaults={'shifts': shifts, 'cells': cells, 'updated_by': request.user},
        )
        log_action(request, 'update', sheet, f'تعديل جدول الأخصائي: {specialist}')
        return Response(self._payload(sheet))

# ── الخطة الشهرية ─────────────────────────────────────────────────────────────
from .models import Plan, PlanAttachment
from .serializers import PlanSerializer, PlanAttachmentSerializer
from apps.assessments.permissions import CanViewAssessments, CanEditAssessments


class PlanListCreateView(generics.ListCreateAPIView):
    serializer_class = PlanSerializer
    pagination_class = None

    def get_permissions(self):
        if self.request.method == 'POST':
            return [CanEditAssessments()]
        return [CanViewAssessments()]

    def get_queryset(self):
        student_pk = self.kwargs.get('student_pk')
        qs = Plan.objects.select_related('student', 'teacher', 'created_by').prefetch_related('goals', 'attachments')
        if student_pk:
            qs = qs.filter(student_id=student_pk)
        return _scope_by_student(self.request.user, qs)

    def perform_create(self, serializer):
        student_pk = self.kwargs.get('student_pk')
        if student_pk:
            student = get_object_or_404(Student, pk=student_pk)
            _assert_student_in_scope(self.request.user, student)
            serializer.save(student=student)
        else:
            student = serializer.validated_data.get('student')
            if student is not None:
                _assert_student_in_scope(self.request.user, student)
            serializer.save()


class PlanDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = PlanSerializer

    def get_permissions(self):
        if self.request.method == 'GET':
            return [CanViewAssessments()]
        return [CanEditAssessments()]

    def get_queryset(self):
        student_pk = self.kwargs.get('student_pk')
        qs = Plan.objects.select_related('student', 'teacher', 'created_by').prefetch_related('goals', 'attachments')
        if student_pk:
            qs = qs.filter(student_id=student_pk)
        return _scope_by_student(self.request.user, qs)


class PlanAttachmentListView(generics.ListCreateAPIView):
    serializer_class = PlanAttachmentSerializer
    parser_classes = [MultiPartParser, FormParser]
    pagination_class = None

    def get_permissions(self):
        if self.request.method == 'POST':
            return [CanEditAssessments()]
        return [CanViewAssessments()]

    def get_queryset(self):
        return _scope_by_student(
            self.request.user,
            PlanAttachment.objects.filter(
                plan_id=self.kwargs['plan_pk'], plan__student_id=self.kwargs['student_pk'],
            ),
            path='plan__student',
        )

    def perform_create(self, serializer):
        plan = get_object_or_404(Plan, pk=self.kwargs['plan_pk'], student_id=self.kwargs['student_pk'])
        _assert_student_in_scope(self.request.user, plan.student)
        serializer.save(plan=plan, uploaded_by=self.request.user)


class PlanAttachmentDeleteView(generics.DestroyAPIView):
    serializer_class = PlanAttachmentSerializer
    permission_classes = [CanEditAssessments]

    def get_queryset(self):
        return _scope_by_student(
            self.request.user,
            PlanAttachment.objects.filter(
                plan_id=self.kwargs['plan_pk'], plan__student_id=self.kwargs['student_pk'],
            ),
            path='plan__student',
        )


# ── الخطة الفردية ─────────────────────────────────────────────────────────────
from .models import IndividualPlan
from .serializers import IndividualPlanSerializer
from .permissions import CanViewIndividualPlans, CanEditIndividualPlans


class IndividualPlanListCreateView(generics.ListCreateAPIView):
    serializer_class = IndividualPlanSerializer
    pagination_class = None

    def get_permissions(self):
        if self.request.method == 'POST':
            return [CanEditIndividualPlans()]
        return [CanViewIndividualPlans()]

    def get_queryset(self):
        student_pk = self.kwargs.get('student_pk')
        qs = IndividualPlan.objects.select_related('student__classroom__teacher', 'created_by').prefetch_related('goals__sub_goals')
        if student_pk:
            qs = qs.filter(student_id=student_pk)
        return _scope_by_student(self.request.user, qs)

    def perform_create(self, serializer):
        student_pk = self.kwargs.get('student_pk')
        if student_pk:
            student = get_object_or_404(Student, pk=student_pk)
            _assert_student_in_scope(self.request.user, student)
            serializer.save(student=student)
        else:
            student = serializer.validated_data.get('student')
            if student is not None:
                _assert_student_in_scope(self.request.user, student)
            serializer.save()


class IndividualPlanDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = IndividualPlanSerializer

    def get_permissions(self):
        if self.request.method == 'GET':
            return [CanViewIndividualPlans()]
        return [CanEditIndividualPlans()]

    def get_queryset(self):
        student_pk = self.kwargs.get('student_pk')
        qs = IndividualPlan.objects.select_related('student__classroom__teacher', 'created_by').prefetch_related('goals__sub_goals')
        if student_pk:
            qs = qs.filter(student_id=student_pk)
        return _scope_by_student(self.request.user, qs)



# ── نموذج تحليل الأهداف (متابعة يومية لأهداف الخطة الفردية) ─────────────────
from .models import GoalAnalysisSheet
from .serializers import GoalAnalysisSheetSerializer


def _get_scoped_plan(request, student_pk, plan_pk):
    plan = get_object_or_404(
        IndividualPlan.objects.select_related('student'), pk=plan_pk, student_id=student_pk,
    )
    _assert_student_in_scope(request.user, plan.student)
    return plan


class GoalAnalysisSheetListCreateView(generics.ListCreateAPIView):
    serializer_class = GoalAnalysisSheetSerializer
    pagination_class = None

    def get_permissions(self):
        if self.request.method == 'POST':
            return [CanEditIndividualPlans()]
        return [CanViewIndividualPlans()]

    def get_queryset(self):
        plan = _get_scoped_plan(self.request, self.kwargs['student_pk'], self.kwargs['plan_pk'])
        return GoalAnalysisSheet.objects.filter(plan=plan).select_related('goal')

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        if self.request.method == 'POST':
            ctx['plan'] = _get_scoped_plan(self.request, self.kwargs['student_pk'], self.kwargs['plan_pk'])
        return ctx

    def perform_create(self, serializer):
        plan = serializer.context['plan']
        goal = serializer.validated_data['goal']
        start = serializer.validated_data['start_date']
        if GoalAnalysisSheet.objects.filter(goal=goal, start_date=start).exists():
            raise drf_serializers.ValidationError({'start_date': 'يوجد نموذج لهذا الهدف يبدأ بنفس التاريخ.'})
        sheet = serializer.save()
        log_action(self.request, 'create', sheet, f'تحليل الأهداف — {plan.student} — {goal.domain}')


class GoalAnalysisSheetDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = GoalAnalysisSheetSerializer

    def get_permissions(self):
        if self.request.method == 'GET':
            return [CanViewIndividualPlans()]
        return [CanEditIndividualPlans()]

    def get_queryset(self):
        plan = _get_scoped_plan(self.request, self.kwargs['student_pk'], self.kwargs['plan_pk'])
        return GoalAnalysisSheet.objects.filter(plan=plan)

    def perform_update(self, serializer):
        sheet = serializer.save()
        log_action(self.request, 'update', sheet, f'تحليل الأهداف — {sheet.plan.student} — {sheet.goal.domain}')

    def perform_destroy(self, instance):
        log_action(self.request, 'delete', instance, f'تحليل الأهداف — {instance.plan.student} — {instance.goal.domain} — {instance.start_date}')
        instance.delete()


from .models import QuarterlyPlan, StudentSpecialistAssignment
from .serializers import QuarterlyPlanSerializer, StudentSpecialistAssignmentSerializer
from .permissions import CanViewQuarterlyPlans, CanEditQuarterlyPlans
from apps.accounts.permissions import IsAdmin
from apps.core.models import Department


class QuarterlyPlanListCreateView(generics.ListCreateAPIView):
    serializer_class = QuarterlyPlanSerializer
    pagination_class = None

    def get_permissions(self):
        if self.request.method == 'POST':
            return [CanEditQuarterlyPlans()]
        return [CanViewQuarterlyPlans()]

    def get_queryset(self):
        student_pk = self.kwargs.get('student_pk')
        qs = QuarterlyPlan.objects.select_related('student', 'specialist', 'created_by').prefetch_related('goals__sub_goals')
        if student_pk:
            qs = qs.filter(student_id=student_pk)
        return _scope_by_student(self.request.user, qs)

    def perform_create(self, serializer):
        student_pk = self.kwargs.get('student_pk')
        if student_pk:
            student = get_object_or_404(Student, pk=student_pk)
            _assert_student_in_scope(self.request.user, student)
            serializer.save(student=student)
        else:
            student = serializer.validated_data.get('student')
            if student is not None:
                _assert_student_in_scope(self.request.user, student)
            serializer.save()


class QuarterlyPlanDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = QuarterlyPlanSerializer

    def get_permissions(self):
        if self.request.method == 'GET':
            return [CanViewQuarterlyPlans()]
        return [CanEditQuarterlyPlans()]

    def get_queryset(self):
        student_pk = self.kwargs.get('student_pk')
        qs = QuarterlyPlan.objects.select_related('student', 'specialist', 'created_by').prefetch_related('goals__sub_goals')
        if student_pk:
            qs = qs.filter(student_id=student_pk)
        return _scope_by_student(self.request.user, qs)


# المستفيدون اللي يشغلون مقعدًا عند الأخصائي (المقبول وفي انتظار القبول)
CASELOAD_STATUSES = ('active', 'pending')


def _caseload_limit_error(specialist_id, student):
    """رسالة خطأ لو الأخصائي وصل الحد الأقصى في فترة الطالب (الحد من إعدادات المركز، 0 = بلا حد)."""
    from apps.core.models import SiteSettings
    limit = SiteSettings.get_solo().caseload_limit_per_shift
    if not limit:
        return None
    taken = (
        Student.objects
        .filter(specialist_assignments__specialist_id=specialist_id,
                study_shift=student.study_shift, status__in=CASELOAD_STATUSES)
        .exclude(pk=student.pk).distinct().count()
    )
    if taken < limit:
        return None
    from apps.accounts.models import User
    specialist = User.objects.filter(pk=specialist_id).first()
    name = (specialist.get_full_name() or specialist.username) if specialist else 'الأخصائي'
    return f'اكتمل عدد مستفيدي {name} في الفترة {student.get_study_shift_display()} ({limit} مستفيدًا)'


class StudentSpecialistAssignmentsView(APIView):
    """GET: تكليفات الأخصائيين الحالية لطالب (0-5 صفوف).
    PUT: body {"assignments": {"speech": user_id|null, "ot": ..., "pt": ..., "psych": ..., "social": ...}}
    — كتابة للمدير فقط؛ تُحدِّث/تُنشئ الصفوف غير الفارغة وتحذف صفوف الأقسام المُصفَّرة."""

    def get_permissions(self):
        if self.request.method == 'GET':
            return [IsAuthenticated()]
        return [IsAdmin()]

    def get(self, request, student_pk):
        student = get_object_or_404(Student, pk=student_pk)
        _assert_student_in_scope(request.user, student)
        qs = StudentSpecialistAssignment.objects.filter(student=student).select_related('specialist')
        return Response(StudentSpecialistAssignmentSerializer(qs, many=True).data)

    def put(self, request, student_pk):
        student = get_object_or_404(Student, pk=student_pk)
        assignments = request.data.get('assignments') or {}
        valid_depts = {c[0] for c in Department.choices}
        # الحد الأقصى لمستفيدي الأخصائي في فترة الطالب — يُفحص الكل قبل حفظ أي شيء
        current = dict(
            StudentSpecialistAssignment.objects.filter(student=student).values_list('department', 'specialist_id')
        )
        for dept, specialist_id in assignments.items():
            if dept in valid_depts and specialist_id and int(specialist_id) != current.get(dept):
                error = _caseload_limit_error(int(specialist_id), student)
                if error:
                    return Response({'error': error}, status=status.HTTP_400_BAD_REQUEST)
        for dept, specialist_id in assignments.items():
            if dept not in valid_depts:
                continue
            if specialist_id:
                StudentSpecialistAssignment.objects.update_or_create(
                    student=student, department=dept,
                    defaults={'specialist_id': specialist_id, 'assigned_by': request.user},
                )
            else:
                StudentSpecialistAssignment.objects.filter(student=student, department=dept).delete()
        log_action(request, 'update', student, f'تحديث تكليفات الأخصائيين — {student}')
        qs = StudentSpecialistAssignment.objects.filter(student=student).select_related('specialist')
        return Response(StudentSpecialistAssignmentSerializer(qs, many=True).data)


class AttendanceSheetView(APIView):
    """
    GET /api/attendance/sheet/?date=YYYY-MM-DD[&branch=ID][&search=text]
    Returns all active students merged with their attendance record for the given date.
    No pagination — designed for the daily attendance register.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        date   = request.query_params.get('date')
        branch = request.query_params.get('branch')
        search = request.query_params.get('search', '').strip()

        if not date:
            return Response({'error': 'date parameter is required'}, status=400)
        if branch:
            _assert_branch_in_scope(request.user, branch)

        students_qs = Student.objects.filter(status='active').select_related('branch')
        students_qs = _apply_scope(request.user, students_qs)
        if branch:
            students_qs = students_qs.filter(branch_id=branch)
        if search:
            students_qs = students_qs.filter(
                Q(first_name__icontains=search)  |
                Q(family_name__icontains=search) |
                Q(file_number__icontains=search)
            )
        students_qs = students_qs.order_by('first_name', 'family_name')

        # Build attendance map for the date in a single query
        attendance_map = {
            a.student_id: a
            for a in StudentAttendance.objects.filter(
                attendance_date=date,
                student__in=students_qs,
            ).select_related('branch', 'recorded_by')
        }

        result = []
        for s in students_qs:
            att = attendance_map.get(s.id)
            result.append({
                'student_id':   s.id,
                'student_name': s.full_name,
                'file_number':  s.file_number,
                'branch_id':    s.branch_id,
                'branch_name':  s.branch.name if s.branch else None,
                'attendance':   StudentAttendanceSerializer(att).data if att else None,
            })

        return Response(result)


# ── الملف الطبي ───────────────────────────────────────────────────────────────
from .models import (
    StudentMedicalProfile, MedicalVisit, Medication,
    DailyMedicalCheckIn,
)
from .serializers import (
    StudentMedicalProfileSerializer, MedicalVisitSerializer, MedicationSerializer,
    DailyMedicalCheckInSerializer,
)


class MedicalProfileView(APIView):
    """GET/POST/PUT — سجل واحد لكل طالب (شبيه بـ FamilyInfoView)."""

    def get_permissions(self):
        if self.request.method in ['POST', 'PUT']:
            return [CanEditMedical()]
        return [CanViewMedical()]

    def get(self, request, student_pk):
        student = get_object_or_404(Student, pk=student_pk)
        _assert_student_in_scope(request.user, student)
        try:
            profile = student.medical_profile
        except StudentMedicalProfile.DoesNotExist:
            return Response({'detail': 'لا يوجد ملف طبي لهذا الطالب بعد'}, status=status.HTTP_404_NOT_FOUND)
        return Response(StudentMedicalProfileSerializer(profile).data)

    def post(self, request, student_pk):
        student = get_object_or_404(Student, pk=student_pk)
        _assert_student_in_scope(request.user, student)
        if hasattr(student, 'medical_profile'):
            return Response(
                {'detail': 'يوجد بالفعل ملف طبي لهذا الطالب. استخدم PUT للتعديل.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        serializer = StudentMedicalProfileSerializer(data=request.data)
        if serializer.is_valid():
            profile = serializer.save(student=student)
            log_action(request, 'create', profile, str(profile))
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def put(self, request, student_pk):
        student = get_object_or_404(Student, pk=student_pk)
        _assert_student_in_scope(request.user, student)
        try:
            profile = student.medical_profile
        except StudentMedicalProfile.DoesNotExist:
            return Response({'detail': 'لا يوجد ملف طبي. استخدم POST لإنشائه أولاً.'}, status=status.HTTP_404_NOT_FOUND)
        serializer = StudentMedicalProfileSerializer(profile, data=request.data, partial=True)
        if serializer.is_valid():
            serializer.save()
            log_action(request, 'update', profile, str(profile))
            return Response(serializer.data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class MedicalVisitListCreateView(generics.ListCreateAPIView):
    serializer_class = MedicalVisitSerializer
    pagination_class = None

    def get_permissions(self):
        if self.request.method == 'POST':
            return [CanEditMedical()]
        return [CanViewMedical()]

    def get_queryset(self):
        return _scope_by_student(
            self.request.user,
            MedicalVisit.objects.filter(student_id=self.kwargs['student_pk']).select_related('evaluated_by'),
        )

    def perform_create(self, serializer):
        student = get_object_or_404(Student, pk=self.kwargs['student_pk'])
        _assert_student_in_scope(self.request.user, student)
        visit = serializer.save(student=student)
        log_action(self.request, 'create', visit, str(visit))


class MedicalVisitDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class   = MedicalVisitSerializer
    permission_classes = [CanEditMedical]

    def get_queryset(self):
        return _scope_by_student(
            self.request.user,
            MedicalVisit.objects.filter(student_id=self.kwargs['student_pk']),
        )


class MedicationListCreateView(generics.ListCreateAPIView):
    serializer_class = MedicationSerializer
    pagination_class = None

    def get_permissions(self):
        if self.request.method == 'POST':
            return [CanEditMedical()]
        return [CanViewMedical()]

    def get_queryset(self):
        return _scope_by_student(
            self.request.user,
            Medication.objects.filter(student_id=self.kwargs['student_pk']),
        )

    def perform_create(self, serializer):
        student = get_object_or_404(Student, pk=self.kwargs['student_pk'])
        _assert_student_in_scope(self.request.user, student)
        med = serializer.save(student=student)
        log_action(self.request, 'create', med, str(med))


class MedicationDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class   = MedicationSerializer
    permission_classes = [CanEditMedical]

    def get_queryset(self):
        return _scope_by_student(
            self.request.user,
            Medication.objects.filter(student_id=self.kwargs['student_pk']),
        )


class DailyCheckInListCreateView(generics.ListCreateAPIView):
    serializer_class = DailyMedicalCheckInSerializer
    pagination_class = None
    filter_backends  = [DjangoFilterBackend]
    filterset_fields  = ['check_date']

    def get_permissions(self):
        if self.request.method == 'POST':
            return [CanEditMedical()]
        return [CanViewMedical()]

    def get_queryset(self):
        return _scope_by_student(
            self.request.user,
            DailyMedicalCheckIn.objects
            .filter(student_id=self.kwargs['student_pk'])
            .select_related('checked_by')
            .prefetch_related('medication_records__medication'),
        )

    def perform_create(self, serializer):
        student = get_object_or_404(Student, pk=self.kwargs['student_pk'])
        _assert_student_in_scope(self.request.user, student)
        check_date = serializer.validated_data.get('check_date')
        if DailyMedicalCheckIn.objects.filter(student=student, check_date=check_date).exists():
            raise drf_serializers.ValidationError(
                {'non_field_errors': ['تم تسجيل تشيك إن طبي لهذا الطالب مسبقاً في هذا اليوم']}
            )
        checkin = serializer.save(student=student)
        log_action(self.request, 'create', checkin, str(checkin))


class DailyCheckInDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class   = DailyMedicalCheckInSerializer
    permission_classes = [CanEditMedical]

    def get_queryset(self):
        return _scope_by_student(
            self.request.user,
            DailyMedicalCheckIn.objects
            .filter(student_id=self.kwargs['student_pk'])
            .prefetch_related('medication_records__medication'),
        )


class MedicalCheckInSheetView(APIView):
    """
    GET /api/medical/sheet/?date=YYYY-MM-DD&branch=ID[&search=text]
    نفس منطق AttendanceSheetView — يدمج طلاب الفرع مع حالة التشيك إن الطبي لليوم المطلوب.
    """
    permission_classes = [CanViewMedical]

    def get(self, request):
        check_date = request.query_params.get('date')
        branch     = request.query_params.get('branch')
        search     = request.query_params.get('search', '').strip()

        if not check_date:
            return Response({'error': 'date parameter is required'}, status=400)
        if not branch:
            return Response({'error': 'branch parameter is required'}, status=400)
        _assert_branch_in_scope(request.user, branch)

        students_qs = Student.objects.filter(status='active', branch_id=branch).select_related('branch')
        students_qs = _apply_scope(request.user, students_qs)
        if search:
            students_qs = students_qs.filter(
                Q(first_name__icontains=search)  |
                Q(family_name__icontains=search) |
                Q(file_number__icontains=search)
            )
        students_qs = students_qs.order_by('first_name', 'family_name')

        checkin_map = {
            c.student_id: c
            for c in DailyMedicalCheckIn.objects.filter(
                check_date=check_date, student__in=students_qs,
            ).select_related('checked_by').prefetch_related('medication_records__medication')
        }
        active_meds_count = {
            m['student_id']: m['n']
            for m in Medication.objects.filter(student__in=students_qs, is_active=True)
                .values('student_id').annotate(n=Count('id'))
        }

        result = []
        for s in students_qs:
            checkin = checkin_map.get(s.id)
            result.append({
                'student_id':          s.id,
                'student_name':        s.full_name,
                'file_number':         s.file_number,
                'active_medications_count': active_meds_count.get(s.id, 0),
                'checkin':             DailyMedicalCheckInSerializer(checkin).data if checkin else None,
            })

        return Response(result)


# ── الخطة الشهرية للأخصائي ────────────────────────────────────────────────────
# نفس صلاحيات الخطط الفصلية (خطط الأخصائي)
from .models import SpecialistMonthlyPlan  # noqa: E402
from .serializers import SpecialistMonthlyPlanSerializer  # noqa: E402
from django.db import transaction  # noqa: E402
from django.db.models import Max  # noqa: E402


class SpecialistMonthlyPlanListCreateView(generics.ListCreateAPIView):
    """GET/POST /api/students/<id>/specialist-monthly-plans/?department=speech
    الرقم (١)(٢)… يُعطى تلقائيًا بالتسلسل لكل طالب + قسم."""
    serializer_class = SpecialistMonthlyPlanSerializer
    pagination_class = None

    def get_permissions(self):
        if self.request.method == 'POST':
            return [CanEditQuarterlyPlans()]
        return [CanViewQuarterlyPlans()]

    def get_queryset(self):
        qs = (SpecialistMonthlyPlan.objects
              .filter(student_id=self.kwargs['student_pk'])
              .select_related('student', 'specialist', 'report'))
        department = self.request.query_params.get('department')
        if department:
            qs = qs.filter(department=department)
        return _scope_by_student(self.request.user, qs)

    def perform_create(self, serializer):
        student = get_object_or_404(Student, pk=self.kwargs['student_pk'])
        _assert_student_in_scope(self.request.user, student)
        department = serializer.validated_data['department']
        user = self.request.user
        specialist = serializer.validated_data.get('specialist')
        if specialist is None and not user.is_admin:
            specialist = user
        with transaction.atomic():
            last = (SpecialistMonthlyPlan.objects.select_for_update()
                    .filter(student=student, department=department)
                    .aggregate(m=Max('number'))['m']) or 0
            plan = serializer.save(student=student, number=last + 1,
                                   specialist=specialist, created_by=user)
        log_action(self.request, 'create', plan, f'خطة شهرية للأخصائي: {plan}')


class SpecialistMonthlyPlanDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = SpecialistMonthlyPlanSerializer

    def get_permissions(self):
        if self.request.method == 'GET':
            return [CanViewQuarterlyPlans()]
        return [CanEditQuarterlyPlans()]

    def get_queryset(self):
        qs = (SpecialistMonthlyPlan.objects
              .filter(student_id=self.kwargs['student_pk'])
              .select_related('student', 'specialist'))
        return _scope_by_student(self.request.user, qs)

    def perform_update(self, serializer):
        # القسم ثابت بعد الإنشاء — تغييره يخرب تسلسل الأرقام
        serializer.validated_data.pop('department', None)
        plan = serializer.save()
        log_action(self.request, 'update', plan, f'تعديل خطة شهرية للأخصائي: {plan}')

    def destroy(self, request, *args, **kwargs):
        plan = self.get_object()
        newer = SpecialistMonthlyPlan.objects.filter(
            student=plan.student, department=plan.department, number__gt=plan.number).exists()
        if newer:
            return Response({'error': 'يمكن حذف آخر خطة فقط حتى يبقى الترقيم متسلسلًا'},
                            status=status.HTTP_400_BAD_REQUEST)
        log_action(request, 'delete', plan, f'حذف خطة شهرية للأخصائي: {plan}')
        plan.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ── التقرير الشهري للأخصائي ────────────────────────────────────────────────────
from .models import SpecialistMonthlyReport  # noqa: E402

REPORT_RATINGS = ('1', '2', '3')


def _report_payload(plan, report):
    by = report.updated_by if report else None
    return {
        'plan':            plan.id,
        'exists':          report is not None,
        'rows':            report.rows if report else [],
        'recommendations': report.recommendations if report else '',
        'updated_at':      report.updated_at if report else None,
        'updated_by_name': (by.get_full_name() or by.username) if by else '',
    }


class SpecialistMonthlyReportView(APIView):
    """GET/PUT /api/students/<id>/specialist-monthly-plans/<plan_pk>/report/
    تقرير واحد لكل خطة — PUT ينشئه أو يحدّثه."""

    def get_permissions(self):
        if self.request.method == 'GET':
            return [CanViewQuarterlyPlans()]
        return [CanEditQuarterlyPlans()]

    def _plan(self, request, student_pk, plan_pk):
        qs = SpecialistMonthlyPlan.objects.filter(student_id=student_pk).select_related('student')
        return get_object_or_404(_scope_by_student(request.user, qs), pk=plan_pk)

    def get(self, request, student_pk, plan_pk):
        plan = self._plan(request, student_pk, plan_pk)
        report = SpecialistMonthlyReport.objects.filter(plan=plan).select_related('updated_by').first()
        return Response(_report_payload(plan, report))

    def put(self, request, student_pk, plan_pk):
        plan = self._plan(request, student_pk, plan_pk)
        raw = request.data.get('rows') or []
        if not isinstance(raw, list):
            return Response({'error': 'صيغة الأهداف غير صحيحة'}, status=status.HTTP_400_BAD_REQUEST)
        rows = []
        for r in raw:
            if not isinstance(r, dict):
                continue
            domain = str(r.get('domain') or '').strip()[:150]
            goal   = str(r.get('goal') or '').strip()[:1000]
            rating = str(r.get('rating') or '')
            if domain or goal:
                rows.append({'domain': domain, 'goal': goal, 'rating': rating if rating in REPORT_RATINGS else ''})
        recommendations = str(request.data.get('recommendations') or '').strip()[:3000]
        report, created = SpecialistMonthlyReport.objects.update_or_create(
            plan=plan,
            defaults={'rows': rows, 'recommendations': recommendations, 'updated_by': request.user},
        )
        log_action(request, 'create' if created else 'update', report, f'التقرير الشهري: {plan}')
        return Response(_report_payload(plan, report))


# ── سجل الجلسات ───────────────────────────────────────────────────────────────
from .models import SessionLog, StudentSpecialistAssignment as _Assignment  # noqa: E402
import datetime as _dt  # noqa: E402


def _clean_session_cells(raw):
    """36 خانة بالضبط — كل خانة null أو {date صالح، type معروف}."""
    cells = []
    for c in (raw if isinstance(raw, list) else [])[:SessionLog.CELLS]:
        if isinstance(c, dict) and c.get('type') in SessionLog.TYPES:
            try:
                d = _dt.date.fromisoformat(str(c.get('date') or '')[:10])
            except ValueError:
                cells.append(None)
                continue
            cells.append({'date': d.isoformat(), 'type': c['type']})
        else:
            cells.append(None)
    return cells + [None] * (SessionLog.CELLS - len(cells))


class SpecialistSessionLogView(APIView):
    """GET/PUT /api/schedule/specialist/<id>/session-log/?department=speech&term=<id|none>
    صفوف مستفيدي الأخصائي بالقسم مع خاناتهم — سجل منفصل لكل فصل دراسي.
    بدون term: الفصل الحالي (حسب تاريخ اليوم)، أو «بدون فصل» إن لم يوجد. للمختص نفسه وللمدير فقط."""
    permission_classes = [IsAuthenticated]

    def _check(self, request, specialist_pk):
        if not (request.user.is_admin or request.user.id == specialist_pk):
            raise PermissionDenied('لا تملك صلاحية سجل جلسات مختص آخر')

    def _param(self, request, key):
        return request.query_params.get(key) if request.method == 'GET' else request.data.get(key)

    def _department(self, request):
        from apps.core.models import Department as _Dept
        department = self._param(request, 'department')
        return department if department in _Dept.values else None

    def _term(self, request):
        """يرجع (term أو None، خطأ أو None)."""
        from apps.core.models import AcademicTerm
        raw = self._param(request, 'term')
        if raw in (None, ''):
            today = _dt.date.today()
            return AcademicTerm.objects.filter(start_date__lte=today, end_date__gte=today).first(), None
        if str(raw) == 'none':
            return None, None
        term = AcademicTerm.objects.filter(pk=raw).first() if str(raw).isdigit() else None
        return (term, None) if term else (None, 'فصل دراسي غير معروف')

    def _caseload(self, specialist_pk, department):
        return (Student.objects
                .filter(specialist_assignments__specialist_id=specialist_pk,
                        specialist_assignments__department=department)
                .distinct().order_by('first_name', 'id'))

    @staticmethod
    def _logs(students, department, term):
        qs = SessionLog.objects.filter(student__in=students, department=department)
        return qs.filter(term=term) if term else qs.filter(term__isnull=True)

    def _payload(self, specialist_pk, department, term):
        from apps.core.models import AcademicTerm
        students = list(self._caseload(specialist_pk, department))
        logs = {}
        for l in self._logs(students, department, term).order_by('-updated_at'):
            logs.setdefault(l.student_id, l)
        rows = []
        for s in students:
            log = logs.get(s.id)
            rows.append({
                'student':      s.id,
                'student_name': s.full_name,
                'file_number':  s.file_number,
                'study_shift':  s.study_shift or 'morning',
                'status':       s.status,
                'cells':        _clean_session_cells(log.cells if log else []),
                'note':         log.note if log else '',
                'updated_at':   log.updated_at if log else None,
            })
        # «بدون فصل» يظهر بالقائمة فقط إن كان فيه سجلات محفوظة بدون فصل
        has_unassigned = SessionLog.objects.filter(
            student__in=students, department=department, term__isnull=True).exists()
        return {
            'term':  term.id if term else None,
            'terms': [{'id': t.id, 'name': t.name, 'start_date': t.start_date, 'end_date': t.end_date}
                      for t in AcademicTerm.objects.order_by('-start_date')],
            'has_unassigned': has_unassigned,
            'rows':  rows,
        }

    def get(self, request, specialist_pk):
        self._check(request, specialist_pk)
        department = self._department(request)
        if not department:
            return Response({'error': 'قسم غير معروف'}, status=status.HTTP_400_BAD_REQUEST)
        term, error = self._term(request)
        if error:
            return Response({'error': error}, status=status.HTTP_400_BAD_REQUEST)
        return Response(self._payload(specialist_pk, department, term))

    def put(self, request, specialist_pk):
        self._check(request, specialist_pk)
        department = self._department(request)
        if not department:
            return Response({'error': 'قسم غير معروف'}, status=status.HTTP_400_BAD_REQUEST)
        term, error = self._term(request)
        if error:
            return Response({'error': error}, status=status.HTTP_400_BAD_REQUEST)
        rows = request.data.get('rows')
        if not isinstance(rows, list):
            return Response({'error': 'صيغة السجل غير صحيحة'}, status=status.HTTP_400_BAD_REQUEST)
        students = list(self._caseload(specialist_pk, department))
        allowed = {s.id for s in students}
        existing = {}
        for l in self._logs(students, department, term).order_by('-updated_at'):
            existing.setdefault(l.student_id, l)
        saved = 0
        for r in rows:
            if not isinstance(r, dict):
                continue
            try:
                student_id = int(r.get('student'))
            except (TypeError, ValueError):
                continue
            if student_id not in allowed:
                continue  # مستفيد مو في عهدة الأخصائي بهذا القسم
            log = existing.get(student_id) or SessionLog(student_id=student_id, department=department, term=term)
            log.cells = _clean_session_cells(r.get('cells'))
            log.note = str(r.get('note') or '').strip()[:500]
            log.updated_by = request.user
            log.save()
            saved += 1
        log_action(request, 'update', None,
                   f'سجل الجلسات — {department} — {term.name if term else "بدون فصل"} — {saved} مستفيد')
        return Response(self._payload(specialist_pk, department, term))


# ── نموذج المتابعة اليومية — أسفل سجل الجلسات، نفس النطاق والفصل ──────────────
from .models import DailyFollowUp  # noqa: E402


def _clean_followup_rows(raw):
    rows = []
    for r in (raw if isinstance(raw, list) else [])[:DailyFollowUp.MAX_ROWS]:
        if not isinstance(r, dict):
            continue
        try:
            d = _dt.date.fromisoformat(str(r.get('date') or '')[:10]).isoformat()
        except ValueError:
            d = ''
        treatment = str(r.get('treatment') or '').strip()[:500]
        response = r.get('response') if r.get('response') in DailyFollowUp.RESPONSES else ''
        if d or treatment or response:
            rows.append({'date': d, 'treatment': treatment, 'response': response})
    return rows


class SpecialistDailyFollowUpView(SpecialistSessionLogView):
    """GET /api/schedule/specialist/<id>/daily-followup/?department=&term=
    PUT نفس الرابط {department, term, student, rows} — يحفظ ورقة مستفيد واحد.
    للمختص نفسه وللمدير فقط، ولمستفيدي الأخصائي بالقسم فقط."""

    @staticmethod
    def _sheets(students, department, term):
        qs = DailyFollowUp.objects.filter(student__in=students, department=department)
        return qs.filter(term=term) if term else qs.filter(term__isnull=True)

    def _payload(self, specialist_pk, department, term):
        from apps.core.models import AcademicTerm
        students = list(self._caseload(specialist_pk, department))
        sheets = {}
        for s in self._sheets(students, department, term).order_by('-updated_at'):
            sheets.setdefault(s.student_id, s)
        return {
            'term':  term.id if term else None,
            'terms': [{'id': t.id, 'name': t.name, 'start_date': t.start_date, 'end_date': t.end_date}
                      for t in AcademicTerm.objects.order_by('-start_date')],
            'has_unassigned': DailyFollowUp.objects.filter(
                student__in=students, department=department, term__isnull=True).exists(),
            'students': [{
                'student':      s.id,
                'student_name': s.full_name,
                'file_number':  s.file_number,
                'study_shift':  s.study_shift or 'morning',
                'rows':         _clean_followup_rows(sheets[s.id].rows) if s.id in sheets else [],
                'updated_at':   sheets[s.id].updated_at if s.id in sheets else None,
            } for s in students],
        }

    def put(self, request, specialist_pk):
        self._check(request, specialist_pk)
        department = self._department(request)
        if not department:
            return Response({'error': 'قسم غير معروف'}, status=status.HTTP_400_BAD_REQUEST)
        term, error = self._term(request)
        if error:
            return Response({'error': error}, status=status.HTTP_400_BAD_REQUEST)
        rows = request.data.get('rows')
        if not isinstance(rows, list):
            return Response({'error': 'صيغة النموذج غير صحيحة'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            student_id = int(request.data.get('student'))
        except (TypeError, ValueError):
            return Response({'error': 'المستفيد مطلوب'}, status=status.HTTP_400_BAD_REQUEST)
        students = list(self._caseload(specialist_pk, department))
        student = next((s for s in students if s.id == student_id), None)
        if not student:
            return Response({'error': 'المستفيد ليس في عهدة الأخصائي بهذا القسم'}, status=status.HTTP_400_BAD_REQUEST)
        sheet = (self._sheets([student], department, term).order_by('-updated_at').first()
                 or DailyFollowUp(student=student, department=department, term=term))
        sheet.rows = _clean_followup_rows(rows)
        sheet.updated_by = request.user
        sheet.save()
        log_action(request, 'update', None,
                   f'المتابعة اليومية — {student.full_name} — {department} — {term.name if term else "بدون فصل"}')
        return Response(self._payload(specialist_pk, department, term))


# ── تقييم العلاج الوظيفي — نفس صلاحيات خطط الأخصائي ───────────────────────────
from .models import OTAssessment  # noqa: E402
from .serializers import OTAssessmentSerializer  # noqa: E402


class OTAssessmentListCreateView(generics.ListCreateAPIView):
    serializer_class = OTAssessmentSerializer
    pagination_class = None
    model = OTAssessment

    def get_permissions(self):
        if self.request.method == 'POST':
            return [CanEditQuarterlyPlans()]
        return [CanViewQuarterlyPlans()]

    def get_queryset(self):
        qs = (self.model.objects.filter(student_id=self.kwargs['student_pk'])
              .select_related('student', 'specialist'))
        return _scope_by_student(self.request.user, qs)

    def perform_create(self, serializer):
        student = get_object_or_404(Student, pk=self.kwargs['student_pk'])
        _assert_student_in_scope(self.request.user, student)
        user = self.request.user
        specialist = serializer.validated_data.get('specialist')
        if specialist is None and not user.is_admin:
            specialist = user
        obj = serializer.save(student=student, specialist=specialist, created_by=user)
        log_action(self.request, 'create', obj, str(obj))


class OTAssessmentDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = OTAssessmentSerializer
    model = OTAssessment

    def get_permissions(self):
        if self.request.method == 'GET':
            return [CanViewQuarterlyPlans()]
        return [CanEditQuarterlyPlans()]

    def get_queryset(self):
        qs = (self.model.objects.filter(student_id=self.kwargs['student_pk'])
              .select_related('student', 'specialist'))
        return _scope_by_student(self.request.user, qs)

    def perform_update(self, serializer):
        obj = serializer.save()
        log_action(self.request, 'update', obj, str(obj))

    def perform_destroy(self, instance):
        log_action(self.request, 'delete', instance, str(instance))
        instance.delete()


# ── تقييم العلاج الطبيعي — نفس منطق تقييم العلاج الوظيفي بجدول مستقل ──────────
from .models import PTEvaluation  # noqa: E402
from .serializers import PTEvaluationSerializer  # noqa: E402


class PTEvaluationListCreateView(OTAssessmentListCreateView):
    serializer_class = PTEvaluationSerializer
    model = PTEvaluation


class PTEvaluationDetailView(OTAssessmentDetailView):
    serializer_class = PTEvaluationSerializer
    model = PTEvaluation

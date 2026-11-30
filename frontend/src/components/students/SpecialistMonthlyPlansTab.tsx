'use client';

import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { CalendarCheck, Plus, Save, Printer, Trash2, X, Copy } from 'lucide-react';
import { siteSettingsApi, specialistMonthlyPlansApi } from '@/lib/api';
import { mediaUrl } from '@/lib/utils';
import { useUnsavedChanges, UNSAVED_MESSAGE } from '@/lib/useUnsavedChanges';
import { buildMonthlyPlanHTML, toArabicDigits } from '@/lib/printMonthlyPlan';
import { forDept } from '@/lib/printQuarterlyPlan';
import { DEPARTMENTS } from '@/types';
import type {
  Department, SiteSettings, SpecialistMonthlyPlan, SpecialistMonthlyPlanRow, StudentSpecialistAssignment, User,
} from '@/types';

interface Props {
  studentId: number;
  studentName: string;
  assignments: StudentSpecialistAssignment[];
  currentUser: User | null;
  canEdit: boolean;
}

interface Form {
  id: number | null;          // null = خطة جديدة لم تُحفظ بعد
  number: number;
  start_date: string;
  end_date: string;
  rows: SpecialistMonthlyPlanRow[];
  copied: boolean;
}

const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const today = () => addDays(new Date().toISOString().slice(0, 10), 0);
const blankRows = (): SpecialistMonthlyPlanRow[] => Array.from({ length: 4 }, () => ({ domain: '', goal: '' }));
const fromPlan = (p: SpecialistMonthlyPlan): Form => ({
  id: p.id, number: p.number, start_date: p.start_date, end_date: p.end_date,
  rows: p.rows.length ? p.rows.map(r => ({ ...r })) : blankRows(), copied: false,
});

function apiError(e: unknown, fallback: string) {
  const data = (e as { response?: { data?: Record<string, unknown> } })?.response?.data;
  if (!data) return fallback;
  if (typeof data.error === 'string') return data.error;
  const first = Object.values(data)[0];
  return Array.isArray(first) ? String(first[0]) : fallback;
}

// الخطة الشهرية للأخصائي — بشكل النموذج الورقي، مرقّمة (١)(٢)… لكل قسم
export default function SpecialistMonthlyPlansTab({ studentId, studentName, assignments, currentUser, canEdit }: Props) {
  const queryClient = useQueryClient();

  const initialDept = (): Department => {
    const own = currentUser?.department;
    if (own && DEPARTMENTS.some(d => d.value === own)) return own;
    return (assignments[0]?.department as Department) || 'speech';
  };
  const [department, setDepartment] = useState<Department>(initialDept);
  const deptLabel = DEPARTMENTS.find(d => d.value === department)?.label || '';
  const assignedName = assignments.find(a => a.department === department)?.specialist_name || '';

  const { data: plans = [], isLoading } = useQuery<SpecialistMonthlyPlan[]>({
    queryKey: ['specialist-monthly-plans', studentId, department],
    queryFn:  () => specialistMonthlyPlansApi.list(studentId, department).then(r => r.data),
  });
  const { data: settings } = useQuery<SiteSettings>({
    queryKey: ['site-settings'],
    queryFn:  () => siteSettingsApi.get().then(r => r.data),
  });

  const [form, setForm] = useState<Form | null>(null);
  const [dirty, setDirty] = useState(false);
  const confirmLeave = useUnsavedChanges(dirty);

  // افتح آخر خطة عند التحميل أو تغيير القسم
  useEffect(() => {
    if (isLoading) return;
    if (form && (form.id === null || plans.some(p => p.id === form.id))) return;
    setForm(plans.length ? fromPlan(plans[plans.length - 1]) : null);
    setDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plans, isLoading]);

  const guard = () => !dirty || window.confirm(UNSAVED_MESSAGE);

  const switchDept = (d: Department) => {
    if (d === department || !guard()) return;
    setForm(null);
    setDirty(false);
    setDepartment(d);
  };

  const openPlan = (p: SpecialistMonthlyPlan) => {
    if (form?.id === p.id || !guard()) return;
    setForm(fromPlan(p));
    setDirty(false);
  };

  const newPlan = () => {
    if (!guard()) return;
    const last = plans[plans.length - 1];
    const start = last ? addDays(last.end_date, 1) : today();
    setForm({
      id: null,
      number: (last?.number || 0) + 1,
      start_date: start,
      end_date: addDays(start, 27),
      rows: last?.rows.length ? last.rows.map(r => ({ ...r })) : blankRows(),
      copied: !!last?.rows.length,
    });
    setDirty(true);
  };

  const patch = (p: Partial<Form>) => { setForm(f => (f ? { ...f, ...p } : f)); setDirty(true); };
  const setRow = (i: number, p: Partial<SpecialistMonthlyPlanRow>) =>
    form && patch({ rows: form.rows.map((r, k) => (k === i ? { ...r, ...p } : r)) });

  const saveMutation = useMutation({
    mutationFn: (f: Form) => {
      const data = { department, start_date: f.start_date, end_date: f.end_date, rows: f.rows };
      return f.id
        ? specialistMonthlyPlansApi.update(studentId, f.id, data)
        : specialistMonthlyPlansApi.create(studentId, data);
    },
    onSuccess: (r) => {
      const saved = r.data as SpecialistMonthlyPlan;
      setForm(fromPlan(saved));
      setDirty(false);
      queryClient.invalidateQueries({ queryKey: ['specialist-monthly-plans', studentId, department] });
      toast.success(`تم حفظ الخطة الشهرية (${toArabicDigits(saved.number)})`);
    },
    onError: (e) => toast.error(apiError(e, 'حدث خطأ أثناء الحفظ')),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => specialistMonthlyPlansApi.delete(studentId, id),
    onSuccess: () => {
      setForm(null);
      setDirty(false);
      queryClient.invalidateQueries({ queryKey: ['specialist-monthly-plans', studentId, department] });
      toast.success('تم حذف الخطة');
    },
    onError: (e) => toast.error(apiError(e, 'تعذّر الحذف')),
  });

  const discardDraft = () => {
    if (!confirmLeave()) return;
    setForm(plans.length ? fromPlan(plans[plans.length - 1]) : null);
    setDirty(false);
  };

  const print = () => {
    if (!form) return;
    const saved = plans.find(p => p.id === form.id);
    const win = window.open('', '_blank', 'width=900,height=1000');
    if (!win) { toast.error('يرجى السماح بفتح النوافذ المنبثقة في المتصفح'); return; }
    win.document.write(buildMonthlyPlanHTML({
      number: form.number,
      department,
      studentName,
      // المدير ما يُطبع اسمه كأخصائي — يبقى السطر فاضيًا للتعبئة
      specialistName: saved?.specialist_name || assignedName || (currentUser?.is_admin ? '' : currentUser?.full_name || ''),
      startDate: form.start_date,
      endDate: form.end_date,
      rows: form.rows,
      centerName: settings?.center_name_ar || 'مركز رواد التأهيل',
      logoUrl: mediaUrl(settings?.logo),
    }));
    win.document.close();
    setTimeout(() => { win.focus(); win.print(); }, 700);
  };

  const isLatest = !!form?.id && plans[plans.length - 1]?.id === form.id;
  const cell = 'border border-gray-400';
  const field = 'w-full bg-transparent px-2 py-1.5 focus:outline-none focus:bg-primary-50 focus:ring-2 focus:ring-inset focus:ring-primary-500 disabled:text-gray-700';

  return (
    <div className="card space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <CalendarCheck size={16} className="text-primary-600" />
          <h3 className="section-title mb-0">الخطة الشهرية للأخصائي</h3>
        </div>
        <select
          className="form-input w-auto py-1.5 text-sm"
          value={department}
          onChange={(e) => switchDept(e.target.value as Department)}
          aria-label="القسم"
        >
          {DEPARTMENTS.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
        </select>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-sm font-medium text-gray-600">خطط {deptLabel}:</span>
        {plans.map(p => (
          <button
            key={p.id}
            onClick={() => openPlan(p)}
            aria-pressed={form?.id === p.id}
            className={`min-w-[44px] px-3 py-1.5 rounded-lg border text-sm font-bold ${
              form?.id === p.id ? 'bg-primary-600 border-primary-600 text-white' : 'bg-white border-gray-200 text-gray-700 hover:border-primary-400'
            }`}
          >
            ({toArabicDigits(p.number)})
          </button>
        ))}
        {form && form.id === null && (
          <span className="px-3 py-1.5 rounded-lg border border-dashed border-primary-400 text-sm font-bold text-primary-700 bg-primary-50">
            ({toArabicDigits(form.number)}) جديدة
          </span>
        )}
        {canEdit && !(form && form.id === null) && (
          <button className="btn-secondary py-1.5 px-3 text-xs" onClick={newPlan}>
            <Plus size={13} /> خطة شهرية جديدة
          </button>
        )}
      </div>

      {form?.copied && (
        <div className="flex items-center gap-2 text-sm text-primary-800 bg-primary-50 border border-primary-100 rounded-lg px-3 py-2">
          <Copy size={14} /> تم نسخ أهداف الخطة الشهرية السابقة — عدّل عليها أو احذف ما تحقق، ثم احفظ.
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin w-6 h-6 border-4 border-primary-600 border-t-transparent rounded-full" />
        </div>
      ) : !form ? (
        <div className="text-center py-12 text-gray-400 border-2 border-dashed border-gray-200 rounded-xl">
          <CalendarCheck size={36} className="mx-auto mb-2 text-gray-300" />
          <p className="text-sm">لا توجد خطة شهرية {deptLabel ? forDept(deptLabel) : ''} لهذا الطالب بعد</p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse table-fixed text-sm">
              <colgroup><col className="w-[18%]" /><col className="w-[32%]" /><col className="w-[18%]" /><col className="w-[32%]" /></colgroup>
              <thead>
                <tr>
                  <th colSpan={4} className={`${cell} bg-[#e0ecf8] text-[#1E3A5F] font-extrabold text-base py-2`}>
                    الخطة الشهرية ({toArabicDigits(form.number)}) {deptLabel && forDept(deptLabel)}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className={`${cell} bg-gray-50 font-bold px-2`}>اسم الطالب/ـة</td>
                  <td className={`${cell} px-2`}>{studentName}</td>
                  <td className={`${cell} bg-gray-50 font-bold px-2`}>من تاريخ — حتى</td>
                  <td className={`${cell} p-0`}>
                    <div className="flex items-center">
                      <input type="date" dir="ltr" className={field} aria-label="من تاريخ" disabled={!canEdit}
                        value={form.start_date} onChange={(e) => patch({ start_date: e.target.value })} />
                      <span className="text-gray-400 px-1">—</span>
                      <input type="date" dir="ltr" className={field} aria-label="حتى تاريخ" disabled={!canEdit}
                        value={form.end_date} onChange={(e) => patch({ end_date: e.target.value })} />
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="space-y-2">
            <h4 className="font-bold text-gray-800 text-sm">الأهداف المرجو تحقيقها من خلال الخطة العلاجية</h4>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse table-fixed text-sm">
                <colgroup><col className="w-[24%]" /><col className="w-12" /><col /><col className="w-10" /></colgroup>
                <thead>
                  <tr className="bg-[#e0ecf8] text-[#1E3A5F]">
                    <th className={`${cell} py-2 font-extrabold`}>المجال</th>
                    <th className={`${cell} py-2 font-extrabold`}>م</th>
                    <th className={`${cell} py-2 font-extrabold`}>الأهداف</th>
                    <th className={`${cell}`} aria-label="حذف" />
                  </tr>
                </thead>
                <tbody>
                  {form.rows.map((r, i) => (
                    <tr key={i}>
                      <td className={`${cell} p-0`}>
                        <input className={`${field} font-semibold text-center`} aria-label={`المجال ${i + 1}`} disabled={!canEdit}
                          value={r.domain} maxLength={150} onChange={(e) => setRow(i, { domain: e.target.value })} />
                      </td>
                      <td className={`${cell} text-center font-bold`}>{i + 1}</td>
                      <td className={`${cell} p-0`}>
                        <textarea rows={Math.max(1, r.goal.split('\n').length)} className={`${field} resize-none block`} aria-label={`الهدف ${i + 1}`} disabled={!canEdit}
                          value={r.goal} maxLength={1000} onChange={(e) => setRow(i, { goal: e.target.value })} />
                      </td>
                      <td className={`${cell} text-center`}>
                        {canEdit && (
                          <button onClick={() => patch({ rows: form.rows.filter((_, k) => k !== i) })}
                            className="p-1 rounded text-gray-400 hover:text-red-600 hover:bg-red-50" aria-label={`حذف الصف ${i + 1}`}>
                            <X size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {canEdit && (
              <button className="text-sm text-primary-600 hover:text-primary-700 flex items-center gap-1"
                onClick={() => patch({ rows: [...form.rows, { domain: form.rows[form.rows.length - 1]?.domain || '', goal: '' }] })}>
                <Plus size={14} /> صف
              </button>
            )}
          </div>

          <div className="flex items-center justify-between flex-wrap gap-3 pt-2 border-t border-gray-100">
            <div className="flex items-center gap-2">
              {canEdit && form.id === null && (
                <button className="btn-secondary py-1.5 px-3 text-xs" onClick={discardDraft}>إلغاء الخطة الجديدة</button>
              )}
              {canEdit && isLatest && (
                <button
                  className="py-1.5 px-3 text-xs rounded-lg text-red-600 hover:bg-red-50 flex items-center gap-1"
                  onClick={() => window.confirm(`حذف الخطة الشهرية (${toArabicDigits(form.number)}) وتقريرها الشهري إن وُجد؟ لا يمكن التراجع.`) && deleteMutation.mutate(form.id!)}
                >
                  <Trash2 size={13} /> حذف الخطة
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button className="btn-secondary py-1.5 px-3 text-xs" onClick={print}>
                <Printer size={13} /> طباعة / PDF
              </button>
              {canEdit && (
                <button className="btn-primary py-1.5 px-3 text-xs" disabled={!dirty || saveMutation.isPending}
                  onClick={() => saveMutation.mutate(form)}>
                  <Save size={13} /> {saveMutation.isPending ? 'جارٍ الحفظ...' : 'حفظ'}
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

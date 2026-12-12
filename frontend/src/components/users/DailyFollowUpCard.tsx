'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { NotebookPen, Plus, Save, Printer, X } from 'lucide-react';
import { scheduleApi, siteSettingsApi } from '@/lib/api';
import { mediaUrl, cn } from '@/lib/utils';
import { useUnsavedChanges, UNSAVED_MESSAGE } from '@/lib/useUnsavedChanges';
import { buildDailyFollowUpHTML } from '@/lib/printDailyFollowUp';
import { DEPARTMENTS, SCHEDULE_SHIFTS } from '@/types';
import type { DailyFollowUpResponse, DailyFollowUpRow, FollowUpResponse, SiteSettings } from '@/types';

interface Props {
  specialistId: number;
  specialistName: string;
  department: string;
}

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const isBlank = (r: DailyFollowUpRow) => !r.date && !r.treatment.trim() && !r.response;

// نموذج المتابعة اليومية — ورقة لكل مستفيد: التاريخ، العلاج/التمارين، استجاب أو لم يستجب
export default function DailyFollowUpCard({ specialistId, specialistName, department }: Props) {
  const queryClient = useQueryClient();
  const deptLabel = DEPARTMENTS.find(d => d.value === department)?.label || '';

  // '' = الفصل الحالي، 'none' = بدون فصل، أو رقم فصل سابق — مثل سجل الجلسات
  const [termParam, setTermParam] = useState('');
  const qk = ['daily-followup', specialistId, department, termParam];
  const { data: resp, isLoading, isError } = useQuery<DailyFollowUpResponse>({
    queryKey: qk,
    queryFn:  () => scheduleApi.dailyFollowUp(specialistId, department, termParam).then(r => r.data),
  });
  const { data: settings } = useQuery<SiteSettings>({
    queryKey: ['site-settings'],
    queryFn:  () => siteSettingsApi.get().then(r => r.data),
  });
  const termValue = resp ? (resp.term === null ? 'none' : String(resp.term)) : '';
  const termName = resp?.terms.find(t => t.id === resp.term)?.name || '';
  const currentTermId = useMemo(() => {
    const t = todayIso();
    return resp?.terms.find(x => x.start_date <= t && t <= x.end_date)?.id ?? null;
  }, [resp]);

  const students = useMemo(() => resp?.students || [], [resp]);
  const [studentId, setStudentId] = useState<number | null>(null);
  const [rows, setRows] = useState<DailyFollowUpRow[]>([]);
  const [dirty, setDirty] = useState(false);
  useUnsavedChanges(dirty);
  const guard = () => !dirty || window.confirm(UNSAVED_MESSAGE);

  const current = students.find(s => s.student === studentId) || null;

  // أول مستفيد افتراضيًا، وحمّل صفوفه من الخادم عند كل تحميل
  useEffect(() => {
    if (!resp) return;
    const sel = students.find(s => s.student === studentId) || students[0] || null;
    setStudentId(sel?.student ?? null);
    setRows(sel ? sel.rows.map(r => ({ ...r })) : []);
    setDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resp]);

  const pickStudent = (id: number) => {
    if (id === studentId || !guard()) return;
    const s = students.find(x => x.student === id);
    setStudentId(id);
    setRows(s ? s.rows.map(r => ({ ...r })) : []);
    setDirty(false);
  };

  const switchTerm = (v: string) => {
    if (v === termValue || !guard()) return;
    setDirty(false);
    setTermParam(v);
  };

  const setRow = (i: number, p: Partial<DailyFollowUpRow>) => {
    setRows(rs => rs.map((r, k) => (k === i ? { ...r, ...p } : r)));
    setDirty(true);
  };
  const addRow = () => {
    const last = rows[rows.length - 1];
    // تاريخ اليوم — إلا إذا آخر صف بتاريخ اليوم فنكمل عليه بنفس التاريخ
    setRows(rs => [...rs, { date: last?.date === todayIso() ? last.date : todayIso(), treatment: '', response: '' }]);
    setDirty(true);
  };
  const removeRow = (i: number) => { setRows(rs => rs.filter((_, k) => k !== i)); setDirty(true); };
  const toggleResponse = (i: number, v: Exclude<FollowUpResponse, ''>) =>
    setRow(i, { response: rows[i].response === v ? '' : v });

  const saveMutation = useMutation({
    mutationFn: () => scheduleApi.saveDailyFollowUp(specialistId, {
      department, term: termValue, student: studentId, rows: rows.filter(r => !isBlank(r)),
    }),
    onSuccess: (r) => {
      queryClient.setQueryData(qk, r.data);
      toast.success('تم حفظ المتابعة اليومية');
    },
    onError: (e) => {
      const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(msg || 'حدث خطأ أثناء الحفظ');
    },
  });

  const print = () => {
    if (!current) return;
    const win = window.open('', '_blank', 'width=900,height=1000');
    if (!win) { toast.error('يرجى السماح بفتح النوافذ المنبثقة في المتصفح'); return; }
    win.document.write(buildDailyFollowUpHTML({
      studentName: current.student_name,
      departmentLabel: deptLabel,
      termName,
      specialistName,
      rows: rows.filter(r => !isBlank(r)),
      centerName: settings?.center_name_ar || 'مركز رواد التأهيل',
      logoUrl: mediaUrl(settings?.logo),
    }));
    win.document.close();
    setTimeout(() => { win.focus(); win.print(); }, 700);
  };

  const cell = 'border border-gray-300';
  const field = 'w-full bg-transparent px-2 py-1.5 text-sm focus:outline-none focus:bg-primary-50 focus:ring-2 focus:ring-inset focus:ring-primary-500';
  const responded = rows.filter(r => r.response === 'response').length;
  const notResponded = rows.filter(r => r.response === 'no_response').length;

  return (
    <div className="card space-y-4">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <div className="flex items-center gap-2">
            <NotebookPen size={18} className="text-primary-600" />
            <h3 className="section-title mb-0">نموذج المتابعة اليومية</h3>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            اختر المستفيد، ثم أضف صفًا لكل جلسة: العلاج أو التمارين واستجابة المستفيد.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {resp && (resp.terms.length > 0 || resp.has_unassigned) && (
            <select className="form-input w-auto py-1.5 text-sm" aria-label="الفصل الدراسي"
              value={termValue} onChange={(e) => switchTerm(e.target.value)}>
              {resp.terms.map(t => (
                <option key={t.id} value={String(t.id)}>{t.name}{t.id === currentTermId ? ' (الحالي)' : ''}</option>
              ))}
              {(resp.has_unassigned || resp.term === null) && <option value="none">بدون فصل دراسي</option>}
            </select>
          )}
          {students.length > 0 && (
            <select className="form-input w-auto py-1.5 text-sm min-w-[200px]" aria-label="المستفيد"
              value={studentId ?? ''} onChange={(e) => pickStudent(Number(e.target.value))}>
              {SCHEDULE_SHIFTS.map(sh => {
                const list = students.filter(s => s.study_shift === sh.value);
                return list.length ? (
                  <optgroup key={sh.value} label={sh.label}>
                    {list.map(s => (
                      <option key={s.student} value={s.student}>
                        {s.student_name}{s.rows.length ? ` (${s.rows.length})` : ''}
                      </option>
                    ))}
                  </optgroup>
                ) : null;
              })}
            </select>
          )}
          <button className="btn-secondary py-1.5 px-3 text-xs" onClick={print} disabled={!current}>
            <Printer size={13} /> طباعة / PDF
          </button>
          <button className="btn-primary py-1.5 px-3 text-xs" disabled={!dirty || !current || saveMutation.isPending}
            onClick={() => saveMutation.mutate()}>
            <Save size={13} /> {saveMutation.isPending ? 'جارٍ الحفظ...' : 'حفظ'}
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin w-6 h-6 border-4 border-primary-600 border-t-transparent rounded-full" />
        </div>
      ) : isError ? (
        <p className="text-sm text-red-600 text-center py-6">تعذّر تحميل المتابعة اليومية</p>
      ) : !current ? (
        <div className="text-center py-10 text-gray-400 border-2 border-dashed border-gray-200 rounded-xl">
          <NotebookPen size={32} className="mx-auto mb-2 text-gray-300" />
          <p className="text-sm">لا يوجد مستفيدون مسجّلون لهذا الأخصائي في القسم</p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse table-fixed text-sm">
              <colgroup>
                <col className="w-10" /><col className="w-40" /><col /><col className="w-24" /><col className="w-24" /><col className="w-10" />
              </colgroup>
              <thead>
                <tr className="bg-[#f2dcdb] text-gray-900">
                  <th className={`${cell} py-2`}>م</th>
                  <th className={`${cell} py-2`}>التاريخ</th>
                  <th className={`${cell} py-2`}>العلاج / التمارين</th>
                  <th className={`${cell} py-2`}>استجاب</th>
                  <th className={`${cell} py-2`}>لم يستجب</th>
                  <th className={cell} aria-label="حذف" />
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr><td colSpan={6} className={`${cell} text-center text-gray-400 py-6`}>لا توجد صفوف بعد — اضغط «إضافة صف»</td></tr>
                )}
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td className={`${cell} text-center font-bold text-gray-500`}>{i + 1}</td>
                    <td className={`${cell} p-0`}>
                      <input type="date" dir="ltr" className={field} aria-label={`تاريخ الصف ${i + 1}`}
                        value={r.date} onChange={(e) => setRow(i, { date: e.target.value })} />
                    </td>
                    <td className={`${cell} p-0`}>
                      <textarea rows={Math.max(1, r.treatment.split('\n').length)} className={`${field} resize-none block`}
                        aria-label={`العلاج أو التمارين ${i + 1}`} maxLength={500}
                        value={r.treatment} onChange={(e) => setRow(i, { treatment: e.target.value })} />
                    </td>
                    {(['response', 'no_response'] as const).map(v => (
                      <td key={v} className={`${cell} text-center`}>
                        <button type="button" aria-pressed={r.response === v}
                          aria-label={`${v === 'response' ? 'استجاب' : 'لم يستجب'} — الصف ${i + 1}`}
                          onClick={() => toggleResponse(i, v)}
                          className={cn('w-7 h-7 rounded-md border-2 inline-flex items-center justify-center font-bold transition',
                            r.response === v
                              ? (v === 'response' ? 'bg-green-600 border-green-600 text-white' : 'bg-red-500 border-red-500 text-white')
                              : 'bg-white border-gray-300 text-transparent hover:border-gray-500')}>
                          ✓
                        </button>
                      </td>
                    ))}
                    <td className={`${cell} text-center`}>
                      <button onClick={() => removeRow(i)} className="p-1 rounded text-gray-400 hover:text-red-600 hover:bg-red-50"
                        aria-label={`حذف الصف ${i + 1}`}>
                        <X size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <button className="text-sm text-primary-600 hover:text-primary-700 flex items-center gap-1" onClick={addRow}>
              <Plus size={14} /> إضافة صف
            </button>
            <span className="text-xs text-gray-500">
              {rows.length} صف — استجاب: {responded} · لم يستجب: {notResponded}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

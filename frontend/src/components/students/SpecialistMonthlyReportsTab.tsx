'use client';

import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { FileBarChart, Save, Printer, RefreshCw, CheckCircle2 } from 'lucide-react';
import { siteSettingsApi, specialistMonthlyPlansApi } from '@/lib/api';
import { mediaUrl, cn } from '@/lib/utils';
import { useUnsavedChanges, UNSAVED_MESSAGE } from '@/lib/useUnsavedChanges';
import { toArabicDigits } from '@/lib/printMonthlyPlan';
import { forDept, dmy } from '@/lib/printQuarterlyPlan';
import { buildMonthlyReportHTML, reportOrdinal, DEFAULT_RECOMMENDATION } from '@/lib/printMonthlyReport';
import { DEPARTMENTS, MONTHLY_REPORT_RATINGS } from '@/types';
import type {
  Department, MonthlyReportRating, SiteSettings, SpecialistMonthlyPlan, SpecialistMonthlyReport,
  SpecialistMonthlyReportRow, StudentSpecialistAssignment, User,
} from '@/types';

interface Props {
  studentId: number;
  studentName: string;
  assignments: StudentSpecialistAssignment[];
  currentUser: User | null;
  canEdit: boolean;
}

const fromPlanRows = (plan: SpecialistMonthlyPlan, keep: SpecialistMonthlyReportRow[] = []): SpecialistMonthlyReportRow[] =>
  plan.rows
    .filter(r => r.domain.trim() || r.goal.trim())
    .map(r => ({
      domain: r.domain,
      goal: r.goal,
      // عند إعادة النسخ نحتفظ بتقييم الهدف إن كان موجودًا بنفس النص
      rating: keep.find(k => k.goal.trim() === r.goal.trim())?.rating || '',
    }));

function apiError(e: unknown, fallback: string) {
  const data = (e as { response?: { data?: { error?: string } } })?.response?.data;
  return data?.error || fallback;
}

// التقرير الشهري للأخصائي — تقرير لكل خطة شهرية، أهدافه منقولة منها مع تقييم 1/2/3
export default function SpecialistMonthlyReportsTab({ studentId, studentName, assignments, currentUser, canEdit }: Props) {
  const queryClient = useQueryClient();

  const [department, setDepartment] = useState<Department>(() => {
    const own = currentUser?.department;
    if (own && DEPARTMENTS.some(d => d.value === own)) return own;
    return (assignments[0]?.department as Department) || 'speech';
  });
  const deptLabel = DEPARTMENTS.find(d => d.value === department)?.label || '';

  const { data: plans = [], isLoading: plansLoading } = useQuery<SpecialistMonthlyPlan[]>({
    queryKey: ['specialist-monthly-plans', studentId, department],
    queryFn:  () => specialistMonthlyPlansApi.list(studentId, department).then(r => r.data),
  });
  const { data: settings } = useQuery<SiteSettings>({
    queryKey: ['site-settings'],
    queryFn:  () => siteSettingsApi.get().then(r => r.data),
  });

  const [planId, setPlanId] = useState<number | null>(null);
  const plan = plans.find(p => p.id === planId) || null;

  // افتح آخر خطة عند التحميل أو تغيير القسم
  useEffect(() => {
    if (plansLoading) return;
    if (planId && plans.some(p => p.id === planId)) return;
    setPlanId(plans.length ? plans[plans.length - 1].id : null);
  }, [plans, plansLoading, planId]);

  const { data: report, isLoading: reportLoading } = useQuery<SpecialistMonthlyReport>({
    queryKey: ['specialist-monthly-report', studentId, planId],
    queryFn:  () => specialistMonthlyPlansApi.report(studentId, planId!).then(r => r.data),
    enabled:  !!planId,
  });

  const [rows, setRows] = useState<SpecialistMonthlyReportRow[]>([]);
  const [recommendations, setRecommendations] = useState('');
  const [dirty, setDirty] = useState(false);
  useUnsavedChanges(dirty);

  // تقرير جديد: الأهداف من الخطة + التوصية الافتراضية
  useEffect(() => {
    if (!report || !plan || report.plan !== plan.id) return;
    if (report.exists) {
      setRows(report.rows);
      setRecommendations(report.recommendations);
    } else {
      setRows(fromPlanRows(plan));
      setRecommendations(DEFAULT_RECOMMENDATION);
    }
    setDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report, planId]);

  const guard = () => !dirty || window.confirm(UNSAVED_MESSAGE);
  const switchDept = (d: Department) => {
    if (d === department || !guard()) return;
    setDirty(false);
    setPlanId(null);
    setDepartment(d);
  };
  const pickPlan = (id: number) => {
    if (id === planId || !guard()) return;
    setDirty(false);
    setPlanId(id);
  };

  const setRow = (i: number, p: Partial<SpecialistMonthlyReportRow>) => {
    setRows(rs => rs.map((r, k) => (k === i ? { ...r, ...p } : r)));
    setDirty(true);
  };

  const recopy = () => {
    if (!plan) return;
    if (!window.confirm('إعادة نسخ الأهداف من الخطة الشهرية؟ تعديلاتك على نصوص الأهداف هنا ستُستبدل، والتقييمات تبقى للأهداف بنفس النص.')) return;
    setRows(rs => fromPlanRows(plan, rs));
    setDirty(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => specialistMonthlyPlansApi.saveReport(studentId, planId!, { rows, recommendations }),
    onSuccess: (r) => {
      queryClient.setQueryData(['specialist-monthly-report', studentId, planId], r.data);
      queryClient.invalidateQueries({ queryKey: ['specialist-monthly-plans', studentId, department] });
      setDirty(false);
      toast.success('تم حفظ التقرير الشهري');
    },
    onError: (e) => toast.error(apiError(e, 'حدث خطأ أثناء الحفظ')),
  });

  const print = () => {
    if (!plan) return;
    const win = window.open('', '_blank', 'width=900,height=1000');
    if (!win) { toast.error('يرجى السماح بفتح النوافذ المنبثقة في المتصفح'); return; }
    win.document.write(buildMonthlyReportHTML({
      number: plan.number,
      department,
      studentName,
      startDate: plan.start_date,
      endDate: plan.end_date,
      rows,
      recommendations,
      centerName: settings?.center_name_ar || 'مركز رواد التأهيل',
      logoUrl: mediaUrl(settings?.logo),
    }));
    win.document.close();
    setTimeout(() => { win.focus(); win.print(); }, 700);
  };

  const rated = rows.filter(r => r.rating).length;
  const cell = 'border border-gray-400';
  const field = 'w-full bg-transparent px-2 py-1.5 focus:outline-none focus:bg-primary-50 focus:ring-2 focus:ring-inset focus:ring-primary-500 disabled:text-gray-700';

  return (
    <div className="card space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <FileBarChart size={16} className="text-primary-600" />
          <h3 className="section-title mb-0">التقرير الشهري</h3>
        </div>
        <select className="form-input w-auto py-1.5 text-sm" value={department}
          onChange={(e) => switchDept(e.target.value as Department)} aria-label="القسم">
          {DEPARTMENTS.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
        </select>
      </div>

      {plansLoading ? (
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin w-6 h-6 border-4 border-primary-600 border-t-transparent rounded-full" />
        </div>
      ) : plans.length === 0 ? (
        <div className="text-center py-12 text-gray-400 border-2 border-dashed border-gray-200 rounded-xl">
          <FileBarChart size={36} className="mx-auto mb-2 text-gray-300" />
          <p className="text-sm">لا توجد خطة شهرية {deptLabel && forDept(deptLabel)} بعد</p>
          <p className="text-xs mt-1">التقرير الشهري يُبنى من الخطة الشهرية — أنشئ الخطة أولًا من تبويب «الخطة الشهرية»</p>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-medium text-gray-600">التقارير:</span>
            {plans.map(p => (
              <button
                key={p.id}
                onClick={() => pickPlan(p.id)}
                aria-pressed={p.id === planId}
                className={cn(
                  'px-3 py-1.5 rounded-lg border text-sm font-bold inline-flex items-center gap-1.5',
                  p.id === planId ? 'bg-primary-600 border-primary-600 text-white' : 'bg-white border-gray-200 text-gray-700 hover:border-primary-400',
                )}
                title={p.has_report ? 'محفوظ' : 'لم يُكتب بعد'}
              >
                التقرير {reportOrdinal(p.number)}
                {p.has_report && <CheckCircle2 size={13} className={p.id === planId ? 'text-white' : 'text-green-600'} />}
              </button>
            ))}
          </div>

          {!plan || reportLoading || !report ? (
            <div className="flex items-center justify-center py-8">
              <div className="animate-spin w-6 h-6 border-4 border-primary-600 border-t-transparent rounded-full" />
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between flex-wrap gap-2 text-sm text-primary-800 bg-primary-50 border border-primary-100 rounded-lg px-3 py-2">
                <span>
                  الأهداف منقولة من الخطة الشهرية ({toArabicDigits(plan.number)}). اختر التقييم لكل هدف — ويمكن تعديل أي خانة.
                  {!report.exists && <b> التقرير لم يُحفظ بعد.</b>}
                </span>
                {canEdit && (
                  <button className="text-xs inline-flex items-center gap-1 text-primary-700 hover:underline" onClick={recopy}>
                    <RefreshCw size={12} /> إعادة نسخ الأهداف من الخطة
                  </button>
                )}
              </div>

              <div className="text-center">
                <h4 className="text-lg font-extrabold text-[#1E3A5F]">
                  التقرير الشهري {reportOrdinal(plan.number)} {deptLabel && forDept(deptLabel)}
                </h4>
              </div>
              <div className="flex flex-wrap gap-x-10 gap-y-1 text-sm">
                <span><b>اسم الطفل:</b> {studentName}</span>
                <span><b>تاريخ بدء الخطة:</b> <span dir="ltr">{dmy(plan.start_date)}</span></span>
                <span><b>تاريخ انتهاء الخطة:</b> <span dir="ltr">{dmy(plan.end_date)}</span></span>
              </div>
              <div className="flex flex-wrap justify-center gap-x-8 gap-y-1 text-sm border border-gray-300 rounded-lg py-2">
                {MONTHLY_REPORT_RATINGS.map(x => <span key={x.value}><b>({x.value})</b> {x.label}</span>)}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse table-fixed text-sm">
                  <colgroup><col className="w-[20%]" /><col className="w-12" /><col /><col className="w-44" /></colgroup>
                  <thead>
                    <tr className="bg-[#f2dcdb]">
                      <th className={`${cell} py-2 font-extrabold`}>المجال</th>
                      <th className={`${cell} py-2 font-extrabold`}>م</th>
                      <th className={`${cell} py-2 font-extrabold`}>الهدف</th>
                      <th className={`${cell} py-2 font-extrabold`}>التقييم</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.length === 0 && (
                      <tr><td colSpan={4} className={`${cell} text-center text-gray-400 py-6`}>لا توجد أهداف في الخطة الشهرية</td></tr>
                    )}
                    {rows.map((r, i) => (
                      <tr key={i}>
                        <td className={`${cell} p-0 bg-[#f2dcdb]/60`}>
                          <input className={`${field} font-semibold text-center`} aria-label={`المجال ${i + 1}`} disabled={!canEdit}
                            value={r.domain} maxLength={150} onChange={(e) => setRow(i, { domain: e.target.value })} />
                        </td>
                        <td className={`${cell} text-center font-bold`}>{i + 1}</td>
                        <td className={`${cell} p-0`}>
                          <textarea rows={Math.max(1, r.goal.split('\n').length)} className={`${field} resize-none block`}
                            aria-label={`الهدف ${i + 1}`} disabled={!canEdit}
                            value={r.goal} maxLength={1000} onChange={(e) => setRow(i, { goal: e.target.value })} />
                        </td>
                        <td className={`${cell} p-1`}>
                          <select
                            className={cn('w-full rounded-md border px-2 py-1.5 text-sm font-semibold',
                              r.rating === '1' && 'bg-green-50 border-green-300 text-green-800',
                              r.rating === '2' && 'bg-amber-50 border-amber-300 text-amber-800',
                              r.rating === '3' && 'bg-sky-50 border-sky-300 text-sky-800',
                              !r.rating && 'bg-white border-gray-300 text-gray-500')}
                            aria-label={`تقييم الهدف ${i + 1}`} disabled={!canEdit}
                            value={r.rating} onChange={(e) => setRow(i, { rating: e.target.value as MonthlyReportRating })}
                          >
                            <option value="">— اختر —</option>
                            {MONTHLY_REPORT_RATINGS.map(x => <option key={x.value} value={x.value}>({x.value}) {x.short}</option>)}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <label className="form-label font-bold" htmlFor="report-rec">التوصيات</label>
                <textarea id="report-rec" rows={3} className="form-input" disabled={!canEdit} maxLength={3000}
                  value={recommendations} onChange={(e) => { setRecommendations(e.target.value); setDirty(true); }} />
              </div>

              <div className="flex items-center justify-between flex-wrap gap-3 pt-2 border-t border-gray-100">
                <span className="text-xs text-gray-500">تم تقييم {rated} من {rows.length} هدف</span>
                <div className="flex items-center gap-2">
                  <button className="btn-secondary py-1.5 px-3 text-xs" onClick={print}>
                    <Printer size={13} /> طباعة / PDF
                  </button>
                  {canEdit && (
                    <button className="btn-primary py-1.5 px-3 text-xs"
                      disabled={(!dirty && report.exists) || saveMutation.isPending}
                      onClick={() => saveMutation.mutate()}>
                      <Save size={13} /> {saveMutation.isPending ? 'جارٍ الحفظ...' : 'حفظ'}
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

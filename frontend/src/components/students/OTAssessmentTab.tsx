'use client';

import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Hand, Plus, Save, Printer, Trash2, Languages } from 'lucide-react';
import { otAssessmentsApi, siteSettingsApi } from '@/lib/api';
import { mediaUrl } from '@/lib/utils';
import { useUnsavedChanges, UNSAVED_MESSAGE } from '@/lib/useUnsavedChanges';
import { buildOTAssessmentHTML } from '@/lib/printOTAssessment';
import { dmy } from '@/lib/printQuarterlyPlan';
import { OT_TITLE, OT_UI, tr, filledCount } from '@/lib/otAssessmentSchema';
import type { OTData, OTLang } from '@/lib/otAssessmentSchema';
import OTAssessmentForm from './OTAssessmentForm';
import type { OTAssessment, SiteSettings, StudentSpecialistAssignment, User } from '@/types';

interface Props {
  studentId: number;
  studentName: string;
  assignments: StudentSpecialistAssignment[];
  currentUser: User | null;
  canEdit: boolean;
}

interface Form {
  id: number | null;           // null = تقييم جديد لم يُحفظ بعد
  assessment_date: string;
  lang: OTLang;
  data: OTData;
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const fromRecord = (a: OTAssessment): Form => ({
  id: a.id, assessment_date: a.assessment_date, lang: a.lang, data: { ...(a.data || {}) },
});

function apiError(e: unknown, fallback: string) {
  const data = (e as { response?: { data?: Record<string, unknown> } })?.response?.data;
  if (!data) return fallback;
  if (typeof data.error === 'string') return data.error;
  if (typeof data.detail === 'string') return data.detail;
  const first = Object.values(data)[0];
  return Array.isArray(first) ? String(first[0]) : fallback;
}

// تقييم العلاج الوظيفي للأطفال — النموذج الورقي بالعربي أو الإنجليزي (اللغة تُحفظ مع كل تقييم)
export default function OTAssessmentTab({ studentId, studentName, assignments, currentUser, canEdit }: Props) {
  const queryClient = useQueryClient();
  const qk = ['ot-assessments', studentId];

  const { data: list = [], isLoading } = useQuery<OTAssessment[]>({
    queryKey: qk,
    queryFn:  () => otAssessmentsApi.list(studentId).then(r => r.data),
  });
  const { data: settings } = useQuery<SiteSettings>({
    queryKey: ['site-settings'],
    queryFn:  () => siteSettingsApi.get().then(r => r.data),
  });

  const [form, setForm] = useState<Form | null>(null);
  const [dirty, setDirty] = useState(false);
  const confirmLeave = useUnsavedChanges(dirty);
  const guard = () => !dirty || window.confirm(UNSAVED_MESSAGE);

  // افتح أحدث تقييم عند التحميل
  useEffect(() => {
    if (isLoading) return;
    if (form && (form.id === null || list.some(a => a.id === form.id))) return;
    setForm(list.length ? fromRecord(list[0]) : null);
    setDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, isLoading]);

  const open = (a: OTAssessment) => {
    if (form?.id === a.id || !guard()) return;
    setForm(fromRecord(a));
    setDirty(false);
  };

  const newAssessment = () => {
    if (!guard()) return;
    setForm({ id: null, assessment_date: today(), lang: form?.lang || 'ar', data: {} });
    setDirty(true);
  };

  const patch = (p: Partial<Form>) => { setForm(f => (f ? { ...f, ...p } : f)); setDirty(true); };
  const setValue = (key: string, value: string | string[]) => {
    setForm(f => {
      if (!f) return f;
      const data = { ...f.data };
      if (value === '' || (Array.isArray(value) && value.length === 0)) delete data[key];
      else data[key] = value;
      return { ...f, data };
    });
    setDirty(true);
  };

  const saveMutation = useMutation({
    mutationFn: (f: Form) => {
      const body = { assessment_date: f.assessment_date, lang: f.lang, data: f.data };
      return f.id ? otAssessmentsApi.update(studentId, f.id, body) : otAssessmentsApi.create(studentId, body);
    },
    onSuccess: (r) => {
      setForm(fromRecord(r.data as OTAssessment));
      setDirty(false);
      queryClient.invalidateQueries({ queryKey: qk });
      toast.success('تم حفظ التقييم');
    },
    onError: (e) => toast.error(apiError(e, 'حدث خطأ أثناء الحفظ')),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => otAssessmentsApi.delete(studentId, id),
    onSuccess: () => {
      setForm(null);
      setDirty(false);
      queryClient.invalidateQueries({ queryKey: qk });
      toast.success('تم حذف التقييم');
    },
    onError: (e) => toast.error(apiError(e, 'تعذّر الحذف')),
  });

  const discardDraft = () => {
    if (!confirmLeave()) return;
    setForm(list.length ? fromRecord(list[0]) : null);
    setDirty(false);
  };

  const otName = assignments.find(a => a.department === 'ot')?.specialist_name || '';

  const print = () => {
    if (!form) return;
    const saved = list.find(a => a.id === form.id);
    const win = window.open('', '_blank', 'width=900,height=1000');
    if (!win) { toast.error('يرجى السماح بفتح النوافذ المنبثقة في المتصفح'); return; }
    win.document.write(buildOTAssessmentHTML({
      lang: form.lang,
      data: form.data,
      studentName,
      date: form.assessment_date,
      // المدير ما يُطبع اسمه كأخصائي — يبقى السطر فاضيًا للتعبئة
      therapistName: saved?.specialist_name || otName || (currentUser?.is_admin ? '' : currentUser?.full_name || ''),
      centerName: form.lang === 'en'
        ? (settings?.center_name_en || settings?.center_name_ar || 'Rwad Rehabilitation Center')
        : (settings?.center_name_ar || 'مركز رواد التأهيل'),
      logoUrl: mediaUrl(settings?.logo),
    }));
    win.document.close();
    setTimeout(() => { win.focus(); win.print(); }, 700);
  };

  const lang = form?.lang || 'ar';

  return (
    <div className="card space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <Hand size={16} className="text-primary-600" />
          <h3 className="section-title mb-0">تقييم العلاج الوظيفي</h3>
        </div>
        {canEdit && !(form && form.id === null) && (
          <button className="btn-primary py-1.5 px-3 text-xs" onClick={newAssessment}>
            <Plus size={13} /> تقييم جديد
          </button>
        )}
      </div>

      {list.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium text-gray-600">التقييمات:</span>
          {list.map(a => (
            <button
              key={a.id}
              onClick={() => open(a)}
              aria-pressed={form?.id === a.id}
              className={`px-3 py-1.5 rounded-lg border text-sm font-bold ${
                form?.id === a.id ? 'bg-primary-600 border-primary-600 text-white' : 'bg-white border-gray-200 text-gray-700 hover:border-primary-400'
              }`}
            >
              {dmy(a.assessment_date)} <span className="font-normal opacity-75 text-xs">{a.lang === 'en' ? 'EN' : 'ع'}</span>
            </button>
          ))}
          {form && form.id === null && (
            <span className="px-3 py-1.5 rounded-lg border border-dashed border-primary-400 text-sm font-bold text-primary-700 bg-primary-50">
              تقييم جديد
            </span>
          )}
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin w-6 h-6 border-4 border-primary-600 border-t-transparent rounded-full" />
        </div>
      ) : !form ? (
        <div className="text-center py-12 text-gray-400 border-2 border-dashed border-gray-200 rounded-xl">
          <Hand size={36} className="mx-auto mb-2 text-gray-300" />
          <p className="text-sm">لا يوجد تقييم علاج وظيفي لهذا الطالب بعد</p>
        </div>
      ) : (
        <>
          <div className="flex items-end justify-between flex-wrap gap-3 bg-gray-50 border border-gray-200 rounded-xl p-3">
            <div className="flex items-end gap-3 flex-wrap">
              <div className="space-y-1">
                <label className="text-xs font-bold text-gray-600">تاريخ التقييم</label>
                <input type="date" dir="ltr" className="form-input py-1.5 text-sm w-auto" disabled={!canEdit}
                  value={form.assessment_date} onChange={(e) => patch({ assessment_date: e.target.value })} />
              </div>
              <div className="space-y-1">
                <span className="text-xs font-bold text-gray-600 flex items-center gap-1"><Languages size={13} /> لغة النموذج</span>
                <div className="flex rounded-lg border border-gray-300 overflow-hidden" role="group" aria-label="لغة النموذج">
                  {([['ar', 'العربية'], ['en', 'English']] as [OTLang, string][]).map(([v, label]) => (
                    <button key={v} type="button" aria-pressed={form.lang === v}
                      onClick={() => form.lang !== v && (canEdit ? patch({ lang: v }) : setForm({ ...form, lang: v }))}
                      className={`px-3 py-1.5 text-sm font-semibold ${form.lang === v ? 'bg-primary-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-100'}`}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <span className="text-xs text-gray-500">{filledCount(form.data)} خانة معبّأة</span>
          </div>

          <h4 dir={lang === 'ar' ? 'rtl' : 'ltr'} className="text-center font-extrabold text-[#1E3A5F] text-lg">
            {tr(OT_TITLE, lang)}
            <span className="block text-sm font-semibold text-gray-600 mt-1">{tr(OT_UI.name, lang)}: {studentName}</span>
          </h4>

          <OTAssessmentForm lang={lang} data={form.data} onChange={setValue} readOnly={!canEdit} />

          <div className="flex items-center justify-between flex-wrap gap-3 pt-2 border-t border-gray-100">
            <div className="flex items-center gap-2">
              {canEdit && form.id === null && (
                <button className="btn-secondary py-1.5 px-3 text-xs" onClick={discardDraft}>إلغاء التقييم الجديد</button>
              )}
              {canEdit && form.id !== null && (
                <button
                  className="py-1.5 px-3 text-xs rounded-lg text-red-600 hover:bg-red-50 flex items-center gap-1"
                  onClick={() => window.confirm(`حذف تقييم ${dmy(form.assessment_date)}؟ لا يمكن التراجع.`) && deleteMutation.mutate(form.id!)}
                >
                  <Trash2 size={13} /> حذف التقييم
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

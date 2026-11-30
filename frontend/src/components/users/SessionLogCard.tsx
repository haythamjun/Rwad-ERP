'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ClipboardList, Save, Printer } from 'lucide-react';
import { scheduleApi, siteSettingsApi } from '@/lib/api';
import { mediaUrl, cn } from '@/lib/utils';
import { useUnsavedChanges, UNSAVED_MESSAGE } from '@/lib/useUnsavedChanges';
import { esc } from '@/lib/printQuarterlyPlan';
import { DEPARTMENTS, SESSION_LOG_CELLS, SESSION_TYPES, SCHEDULE_SHIFTS } from '@/types';
import type { BusShiftType, SessionLogCell, SessionLogResponse, SessionLogRow, SessionType, SiteSettings } from '@/types';

interface Props {
  specialistId: number;
  specialistName: string;
  department: string;
}

const SHIFT_TITLE: Record<BusShiftType, string> = { morning: 'الصباحية', evening: 'المسائية' };
const typeOf = (t: SessionType) => SESSION_TYPES.find(x => x.value === t)!;
/** 2026-09-07 → «7-9» مثل الورقة */
const dm = (iso: string) => { const [, m, d] = iso.split('-'); return `${Number(d)}-${Number(m)}`; };
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const countOf = (cells: (SessionLogCell | null)[]) =>
  cells.filter(c => c && typeOf(c.type).counted).length;

// سجل الجلسات — يُعبّأ بعد كل جلسة: اختر التاريخ والنوع ثم اضغط خانة المستفيد
export default function SessionLogCard({ specialistId, specialistName, department }: Props) {
  const queryClient = useQueryClient();
  const deptLabel = DEPARTMENTS.find(d => d.value === department)?.label || '';

  // '' = الفصل الحالي (يحدده الخادم بتاريخ اليوم)، 'none' = بدون فصل، أو رقم فصل سابق (أرشيف)
  const [termParam, setTermParam] = useState('');
  const { data: resp, isLoading, isError } = useQuery<SessionLogResponse>({
    queryKey: ['session-log', specialistId, department, termParam],
    queryFn:  () => scheduleApi.sessionLog(specialistId, department, termParam).then(r => r.data),
  });
  const data = resp?.rows;
  const termValue = resp ? (resp.term === null ? 'none' : String(resp.term)) : '';
  const { data: settings } = useQuery<SiteSettings>({
    queryKey: ['site-settings'],
    queryFn:  () => siteSettingsApi.get().then(r => r.data),
  });
  const termName = useMemo(
    () => resp?.terms.find(t => t.id === resp.term)?.name || '',
    [resp],
  );
  const currentTermId = useMemo(() => {
    const t = todayIso();
    return resp?.terms.find(x => x.start_date <= t && t <= x.end_date)?.id ?? null;
  }, [resp]);

  const [rows, setRows] = useState<SessionLogRow[]>([]);
  const [changed, setChanged] = useState<Set<number>>(new Set());
  useEffect(() => { if (data) { setRows(data); setChanged(new Set()); } }, [data]);
  const dirty = changed.size > 0;
  useUnsavedChanges(dirty);

  const [shift, setShift] = useState<BusShiftType>('morning');
  const [brush, setBrush] = useState<SessionType>('basic');
  const [date, setDate] = useState(todayIso());

  // افتح الفترة اللي فيها مستفيدين
  useEffect(() => {
    if (data?.length && !data.some(r => r.study_shift === 'morning')) setShift('evening');
  }, [data]);

  const visible = rows.filter(r => r.study_shift === shift);
  const countIn = (s: BusShiftType) => rows.filter(r => r.study_shift === s).length;

  const update = (studentId: number, fn: (r: SessionLogRow) => SessionLogRow) => {
    setRows(rs => rs.map(r => (r.student === studentId ? fn(r) : r)));
    setChanged(c => new Set(c).add(studentId));
  };

  const hit = (row: SessionLogRow, i: number) => {
    if (!date) { toast.error('اختر تاريخ الجلسة أولًا'); return; }
    const cur = row.cells[i];
    // نفس النوع ونفس التاريخ = مسح الخانة
    const next = cur && cur.type === brush && cur.date === date ? null : { date, type: brush };
    update(row.student, r => ({ ...r, cells: r.cells.map((c, k) => (k === i ? next : c)) }));
  };

  // خانة اليوم التالية المتاحة لكل مستفيد — لتعبئة سريعة بضغطة على الاسم
  const fillNext = (row: SessionLogRow) => {
    if (!date) return;
    if (row.cells.some(c => c?.date === date)) { toast(`${row.student_name}: مسجّل له جلسة بتاريخ ${dm(date)}`); return; }
    const i = row.cells.findIndex(c => !c);
    if (i < 0) { toast.error('امتلأت خانات هذا المستفيد (36)'); return; }
    hit(row, i);
  };

  const saveMutation = useMutation({
    mutationFn: () => scheduleApi.saveSessionLog(specialistId, {
      department,
      term: termValue,
      rows: rows.filter(r => changed.has(r.student)).map(r => ({ student: r.student, cells: r.cells, note: r.note })),
    }),
    onSuccess: (r) => {
      queryClient.setQueryData(['session-log', specialistId, department, termParam], r.data);
      toast.success('تم حفظ سجل الجلسات');
    },
    onError: () => toast.error('حدث خطأ أثناء الحفظ'),
  });

  const print = () => {
    const win = window.open('', '_blank', 'width=1200,height=800');
    if (!win) { toast.error('يرجى السماح بفتح النوافذ المنبثقة في المتصفح'); return; }
    const head = Array.from({ length: SESSION_LOG_CELLS }, (_, i) => `<th>${i + 1}</th>`).join('');
    const body = visible.map((r, n) => `<tr><td>${n + 1}</td><td class="name">${esc(r.student_name)}</td>${
      r.cells.map(c => (c
        ? `<td class="c" style="background:${typeOf(c.type).bg};color:${typeOf(c.type).fg}">${dm(c.date)}</td>`
        : '<td class="c"></td>')).join('')
    }<td><b>${countOf(r.cells)}</b></td><td class="note">${esc(r.note)}</td></tr>`).join('');
    const legend = SESSION_TYPES.map(t => `<span><i style="background:${t.bg};border-color:${t.fg}"></i>${t.label}</span>`).join('');
    win.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<title>${esc(`سجل الجلسات — ${specialistName}`)}</title>
<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;700;800&display=swap" rel="stylesheet">
<style>
  @page{size:A4 landscape;margin:8mm}
  *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  body{font-family:'Tajawal',sans-serif;margin:0;color:#111}
  .top{display:flex;align-items:center;gap:10px}.top img{height:44px}.top strong{color:#1E3A5F}
  h1{text-align:center;font-size:15px;color:#1E3A5F;margin:4px 0 8px}
  table{width:100%;border-collapse:collapse;table-layout:fixed}
  th,td{border:1px solid #555;text-align:center;font-size:8.5px;padding:2px 1px;height:22px}
  th{background:#e0ecf8}
  td.name{text-align:right;padding-right:4px;font-size:10px;font-weight:700;white-space:nowrap;overflow:hidden}
  td.c{direction:ltr;font-weight:700}
  td.note{text-align:right;font-size:9px}
  .legend{display:flex;flex-wrap:wrap;gap:14px;margin-top:8px;font-size:10px;align-items:center}
  .legend i{display:inline-block;width:12px;height:12px;border:1px solid;border-radius:3px;margin-left:4px;vertical-align:middle}
  .sign{display:flex;justify-content:space-between;margin-top:18px;font-weight:700;font-size:12px}
</style></head><body>
<div class="top">${settings?.logo ? `<img src="${esc(mediaUrl(settings.logo) || '')}" alt="">` : ''}<strong>${esc(settings?.center_name_ar || 'مركز رواد التأهيل')}</strong></div>
<h1>سجل الجلسات — قسم ${esc(deptLabel)} — الفترة ${SHIFT_TITLE[shift]}${termName ? ` — ${esc(termName)}` : ''}</h1>
<table>
  <colgroup><col style="width:18px"><col style="width:110px">${'<col>'.repeat(SESSION_LOG_CELLS)}<col style="width:30px"><col style="width:120px"></colgroup>
  <thead><tr><th>م</th><th>اسم الطالب</th>${head}<th>عدد الجلسات</th><th>الملاحظات</th></tr></thead>
  <tbody>${body || `<tr><td colspan="${SESSION_LOG_CELLS + 4}">لا يوجد مستفيدون في هذه الفترة</td></tr>`}</tbody>
</table>
<div class="legend"><b>عدد الجلسات = الأساسية + التعويضية + عن بُعد</b>${legend}</div>
<div class="sign"><span>أخصائي/ة ${esc(deptLabel)}: ${esc(specialistName)}</span><span>المشرفة التربوية: ...............................</span></div>
</body></html>`);
    win.document.close();
    setTimeout(() => { win.focus(); win.print(); }, 700);
  };

  const switchShift = (s: BusShiftType) => { if (s !== shift) setShift(s); };
  const switchTerm = (v: string) => {
    if (v === termValue || (dirty && !window.confirm(UNSAVED_MESSAGE))) return;
    setTermParam(v);
  };
  const isArchive = !!resp && resp.term !== null && resp.term !== currentTermId;

  return (
    <div className="card space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ClipboardList size={18} className="text-primary-600" />
            <h3 className="section-title mb-0">سجل الجلسات</h3>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            اختر التاريخ ونوع الجلسة، ثم اضغط خانة المستفيد — أو اضغط اسمه لتعبئة أول خانة فاضية. الضغط على خانة بنفس النوع والتاريخ يمسحها.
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
          <div className="inline-flex rounded-lg border border-gray-200 overflow-hidden" role="group" aria-label="الفترة">
            {SCHEDULE_SHIFTS.map(s => (
              <button key={s.value} type="button" aria-pressed={shift === s.value} onClick={() => switchShift(s.value)}
                className={cn('px-3 py-1.5 text-sm font-medium', shift === s.value ? 'bg-primary-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-50')}>
                {s.label} <span className="text-xs opacity-75">({countIn(s.value)})</span>
              </button>
            ))}
          </div>
          <button className="btn-secondary py-1.5 px-3 text-xs" onClick={print}>
            <Printer size={13} /> طباعة / PDF
          </button>
          <button className="btn-primary py-1.5 px-3 text-xs" disabled={!dirty || saveMutation.isPending}
            onClick={() => saveMutation.mutate()}>
            <Save size={13} /> {saveMutation.isPending ? 'جارٍ الحفظ...' : 'حفظ'}
          </button>
        </div>
      </div>

      {resp && resp.term === null && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          لا يوجد فصل دراسي يشمل تاريخ اليوم — السجل يُحفظ «بدون فصل». أضف الفصول من الإعدادات ← الفصول الدراسية ليبدأ سجل جديد مع كل فصل.
        </p>
      )}
      {isArchive && (
        <p className="text-xs text-gray-700 bg-gray-100 border border-gray-200 rounded-lg px-3 py-2">
          تعرض سجل فصل سابق ({termName}) — أرشيف.
        </p>
      )}

      <div className="flex items-center gap-3 flex-wrap bg-gray-50 rounded-xl p-3">
        <label className="text-sm font-bold text-gray-700" htmlFor="session-date">تاريخ الجلسة:</label>
        <input id="session-date" type="date" dir="ltr" className="form-input w-auto py-1.5" value={date}
          onChange={(e) => setDate(e.target.value)} />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="نوع الجلسة">
          {SESSION_TYPES.map(t => (
            <button key={t.value} type="button" aria-pressed={brush === t.value} onClick={() => setBrush(t.value)}
              className={cn('px-3 py-1.5 rounded-lg text-xs font-bold border-2 transition', brush === t.value ? 'shadow-sm scale-105' : 'border-transparent opacity-70 hover:opacity-100')}
              style={{ background: t.bg, color: t.fg, borderColor: brush === t.value ? t.fg : 'transparent' }}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin w-6 h-6 border-4 border-primary-600 border-t-transparent rounded-full" />
        </div>
      ) : isError ? (
        <p className="text-sm text-gray-400 text-center py-6">تعذّر تحميل سجل الجلسات</p>
      ) : visible.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8 border-2 border-dashed border-gray-200 rounded-xl">
          لا يوجد مستفيدون في الفترة {SHIFT_TITLE[shift]}
        </p>
      ) : (
        <>
          <p className="text-center font-bold text-[#1E3A5F] text-sm">
            قسم {deptLabel} — الفترة {SHIFT_TITLE[shift]}{termName && ` — ${termName}`}
          </p>
          <div className="overflow-x-auto border border-gray-300 rounded-lg">
            <table className="border-collapse text-xs">
              <thead>
                <tr className="bg-[#e0ecf8] text-[#1E3A5F]">
                  <th className="border border-gray-300 px-1 sticky right-0 bg-[#e0ecf8] z-10 w-7">م</th>
                  <th className="border border-gray-300 px-2 sticky right-7 bg-[#e0ecf8] z-10 min-w-[140px] text-right">اسم الطالب</th>
                  {Array.from({ length: SESSION_LOG_CELLS }, (_, i) => (
                    <th key={i} className="border border-gray-300 w-9 min-w-[36px] py-1.5">{i + 1}</th>
                  ))}
                  <th className="border border-gray-300 px-1 min-w-[48px]">عدد الجلسات</th>
                  <th className="border border-gray-300 px-2 min-w-[180px]">الملاحظات</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r, n) => (
                  <tr key={r.student}>
                    <td className="border border-gray-300 text-center sticky right-0 bg-white z-10">{n + 1}</td>
                    <td className="border border-gray-300 sticky right-7 bg-white z-10 p-0">
                      <button type="button" onClick={() => fillNext(r)} title="تعبئة أول خانة فاضية بالتاريخ والنوع المختارين"
                        className="w-full text-right px-2 py-1.5 font-semibold text-gray-800 hover:bg-primary-50 truncate max-w-[180px]">
                        {r.student_name}
                      </button>
                    </td>
                    {r.cells.map((c, i) => (
                      <td key={i} className="border border-gray-300 p-0">
                        <button type="button" onClick={() => hit(r, i)}
                          aria-label={`${r.student_name} — جلسة ${i + 1}${c ? ` — ${typeOf(c.type).label} ${dm(c.date)}` : ''}`}
                          title={c ? `${typeOf(c.type).label} — ${c.date}` : undefined}
                          className="w-9 h-8 text-[10px] font-bold hover:ring-2 hover:ring-inset hover:ring-primary-400"
                          style={c ? { background: typeOf(c.type).bg, color: typeOf(c.type).fg, direction: 'ltr' } : undefined}>
                          {c ? dm(c.date) : ''}
                        </button>
                      </td>
                    ))}
                    <td className="border border-gray-300 text-center font-bold text-sm">{countOf(r.cells)}</td>
                    <td className="border border-gray-300 p-0">
                      <input className="w-full px-2 py-1.5 bg-transparent focus:outline-none focus:bg-primary-50" maxLength={500}
                        aria-label={`ملاحظات ${r.student_name}`} value={r.note}
                        onChange={(e) => update(r.student, x => ({ ...x, note: e.target.value }))} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-gray-600">
            <b>عدد الجلسات = الأساسية + التعويضية + عن بُعد</b>
            {SESSION_TYPES.map(t => (
              <span key={t.value} className="inline-flex items-center gap-1">
                <i className="inline-block w-3 h-3 rounded border" style={{ background: t.bg, borderColor: t.fg }} />{t.label}
              </span>
            ))}
          </div>
        </>
      )}
      {dirty && <p className="text-xs text-amber-700">فيه تعديلات لم تُحفظ ({changed.size} مستفيد).</p>}
    </div>
  );
}


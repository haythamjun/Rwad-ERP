'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { CalendarClock, Save, Printer, Wand2 } from 'lucide-react';
import { scheduleApi, studentsApi } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import { useUnsavedChanges } from '@/lib/useUnsavedChanges';
import { SCHEDULE_DAYS, SCHEDULE_SHIFTS, shiftRows } from '@/types';
import type {
  BusShiftType, PaginatedResponse, ScheduleRow, ScheduleSheetShifts, ScheduleSlot,
  SpecialistScheduleSheet, Student,
} from '@/types';

interface Props {
  specialistId: number;
  specialistName: string;
  department: string;
  departmentLabel: string;
  isOwn: boolean;
}

const SHIFT_OPTIONS: { value: ScheduleSheetShifts; label: string }[] = [
  { value: 'morning', label: 'صباحي' },
  { value: 'evening', label: 'مسائي' },
  { value: 'both',    label: 'الفترتان' },
];
const SHIFT_TITLE: Record<BusShiftType, string> = { morning: 'الفترة الصباحية', evening: 'الفترة المسائية' };
const SEAT_STATUSES = ['active', 'pending'];
const CELL_MAX = 100;

const cellKey = (day: string, start: string) => `${day}|${start.slice(0, 5)}`;

/** أعمدة الجدول الورقي: 4 جلسات | بريك | 4 جلسات | أعمال مكتبية */
function shiftLayout(shift: BusShiftType) {
  const rows = shiftRows(shift);
  const breakIdx = rows.findIndex(r => r.kind === 'break');
  return {
    first:  rows.slice(0, breakIdx).filter(r => r.kind === 'session'),
    brk:    rows[breakIdx],
    second: rows.slice(breakIdx + 1).filter(r => r.kind === 'session'),
    office: rows.find(r => r.kind === 'office') as ScheduleRow,
  };
}

const timeParts = (row: ScheduleRow) => row.label.split('–').map(s => s.trim());

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// «جدولي» — بشكل النموذج الورقي: الأخصائي يكتب في خانات الجلسات، والبريك والأعمال المكتبية ثابتة
export default function SpecialistScheduleCard({ specialistId, specialistName, department, departmentLabel, isOwn }: Props) {
  const queryClient = useQueryClient();

  const { data: sheet, isLoading, isError } = useQuery<SpecialistScheduleSheet>({
    queryKey: ['schedule-sheet', specialistId],
    queryFn:  () => scheduleApi.sheet(specialistId).then(r => r.data),
  });

  // حصص الطلاب المسندة له (الطريقة القديمة) — لتعبئة الجدول أول مرة
  const { data: slots = [] } = useQuery<ScheduleSlot[]>({
    queryKey: ['schedule', 'specialist', specialistId],
    queryFn:  () => scheduleApi.specialist(specialistId).then(r => r.data),
  });

  // نفس استعلام بطاقة «مستفيديّ» — لعدد الأطفال في كل فترة
  const { data: caseload } = useQuery<PaginatedResponse<Student>>({
    queryKey: ['students', 'caseload', String(specialistId), department],
    queryFn:  () => studentsApi.list({ specialist: specialistId, department, page_size: 1000 }).then(r => r.data),
    retry: false,
  });
  const kidsIn = (shift: BusShiftType) =>
    (caseload?.results || []).filter(s => (s.study_shift || 'morning') === shift && SEAT_STATUSES.includes(s.status)).length;

  const [shifts, setShifts] = useState<ScheduleSheetShifts>('morning');
  const [cells, setCells] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!sheet) return;
    setShifts(sheet.shifts);
    setCells(sheet.cells || {});
    setDirty(false);
  }, [sheet]);

  useUnsavedChanges(dirty);

  const shown: BusShiftType[] = shifts === 'both' ? ['morning', 'evening'] : [shifts];

  const setCell = (key: string, value: string) => {
    setCells(c => ({ ...c, [key]: value.slice(0, CELL_MAX) }));
    setDirty(true);
  };

  // اقتراح من جداول الطلاب: أسماء الطلاب في كل خانة فاضية
  const suggestions = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const s of slots) {
      const k = cellKey(s.day, s.start_time);
      if (!map[k]) map[k] = [];
      if (!map[k].includes(s.student_name)) map[k].push(s.student_name);
    }
    return map;
  }, [slots]);
  const fillable = Object.keys(suggestions).filter(k => !cells[k]?.trim());

  const fillFromStudents = () => {
    setCells(c => {
      const next = { ...c };
      for (const k of fillable) next[k] = suggestions[k].join('، ').slice(0, CELL_MAX);
      return next;
    });
    // اعرض الفترة اللي فيها الحصص
    const hasEvening = fillable.some(k => SCHEDULE_SHIFTS[1].rows.some(r => k.endsWith(r.start.slice(0, 5))));
    const hasMorning = fillable.some(k => SCHEDULE_SHIFTS[0].rows.some(r => k.endsWith(r.start.slice(0, 5))));
    if (hasMorning && hasEvening) setShifts('both');
    else if (hasEvening && shifts === 'morning') setShifts('evening');
    setDirty(true);
    toast.success(`تمت تعبئة ${fillable.length} خانة — راجعها ثم احفظ`);
  };

  const saveMutation = useMutation({
    mutationFn: () => scheduleApi.saveSheet(specialistId, { shifts, cells }),
    onSuccess:  (r) => {
      queryClient.setQueryData(['schedule-sheet', specialistId], r.data);
      setDirty(false);
      toast.success('تم حفظ الجدول');
    },
    onError: (e) => toast.error(
      (e as { response?: { data?: { error?: string } } })?.response?.data?.error || 'حدث خطأ أثناء الحفظ',
    ),
  });

  const title = (shift: BusShiftType) =>
    `الجدول اليومي لجلسات قسم ${departmentLabel}${sheet?.term_name ? ` — ${sheet.term_name}` : ''} (${SHIFT_TITLE[shift]})`;

  const print = () => {
    const w = window.open('', '_blank');
    if (!w) { toast.error('اسمح بالنوافذ المنبثقة للطباعة'); return; }
    const head = (r: ScheduleRow) => { const [a, b] = timeParts(r); return `<th>${a}<br>${b}</th>`; };
    const body = shown.map(shift => {
      const L = shiftLayout(shift);
      const rows = SCHEDULE_DAYS.map((d, i) => {
        const td = (r: ScheduleRow) => `<td>${escapeHtml(cells[cellKey(d.value, r.start)] || '')}</td>`;
        return `<tr><th class="day">${d.label}</th>${L.first.map(td).join('')}`
          + (i === 0 ? `<td class="tall" rowspan="${SCHEDULE_DAYS.length}">بريك</td>` : '')
          + L.second.map(td).join('')
          + (i === 0 ? `<td class="tall" rowspan="${SCHEDULE_DAYS.length}">أعمال مكتبية</td>` : '')
          + '</tr>';
      }).join('');
      return `<section><h2>${escapeHtml(title(shift))}</h2>
        <table><thead><tr><th>الوقت / اليوم</th>${L.first.map(head).join('')}${head(L.brk)}${L.second.map(head).join('')}${head(L.office)}</tr></thead>
        <tbody>${rows}</tbody></table>
        <div class="foot"><span>أخصائي ${escapeHtml(departmentLabel)}: ${escapeHtml(specialistName)}</span>
        <span>عدد الأطفال: ${kidsIn(shift)}</span><span>مدة الجلسة: 30 دقيقة</span></div></section>`;
    }).join('');
    w.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${escapeHtml(`جدول ${specialistName}`)}</title>
      <link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;700;800&display=swap" rel="stylesheet">
      <style>
        @page{size:A4 landscape;margin:12mm}
        body{font-family:'Tajawal',sans-serif;color:#111;margin:0}
        section{page-break-after:always}section:last-child{page-break-after:auto}
        h2{text-align:center;color:#1E3A5F;font-size:17px;margin:0 0 12px}
        table{width:100%;border-collapse:collapse;table-layout:fixed}
        th,td{border:1px solid #555;text-align:center;font-size:12px;padding:4px;height:46px;word-wrap:break-word}
        thead th{background:#e0ecf8;color:#1E3A5F;font-weight:800}
        th.day{background:#f5f5f5;width:80px}
        td.tall{background:#f0f0f0;font-weight:800;font-size:15px;writing-mode:vertical-rl;width:44px}
        .foot{display:flex;gap:48px;margin-top:14px;font-weight:700;font-size:14px}
      </style></head><body>${body}
      <script>window.addEventListener('load',function(){(document.fonts?document.fonts.ready:Promise.resolve()).then(function(){window.focus();window.print();});});</script>
      </body></html>`);
    w.document.close();
  };

  return (
    <div className="card space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <CalendarClock size={18} className="text-primary-600" />
          <h3 className="section-title mb-0">{isOwn ? 'جدولي' : 'جدول المختص'}</h3>
          {sheet?.updated_at && (
            <span className="text-xs text-gray-400">
              آخر حفظ {formatDateTime(sheet.updated_at)}{sheet.updated_by_name && ` — ${sheet.updated_by_name}`}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium text-gray-600">فترات العمل:</span>
          <div className="inline-flex rounded-lg border border-gray-200 overflow-hidden" role="group" aria-label="فترات العمل">
            {SHIFT_OPTIONS.map(o => (
              <button
                key={o.value}
                type="button"
                aria-pressed={shifts === o.value}
                onClick={() => { setShifts(o.value); setDirty(true); }}
                className={`px-3 py-1.5 text-sm font-medium ${shifts === o.value ? 'bg-primary-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}
              >
                {o.label}
              </button>
            ))}
          </div>
          {fillable.length > 0 && (
            <button className="btn-secondary py-1.5 px-3 text-xs" onClick={fillFromStudents} title="تعبئة الخانات الفاضية بأسماء الطلاب من جداولهم">
              <Wand2 size={13} /> تعبئة من جداول الطلاب ({fillable.length})
            </button>
          )}
          <button className="btn-secondary py-1.5 px-3 text-xs" onClick={print}>
            <Printer size={13} /> طباعة / PDF
          </button>
          <button
            className="btn-primary py-1.5 px-3 text-xs"
            onClick={() => saveMutation.mutate()}
            disabled={!dirty || saveMutation.isPending}
          >
            <Save size={13} /> {saveMutation.isPending ? 'جارٍ الحفظ...' : 'حفظ'}
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin w-6 h-6 border-4 border-primary-600 border-t-transparent rounded-full" />
        </div>
      ) : isError ? (
        <p className="text-sm text-gray-400 text-center py-6">تعذّر تحميل الجدول</p>
      ) : (
        <>
          <p className="text-xs text-gray-500">اكتب اسم المستفيد في خانة الجلسة. البريك والأعمال المكتبية ثابتة في هيكل الجدول.</p>
          {shown.map(shift => {
            const L = shiftLayout(shift);
            const head = (r: ScheduleRow, extra = '') => {
              const [a, b] = timeParts(r);
              return (
                <th key={r.start} className={`border border-gray-400 bg-[#e0ecf8] text-[#1E3A5F] font-extrabold text-xs py-2 ${extra}`} dir="ltr">
                  {a}<br />{b}
                </th>
              );
            };
            const input = (day: string, r: ScheduleRow, dayLabel: string) => {
              const k = cellKey(day, r.start);
              return (
                <td key={k} className="border border-gray-400 p-0 h-12">
                  <input
                    className="w-full h-full min-w-0 bg-transparent text-center text-[13px] px-1 focus:outline-none focus:bg-primary-50 focus:ring-2 focus:ring-inset focus:ring-primary-500"
                    aria-label={`${dayLabel} — ${r.label}`}
                    value={cells[k] || ''}
                    maxLength={CELL_MAX}
                    onChange={(e) => setCell(k, e.target.value)}
                  />
                </td>
              );
            };
            return (
              <section key={shift} className="space-y-3">
                <h4 className="text-center font-extrabold text-[#1E3A5F]">{title(shift)}</h4>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1000px] border-collapse table-fixed">
                    <thead>
                      <tr>
                        <th className="border border-gray-400 bg-[#e0ecf8] text-[#1E3A5F] font-extrabold text-xs w-24">الوقت / اليوم</th>
                        {L.first.map(r => head(r))}
                        {head(L.brk, 'w-14')}
                        {L.second.map(r => head(r))}
                        {head(L.office, 'w-14')}
                      </tr>
                    </thead>
                    <tbody>
                      {SCHEDULE_DAYS.map((d, i) => (
                        <tr key={d.value}>
                          <th className="border border-gray-400 bg-gray-50 font-bold text-sm">{d.label}</th>
                          {L.first.map(r => input(d.value, r, d.label))}
                          {i === 0 && (
                            <td rowSpan={SCHEDULE_DAYS.length} className="border border-gray-400 bg-gray-100 text-center font-extrabold text-gray-600 [writing-mode:vertical-rl]">
                              بريك
                            </td>
                          )}
                          {L.second.map(r => input(d.value, r, d.label))}
                          {i === 0 && (
                            <td rowSpan={SCHEDULE_DAYS.length} className="border border-gray-400 bg-gray-100 text-center font-extrabold text-gray-600 [writing-mode:vertical-rl]">
                              أعمال مكتبية
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex flex-wrap gap-x-10 gap-y-1 text-sm font-bold text-gray-700">
                  <span>أخصائي {departmentLabel}: {specialistName}</span>
                  <span>عدد الأطفال: {kidsIn(shift)}</span>
                  <span>مدة الجلسة: 30 دقيقة</span>
                </div>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}

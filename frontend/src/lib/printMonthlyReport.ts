import { DEPARTMENTS, MONTHLY_REPORT_RATINGS } from '@/types';
import type { SpecialistMonthlyReportRow } from '@/types';
import { esc, dmy, forDept } from './printQuarterlyPlan';

const ORDINALS = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر'];
/** 1 → «الأول» … وبعد العاشر رقم بين قوسين */
export const reportOrdinal = (n: number) => ORDINALS[n - 1] || `(${n})`;

export const DEFAULT_RECOMMENDATION =
  'ينصحكم المختصون بمتابعة تدريب طفلكم ما أمكن للمحافظة على مستواه الحالي مع أهمية دمجه اجتماعيًا.';

interface Options {
  number: number;
  department: string;
  studentName: string;
  startDate: string;
  endDate: string;
  rows: SpecialistMonthlyReportRow[];
  recommendations: string;
  centerName: string;
  logoUrl?: string | null;
}

/** التقرير الشهري بشكل النموذج الورقي: بيانات الطفل + مفتاح التقييم + جدول المجال | م | الهدف | التقييم */
export function buildMonthlyReportHTML(o: Options): string {
  const deptLabel = DEPARTMENTS.find(d => d.value === o.department)?.label;
  const specialistTitle = deptLabel ? `أخصائي/ة ${deptLabel}` : 'الأخصائي/ة';
  const rows = o.rows.filter(r => r.domain.trim() || r.goal.trim());

  const same = (a: SpecialistMonthlyReportRow, b: SpecialistMonthlyReportRow) =>
    !!a.domain.trim() && a.domain.trim() === b.domain.trim();
  const body = rows.map((r, i) => {
    let span = 1;
    while (i + span < rows.length && same(r, rows[i + span])) span++;
    const domainCell = i > 0 && same(rows[i - 1], r) ? '' : `<td class="domain" rowspan="${span}">${esc(r.domain)}</td>`;
    return `<tr>${domainCell}<td class="num">${i + 1}</td><td class="goal">${esc(r.goal)}</td>`
      + `<td class="rate">${r.rating ? `(${r.rating})` : ''}</td></tr>`;
  }).join('');

  const legend = MONTHLY_REPORT_RATINGS.map(x => `<span><b>(${x.value})</b> ${x.label}</span>`).join('');

  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<title>${esc(`التقرير الشهري ${reportOrdinal(o.number)} — ${o.studentName}`)}</title>
<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;700;800&display=swap" rel="stylesheet">
<style>
  @page{size:A4;margin:14mm}
  *{box-sizing:border-box}
  body{font-family:'Tajawal',sans-serif;color:#111;margin:0;font-size:13px}
  .top{display:flex;align-items:center;gap:10px;margin-bottom:10px}
  .top img{height:56px}
  .top strong{font-size:16px;color:#1E3A5F}
  h1{text-align:center;font-size:19px;color:#1E3A5F;margin:4px 0 14px}
  ul.info{list-style:none;padding:0;margin:0 0 12px;display:flex;flex-wrap:wrap;gap:6px 40px;font-size:14px}
  ul.info b{font-weight:800}
  .legend{display:flex;gap:28px;justify-content:center;border:1px solid #555;padding:7px;margin-bottom:12px;font-size:13px}
  table{width:100%;border-collapse:collapse;table-layout:fixed}
  th,td{border:1px solid #555;padding:7px 8px;vertical-align:middle}
  th{background:#f2dcdb;font-weight:800;text-align:center}
  .domain{text-align:center;font-weight:800;background:#f2dcdb}
  .num,.rate{text-align:center;font-weight:700}
  .goal{white-space:pre-wrap}
  tr{page-break-inside:avoid}
  .rec{margin-top:14px;border:1px solid #555;padding:10px;min-height:70px;white-space:pre-wrap}
  .rec b{display:block;margin-bottom:4px}
  .sign{display:flex;justify-content:space-between;margin-top:40px;font-weight:700}
</style></head><body>
  <div class="top">
    ${o.logoUrl ? `<img src="${esc(o.logoUrl)}" alt="">` : ''}
    <strong>${esc(o.centerName)}</strong>
  </div>
  <h1>التقرير الشهري ${reportOrdinal(o.number)}${deptLabel ? ` ${esc(forDept(deptLabel))}` : ''}</h1>

  <ul class="info">
    <li><b>اسم الطفل:</b> ${esc(o.studentName)}</li>
    <li><b>تاريخ بدء الخطة:</b> ${dmy(o.startDate)}</li>
    <li><b>تاريخ انتهاء الخطة:</b> ${dmy(o.endDate)}</li>
  </ul>

  <div class="legend">${legend}</div>

  <table>
    <colgroup><col style="width:20%"><col style="width:40px"><col><col style="width:70px"></colgroup>
    <thead><tr><th>المجال</th><th>م</th><th>الهدف</th><th>التقييم</th></tr></thead>
    <tbody>${body || '<tr><td colspan="4" style="text-align:center;color:#888">لا توجد أهداف</td></tr>'}</tbody>
  </table>

  <div class="rec"><b>التوصيات:</b>${esc(o.recommendations)}</div>

  <div class="sign">
    <span>${esc(specialistTitle)}: ...............................</span>
    <span>المشرفة التربوية: ...............................</span>
  </div>
</body></html>`;
}

import { DEPARTMENTS } from '@/types';
import type { SpecialistMonthlyPlanRow } from '@/types';
import { esc, dmy, forDept } from './printQuarterlyPlan';

export const toArabicDigits = (n: number | string) =>
  String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);

interface Options {
  number: number;
  department: string;
  studentName: string;
  specialistName: string;
  startDate: string;
  endDate: string;
  rows: SpecialistMonthlyPlanRow[];
  centerName: string;
  logoUrl?: string | null;
}

/** الخطة الشهرية للأخصائي بشكل النموذج الورقي: المجال | م | الأهداف + التواقيع */
export function buildMonthlyPlanHTML(o: Options): string {
  const deptLabel = DEPARTMENTS.find(d => d.value === o.department)?.label;
  const specialistTitle = deptLabel ? `أخصائي/ة ${deptLabel}` : 'الأخصائي/ة';
  const rows = o.rows.filter(r => r.domain.trim() || r.goal.trim());

  // المجال يمتد على صفوفه المتتالية، والترقيم متسلسل على كامل الخطة
  const body = rows.map((r, i) => {
    const sameAsPrev = i > 0 && rows[i - 1].domain.trim() === r.domain.trim();
    let span = 1;
    while (i + span < rows.length && rows[i + span].domain.trim() === r.domain.trim()) span++;
    const domainCell = sameAsPrev ? '' : `<td class="domain" rowspan="${span}">${esc(r.domain)}</td>`;
    return `<tr>${domainCell}<td class="num">${i + 1}</td><td>${esc(r.goal)}</td></tr>`;
  }).join('');

  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<title>${esc(`الخطة الشهرية (${o.number}) — ${o.studentName}`)}</title>
<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;700;800&display=swap" rel="stylesheet">
<style>
  @page{size:A4;margin:14mm}
  *{box-sizing:border-box}
  body{font-family:'Tajawal',sans-serif;color:#111;margin:0;font-size:13px}
  .top{display:flex;align-items:center;gap:10px;margin-bottom:12px}
  .top img{height:56px}
  .top strong{font-size:16px;color:#1E3A5F}
  table{width:100%;border-collapse:collapse}
  th,td{border:1px solid #555;padding:7px 8px;vertical-align:middle}
  .info{table-layout:fixed}
  .info caption{caption-side:top;background:#e0ecf8;color:#1E3A5F;font-weight:800;font-size:16px;border:1px solid #555;border-bottom:0;padding:8px}
  .info .lbl{background:#f5f5f5;font-weight:700}
  h2{font-size:14px;margin:18px 0 8px}
  .goals th{background:#e0ecf8;color:#1E3A5F;font-weight:800;text-align:center}
  .goals .domain{width:22%;text-align:center;font-weight:800;background:#fafafa}
  .goals .num{width:36px;text-align:center;font-weight:700}
  .goals tr{page-break-inside:avoid}
  .sign{display:flex;justify-content:space-between;margin-top:40px;font-weight:700}
</style></head><body>
  <div class="top">
    ${o.logoUrl ? `<img src="${esc(o.logoUrl)}" alt="">` : ''}
    <strong>${esc(o.centerName)}</strong>
  </div>

  <table class="info">
    <caption>الخطة الشهرية (${toArabicDigits(o.number)})${deptLabel ? ` ${esc(forDept(deptLabel))}` : ''}</caption>
    <colgroup><col style="width:18%"><col style="width:32%"><col style="width:18%"><col style="width:32%"></colgroup>
    <tr><td class="lbl">اسم الطالب/ـة</td><td>${esc(o.studentName)}</td>
        <td class="lbl">من تاريخ — حتى</td><td>من ${dmy(o.startDate)} إلى ${dmy(o.endDate)}</td></tr>
    <tr><td class="lbl">${esc(specialistTitle)}</td><td colspan="3">${esc(o.specialistName)}</td></tr>
  </table>

  <h2>الأهداف المرجو تحقيقها من خلال الخطة العلاجية:</h2>
  <table class="goals">
    <thead><tr><th>المجال</th><th>م</th><th>الأهداف</th></tr></thead>
    <tbody>${body || '<tr><td colspan="3" style="text-align:center;color:#888">لا توجد أهداف</td></tr>'}</tbody>
  </table>

  <div class="sign">
    <span>${esc(specialistTitle)}: ...............................</span>
    <span>المشرفة التربوية: ...............................</span>
  </div>
</body></html>`;
}

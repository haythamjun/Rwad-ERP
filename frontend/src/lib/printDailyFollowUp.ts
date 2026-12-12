import { esc, dmy } from './printQuarterlyPlan';

export interface FollowUpPrintRow {
  date: string;
  treatment: string;
  response: string;
}

interface Options {
  studentName: string;
  departmentLabel: string;
  termName: string;
  specialistName: string;
  rows: FollowUpPrintRow[];
  centerName: string;
  logoUrl?: string | null;
}

const ROWS_PER_PAGE = 20;
const box = (on: boolean) => `<span class="bx">${on ? '☑' : '☐'}</span>`;

/** نموذج المتابعة اليومية بشكل الورقة: Date | Treatment/exercises | Response | No response — 20 صفًا لكل صفحة */
export function buildDailyFollowUpHTML(o: Options): string {
  const pages: FollowUpPrintRow[][] = [];
  for (let i = 0; i < Math.max(o.rows.length, 1); i += ROWS_PER_PAGE) pages.push(o.rows.slice(i, i + ROWS_PER_PAGE));

  const page = (rows: FollowUpPrintRow[], n: number) => {
    const filled = rows.map(r => `<tr>
      <td class="d">${dmy(r.date)}</td>
      <td class="t" dir="auto">${esc(r.treatment)}</td>
      <td class="c">${box(r.response === 'response')}</td>
      <td class="c">${box(r.response === 'no_response')}</td></tr>`);
    while (filled.length < ROWS_PER_PAGE) filled.push(`<tr><td></td><td></td><td class="c">${box(false)}</td><td class="c">${box(false)}</td></tr>`);
    return `<div class="page${n ? ' brk' : ''}">
<div class="top">${o.logoUrl ? `<img src="${esc(o.logoUrl)}" alt="">` : ''}<strong>${esc(o.centerName)}</strong></div>
<h1>نموذج المتابعة اليومية</h1>
<div class="info">
  <span><b>اسم المستفيد:</b> ${esc(o.studentName)}</span>
  <span><b>القسم:</b> ${esc(o.departmentLabel)}</span>
  ${o.termName ? `<span><b>الفصل:</b> ${esc(o.termName)}</span>` : ''}
  ${pages.length > 1 ? `<span>صفحة ${n + 1} من ${pages.length}</span>` : ''}
</div>
<table dir="ltr">
  <colgroup><col style="width:15%"><col><col style="width:14%"><col style="width:14%"></colgroup>
  <tr><th>Date</th><th class="tl">Treatment/exercises</th><th>Response</th><th>No response</th></tr>
  ${filled.join('')}
</table>
<div class="sign"><span><b>الأخصائي/ـة:</b> ${esc(o.specialistName) || '..............................'}</span><span><b>التوقيع:</b> ..............................</span></div>
</div>`;
  };

  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<title>${esc(`نموذج المتابعة اليومية — ${o.studentName}`)}</title>
<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;700;800&display=swap" rel="stylesheet">
<style>
  @page{size:A4;margin:12mm}
  *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  body{font-family:'Tajawal',sans-serif;color:#111;margin:0;font-size:12px}
  .brk{page-break-before:always}
  .top{display:flex;align-items:center;gap:10px}.top img{height:52px}.top strong{color:#1E3A5F;font-size:15px}
  h1{text-align:center;font-size:19px;margin:6px 0 10px;color:#c0703a}
  .info{display:flex;flex-wrap:wrap;gap:6px 22px;margin-bottom:8px;font-size:12.5px}
  table{width:100%;border-collapse:collapse;table-layout:fixed}
  th,td{border:1px solid #555;padding:3px 6px;height:31px;vertical-align:middle}
  th{background:#f2dcdb;font-weight:800;font-family:'Calibri','Segoe UI',sans-serif;font-size:13px;text-align:center;height:24px}
  th.tl{text-align:left}
  td.d{text-align:center;font-size:11.5px}
  td.t{white-space:pre-wrap;font-size:12px;text-align:start}
  td.c{text-align:center}
  .bx{font-size:15px}
  .sign{display:flex;justify-content:space-between;margin-top:20px;font-size:12.5px}
</style></head><body>
${pages.map(page).join('')}
</body></html>`;
}

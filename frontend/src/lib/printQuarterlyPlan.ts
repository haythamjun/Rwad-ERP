import { DEPARTMENTS } from '@/types';
import type { AcademicTerm, QuarterlyPlan } from '@/types';

interface Options {
  plan: QuarterlyPlan;
  centerName: string;
  logoUrl?: string | null;
  terms: AcademicTerm[];
}

export const esc = (s: string | null | undefined) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** 2026-09-01 → 01/09/2026 (ميلادي، مثل النموذج الورقي) */
export const dmy = (iso?: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');

/** «النطق واللغة» → «للنطق واللغة» */
import { forDept, planLabels } from './departmentLabels';
export { forDept };

/** الفصل الدراسي الذي يقع فيه بدء الخطة — لعنوان النموذج */
export function termForDate(terms: AcademicTerm[], iso: string): AcademicTerm | undefined {
  return terms.find(t => t.start_date <= iso && iso <= t.end_date);
}

/** الخطة الفصلية بشكل النموذج الورقي: المعلومات الأولية + جدول المجال | م | الأهداف + التواقيع */
export function buildQuarterlyPlanHTML({ plan, centerName, logoUrl, terms }: Options): string {
  const deptLabel = DEPARTMENTS.find(d => d.value === plan.specialist_department)?.label;
  const L = planLabels(plan.specialist_department);
  const term = termForDate(terms, plan.start_date);
  const specialistTitle = deptLabel ? `أخصائي/ة ${deptLabel}` : 'الأخصائي/ة';

  // المجالات بترتيب ظهورها، والأهداف داخل كل مجال بترتيبها
  const domains: string[] = [];
  for (const g of plan.goals) if (!domains.includes(g.domain)) domains.push(g.domain);
  // كثير من الأخصائيين يكتبون عدة أهداف بخانة واحدة سطرًا تحت سطر — كل سطر يُطبع هدفًا مرقّمًا
  const goalRows = domains.map(domain => {
    const goals = plan.goals.filter(g => g.domain === domain).sort((a, b) => a.order - b.order);
    const lines: { text: string; subs: string }[] = [];
    for (const g of goals) {
      const parts = g.goal_text.split(/\r?\n/).map(t => t.trim()).filter(Boolean);
      const subs = (g.sub_goals || []).filter(s => s.text.trim());
      const subsHtml = subs.length
        ? `<ol class="subs">${subs.map(s => `<li>${esc(s.text)}</li>`).join('')}</ol>`
        : '';
      (parts.length ? parts : ['']).forEach((text, j, arr) =>
        lines.push({ text, subs: j === arr.length - 1 ? subsHtml : '' }));
    }
    return lines.map((l, i) =>
      `<tr>${i === 0 ? `<td class="domain" rowspan="${lines.length}">${esc(domain)}</td>` : ''}`
      + `<td class="num">${i + 1}</td><td class="goal">${esc(l.text)}${l.subs}</td></tr>`,
    ).join('');
  }).join('');

  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<title>${esc(`الخطة الفصلية — ${plan.student_name}`)}</title>
<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;700;800&display=swap" rel="stylesheet">
<style>
  @page{size:A4;margin:14mm}
  *{box-sizing:border-box}
  body{font-family:'Tajawal',sans-serif;color:#111;margin:0;font-size:13px}
  .top{display:flex;align-items:center;gap:10px;margin-bottom:10px}
  .top img{height:56px}
  .top strong{font-size:16px;color:#1E3A5F}
  h1{text-align:center;font-size:18px;color:#1E3A5F;margin:4px 0 2px}
  .term{text-align:center;font-weight:800;margin-bottom:14px}
  table{width:100%;border-collapse:collapse}
  th,td{border:1px solid #555;padding:6px 8px;vertical-align:middle}
  .info caption{caption-side:top;background:#e0ecf8;color:#1E3A5F;font-weight:800;border:1px solid #555;border-bottom:0;padding:6px}
  .info{table-layout:fixed}
  .info .lbl{background:#f5f5f5;font-weight:700}
  h2{font-size:14px;margin:18px 0 8px}
  .goals th{background:#e0ecf8;color:#1E3A5F;font-weight:800;text-align:center}
  .goals .domain{width:18%;text-align:center;font-weight:800;background:#fafafa}
  .goals .num{width:36px;text-align:center;font-weight:700}
  .goals tr{page-break-inside:avoid}
  .subs{margin:4px 18px 0 0;padding:0;font-size:12px;color:#444}
  .notes{margin-top:14px;border:1px solid #555;padding:8px;white-space:pre-wrap}
  .sign{display:flex;justify-content:space-between;margin-top:40px;font-weight:700}
</style></head><body>
  <div class="top">
    ${logoUrl ? `<img src="${esc(logoUrl)}" alt="">` : ''}
    <strong>${esc(centerName)}</strong>
  </div>
  <h1>${esc(L.quarterlyTitle)}</h1>
  <div class="term">${term ? esc(term.name) : `من ${dmy(plan.start_date)} إلى ${dmy(plan.end_date)}`}</div>

  <table class="info">
    <colgroup><col style="width:18%"><col style="width:32%"><col style="width:18%"><col style="width:32%"></colgroup>
    <caption>المعلومات الأولية</caption>
    <tr><td class="lbl">اسم الطالب/ـة</td><td>${esc(plan.student_name)}</td>
        <td class="lbl">${esc(L.quarterlyDateLabel)}</td><td>${dmy(plan.report_date)}</td></tr>
    <tr><td class="lbl">${esc(specialistTitle)}</td><td>${esc(plan.specialist_name)}</td>
        <td class="lbl">المشرفة التربوية</td><td>${esc(plan.supervisor_name)}</td></tr>
    <tr><td class="lbl">مدة الخطة</td><td colspan="3">من ${dmy(plan.start_date)} إلى ${dmy(plan.end_date)}</td></tr>
  </table>

  <h2>الأهداف المرجو تحقيقها من خلال الخطة العلاجية:</h2>
  <table class="goals">
    <thead><tr><th>${esc(L.domainCol)}</th><th>م</th><th>${esc(L.goalCol)}</th></tr></thead>
    <tbody>${goalRows || '<tr><td colspan="3" style="text-align:center;color:#888">لا توجد أهداف</td></tr>'}</tbody>
  </table>

  ${plan.notes?.trim() ? `<div class="notes"><strong>ملاحظات: </strong>${esc(plan.notes)}</div>` : ''}

  <div class="sign">
    <span>${esc(specialistTitle)}: ...............................</span>
    <span>المشرفة التربوية: ...............................</span>
  </div>
</body></html>`;
}

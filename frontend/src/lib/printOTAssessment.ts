import { esc, dmy } from './printQuarterlyPlan';
import {
  OT_SECTIONS, OT_TITLE, OT_UI, PFG, YN, SIDES, tr, strVal, listVal,
} from './otAssessmentSchema';
import type { OTData, OTField, OTLang } from './otAssessmentSchema';

interface Options {
  lang: OTLang;
  data: OTData;
  studentName: string;
  date: string;
  therapistName: string;
  centerName: string;
  logoUrl?: string | null;
}

const box = (on: boolean) => `<span class="bx">${on ? '☑' : '☐'}</span>`;

/** تقييم العلاج الوظيفي بشكل النموذج الورقي — بالعربي أو الإنجليزي */
export function buildOTAssessmentHTML(o: Options): string {
  const { lang, data } = o;
  const L = (x: { en: string; ar: string }) => esc(tr(x, lang));

  const field = (f: OTField): string => {
    switch (f.kind) {
      case 'text':
        return `<table><tr><td class="lbl">${L(f.label)}</td></tr><tr><td class="${f.multiline ? 'tall' : ''} pre">${esc(strVal(data, f.key))}</td></tr></table>`;
      case 'checks': {
        const chosen = listVal(data, f.key);
        const cols = f.columns || 2;
        const cells = f.options.map(opt => `<td>${box(chosen.includes(opt.value))} ${L(opt.label)}${
          opt.value === 'other' && f.otherKey && strVal(data, f.otherKey) ? `: ${esc(strVal(data, f.otherKey))}` : ''}</td>`);
        const rows: string[] = [];
        for (let i = 0; i < cells.length; i += cols) {
          const slice = cells.slice(i, i + cols);
          while (slice.length < cols) slice.push('<td></td>');
          rows.push(`<tr>${slice.join('')}</tr>`);
        }
        return `<table>${f.label ? `<tr><td class="lbl" colspan="${cols}">${L(f.label)}</td></tr>` : ''}${rows.join('')}</table>`;
      }
      case 'choice': {
        const v = strVal(data, f.key);
        return `<table><tr><td class="lbl" style="width:22%">${L(f.label)}</td>${
          f.options.map(opt => `<td>${box(v === opt.value)} ${L(opt.label)}</td>`).join('')}</tr></table>`;
      }
      case 'ratings': {
        const scale = f.scale === 'pfg' ? PFG : YN;
        return `<table>${f.rows.map(r => {
          const v = strVal(data, r.value);
          return `<tr><td class="lbl" style="width:30%">${L(r.label)}</td>${
            scale.map(s => `<td>${box(v === s.value)} ${L(s.label)}</td>`).join('')}${
            scale.length < 3 ? '<td></td>' : ''}</tr>`;
        }).join('')}</table>`;
      }
      case 'grid':
        return `<table><tr><th>${f.corner ? L(f.corner) : ''}</th>${f.cols.map(c => `<th>${L(c.label)}</th>`).join('')}</tr>${
          f.rows.map(r => `<tr><td class="lbl">${L(r.label)}</td>${
            f.cols.map(c => `<td>${esc(strVal(data, `${f.key}.${r.value}.${c.value}`))}</td>`).join('')}</tr>`).join('')}</table>`;
      case 'textRow':
        return `<table><tr>${f.cols.map(c => `<th>${L(c.label)}</th>`).join('')}</tr><tr>${
          f.cols.map(c => `<td class="mid">${esc(strVal(data, `${f.key}.${c.value}`))}</td>`).join('')}</tr></table>`;
      case 'sideRatings':
        return `<table><tr><th rowspan="2"></th>${SIDES.map(s => `<th colspan="3">${L(s.label)}</th>`).join('')}</tr>
          <tr>${SIDES.map(() => PFG.map(p => `<th>${L(p.label)}</th>`).join('')).join('')}</tr>${
          f.rows.map(r => `<tr><td class="lbl">${L(r.label)}</td>${SIDES.map(side => {
            const v = strVal(data, `${f.key}.${r.value}.${side.value}`);
            return PFG.map(p => `<td class="c">${v === p.value ? '✔' : ''}</td>`).join('');
          }).join('')}</tr>`).join('')}</table>`;
    }
  };

  const sections = OT_SECTIONS.map(sec =>
    `<section><h2>${L(sec.title)}</h2>${sec.fields.map(field).join('')}</section>`).join('');

  return `<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">
<title>${esc(`${tr(OT_TITLE, lang)} — ${o.studentName}`)}</title>
<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;700;800&display=swap" rel="stylesheet">
<style>
  @page{size:A4;margin:12mm}
  *{box-sizing:border-box}
  body{font-family:${lang === 'ar' ? "'Tajawal'," : "'Calibri','Segoe UI',"}sans-serif;color:#111;margin:0;font-size:12px}
  .top{display:flex;align-items:center;gap:10px}.top img{height:52px}.top strong{color:#1E3A5F;font-size:15px}
  h1{text-align:center;font-size:17px;margin:6px 0 12px;color:#1E3A5F}
  section{margin-bottom:10px;page-break-inside:avoid}
  h2{font-size:13px;margin:0;padding:5px 8px;border:1px solid #555;border-bottom:0;background:#e0ecf8;color:#1E3A5F}
  table{width:100%;border-collapse:collapse;margin:0}
  table + table{border-top:0}
  th,td{border:1px solid #555;padding:4px 6px;vertical-align:top;text-align:start}
  th{background:#f5f5f5;font-weight:700;text-align:center;font-size:11px}
  td.lbl{font-weight:700;background:#fafafa}
  td.tall{height:54px}
  td.pre{white-space:pre-wrap}
  td.mid{height:30px}
  td.c{text-align:center;font-weight:800}
  .bx{font-size:13px}
  .head td{padding:6px 8px}
  .sign{display:flex;justify-content:space-between;margin-top:26px;font-weight:700}
</style></head><body>
<div class="top">${o.logoUrl ? `<img src="${esc(o.logoUrl)}" alt="">` : ''}<strong>${esc(o.centerName)}</strong></div>
<h1>${L(OT_TITLE)}</h1>
<table class="head" style="margin-bottom:10px">
  <tr><td class="lbl" style="width:25%">${L(OT_UI.date)}</td><td>${dmy(o.date)}</td></tr>
  <tr><td class="lbl">${L(OT_UI.name)}</td><td>${esc(o.studentName)}</td></tr>
</table>
${sections}
<div class="sign"><span>${L(OT_UI.therapist)}: ${esc(o.therapistName) || '...............................'}</span><span>${L(OT_UI.supervisor)}: ...............................</span></div>
</body></html>`;
}

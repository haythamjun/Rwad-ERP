import { esc, dmy } from './printQuarterlyPlan';
import {
  OT_UI, PFG, SIDES, tr, strVal, listVal, scaleOf, showsOther,
} from './otAssessmentSchema';
import type { AssessmentDef, OTData, OTField, OTLang } from './otAssessmentSchema';

interface Options {
  def: AssessmentDef;
  lang: OTLang;
  data: OTData;
  studentName: string;
  date: string;
  therapistName: string;
  centerName: string;
  logoUrl?: string | null;
}

const box = (on: boolean) => `<span class="bx">${on ? '☑' : '☐'}</span>`;

/** نموذج التقييم بشكل الورقة — بالعربي أو الإنجليزي (العلاج الوظيفي، العلاج الطبيعي، …) */
export function buildAssessmentHTML(o: Options): string {
  const { def, lang, data } = o;
  const L = (x: { en: string; ar: string }) => esc(tr(x, lang));

  const field = (f: OTField): string => {
    const body = fieldBody(f);
    return f.hint ? `${body}<div class="hint">${L(f.hint)}</div>` : body;
  };

  const fieldBody = (f: OTField): string => {
    switch (f.kind) {
      case 'text':
        if (!f.multiline) {
          const v = strVal(data, f.key);
          return `<table><tr><td class="lbl" style="width:30%">${L(f.label)}</td><td>${esc(f.input === 'date' ? dmy(v) : v)}</td></tr></table>`;
        }
        return `<table><tr><td class="lbl">${L(f.label)}</td></tr><tr><td class="tall pre">${esc(strVal(data, f.key))}</td></tr></table>`;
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
        const other = f.otherKey && showsOther(f, v) && strVal(data, f.otherKey) ? `: ${esc(strVal(data, f.otherKey))}` : '';
        return `<table><tr><td class="lbl" style="width:22%">${L(f.label)}</td><td class="opts">${
          f.options.map(opt => `<span class="op">${box(v === opt.value)} ${L(opt.label)}${v === opt.value ? other : ''}</span>`).join('')}</td></tr></table>`;
      }
      case 'ratings': {
        const scale = scaleOf(f);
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
          f.cols.map(c => `<td class="${f.multiline ? 'tall pre' : 'mid'}">${esc(strVal(data, `${f.key}.${c.value}`))}</td>`).join('')}</tr></table>`;
      case 'sideRatings':
        return `<table><tr><th rowspan="2"></th>${SIDES.map(s => `<th colspan="3">${L(s.label)}</th>`).join('')}</tr>
          <tr>${SIDES.map(() => PFG.map(p => `<th>${L(p.label)}</th>`).join('')).join('')}</tr>${
          f.rows.map(r => `<tr><td class="lbl">${L(r.label)}</td>${SIDES.map(side => {
            const v = strVal(data, `${f.key}.${r.value}.${side.value}`);
            return PFG.map(p => `<td class="c">${v === p.value ? '✔' : ''}</td>`).join('');
          }).join('')}</tr>`).join('')}</table>`;
    }
  };

  const sections = def.sections.map(sec =>
    `<section><h2>${L(sec.title)}</h2>${sec.fields.map(field).join('')}</section>`).join('');

  return `<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">
<title>${esc(`${tr(def.title, lang)} — ${o.studentName}`)}</title>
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
  td.opts{line-height:1.9}.op{display:inline-block;margin-inline-end:14px}
  .hint{font-size:10px;color:#444;padding:3px 6px;border:1px solid #555;border-top:0;background:#fcfcfc}
  .head td{padding:6px 8px}
  .sign{display:flex;justify-content:space-between;margin-top:26px;font-weight:700}
</style></head><body>
<div class="top">${o.logoUrl ? `<img src="${esc(o.logoUrl)}" alt="">` : ''}<strong>${esc(o.centerName)}</strong></div>
<h1>${L(def.title)}</h1>
<table class="head" style="margin-bottom:10px">
  <tr><td class="lbl" style="width:25%">${L(OT_UI.date)}</td><td>${dmy(o.date)}</td></tr>
  <tr><td class="lbl">${L(OT_UI.name)}</td><td>${esc(o.studentName)}</td></tr>
</table>
${sections}
<div class="sign"><span>${L(def.therapist)}: ${esc(o.therapistName) || '...............................'}</span><span>${L(def.secondSign)}: ...............................</span></div>
</body></html>`;
}

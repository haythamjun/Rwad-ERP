'use client';

import { cn } from '@/lib/utils';
import {
  OT_UI, PFG, SIDES, tr, strVal, listVal, scaleOf, showsOther,
} from '@/lib/otAssessmentSchema';
import type { OTData, OTField, OTLang, OTSection } from '@/lib/otAssessmentSchema';

interface Props {
  sections: OTSection[];
  lang: OTLang;
  data: OTData;
  onChange: (key: string, value: string | string[]) => void;
  readOnly?: boolean;
}

const cell = 'border border-gray-300';
const input = 'w-full bg-transparent px-2 py-1.5 text-sm focus:outline-none focus:bg-primary-50 focus:ring-2 focus:ring-inset focus:ring-primary-500 disabled:text-gray-700';

// شاشة التقييم بشكل النموذج الورقي — كل قسم جدول، والاتجاه يتبع لغة النموذج.
// مشتركة بين نماذج التقييم (العلاج الوظيفي، العلاج الطبيعي)
export default function AssessmentForm({ sections, lang, data, onChange, readOnly }: Props) {
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  const pill = (active: boolean, label: string, onClick: () => void, key: string) => (
    <button
      key={key}
      type="button"
      disabled={readOnly}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'px-2.5 py-1 rounded-md border text-xs font-semibold transition',
        active ? 'bg-primary-600 border-primary-600 text-white' : 'bg-white border-gray-300 text-gray-700 hover:border-primary-400',
        readOnly && 'cursor-default',
      )}
    >
      {label}
    </button>
  );

  const renderField = (f: OTField, i: number) => {
    const body = renderBody(f, i);
    if (!f.hint) return body;
    return (
      <div key={i} className="space-y-1">
        {body}
        <p className="text-[11px] text-gray-500 leading-relaxed">{tr(f.hint, lang)}</p>
      </div>
    );
  };

  const renderBody = (f: OTField, i: number) => {
    switch (f.kind) {
      case 'text': {
        const v = strVal(data, f.key);
        return (
          <div key={i} className="space-y-1">
            <label className="text-sm font-bold text-gray-700">{tr(f.label, lang)}</label>
            {f.multiline ? (
              <textarea className="form-input text-sm" rows={3} disabled={readOnly} maxLength={3000}
                value={v} onChange={(e) => onChange(f.key, e.target.value)} />
            ) : (
              <input className={cn('form-input text-sm', f.input === 'date' && 'w-auto')} disabled={readOnly} maxLength={500}
                type={f.input === 'date' ? 'date' : 'text'} dir={f.input === 'date' ? 'ltr' : undefined}
                value={v} onChange={(e) => onChange(f.key, e.target.value)} />
            )}
          </div>
        );
      }
      case 'checks': {
        const chosen = listVal(data, f.key);
        const toggle = (v: string) =>
          onChange(f.key, chosen.includes(v) ? chosen.filter(x => x !== v) : [...chosen, v]);
        return (
          <div key={i} className="space-y-2">
            {f.label && <p className="text-sm font-bold text-gray-700">{tr(f.label, lang)}</p>}
            <div className={cn('grid gap-1.5', f.columns === 4 ? 'grid-cols-2 md:grid-cols-4' : f.columns === 3 ? 'grid-cols-2 md:grid-cols-3' : 'grid-cols-1 md:grid-cols-2')}>
              {f.options.map(opt => (
                <label key={opt.value} className={cn('flex items-center gap-2 text-sm rounded-md px-2 py-1.5 border',
                  chosen.includes(opt.value) ? 'bg-primary-50 border-primary-300' : 'border-gray-200')}>
                  <input type="checkbox" className="accent-primary-600 w-4 h-4" disabled={readOnly}
                    checked={chosen.includes(opt.value)} onChange={() => toggle(opt.value)} />
                  {tr(opt.label, lang)}
                </label>
              ))}
            </div>
            {f.otherKey && chosen.includes('other') && (
              <input className="form-input text-sm" placeholder={tr(OT_UI.other, lang)} disabled={readOnly} maxLength={500}
                value={strVal(data, f.otherKey)} onChange={(e) => onChange(f.otherKey!, e.target.value)} />
            )}
          </div>
        );
      }
      case 'choice': {
        const v = strVal(data, f.key);
        return (
          <div key={i} className="flex items-center gap-3 flex-wrap">
            <span className="text-sm font-bold text-gray-700">{tr(f.label, lang)}:</span>
            {f.options.map(opt => pill(v === opt.value, tr(opt.label, lang),
              () => onChange(f.key, v === opt.value ? '' : opt.value), opt.value))}
            {f.otherKey && showsOther(f, v) && (
              <input className="form-input text-sm flex-1 min-w-[180px] py-1" placeholder={tr(OT_UI.other, lang)} disabled={readOnly} maxLength={500}
                value={strVal(data, f.otherKey)} onChange={(e) => onChange(f.otherKey!, e.target.value)} />
            )}
          </div>
        );
      }
      case 'ratings': {
        const scale = scaleOf(f);
        return (
          <table key={i} className="w-full border-collapse text-sm">
            <tbody>
              {f.rows.map(r => {
                const v = strVal(data, r.value);
                return (
                  <tr key={r.value}>
                    <td className={`${cell} px-2 py-1.5 font-semibold w-1/3`}>{tr(r.label, lang)}</td>
                    <td className={`${cell} px-2 py-1`}>
                      <div className="flex gap-1.5 flex-wrap">
                        {scale.map(s => pill(v === s.value, tr(s.label, lang),
                          () => onChange(r.value, v === s.value ? '' : s.value), s.value))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        );
      }
      case 'grid':
        return (
          <div key={i} className="overflow-x-auto">
            <table className="w-full border-collapse text-sm min-w-[520px]">
              <thead>
                <tr className="bg-[#e0ecf8] text-[#1E3A5F]">
                  <th className={`${cell} px-2 py-1.5 w-1/5`}>{f.corner ? tr(f.corner, lang) : ''}</th>
                  {f.cols.map(c => <th key={c.value} className={`${cell} px-2 py-1.5 text-xs`}>{tr(c.label, lang)}</th>)}
                </tr>
              </thead>
              <tbody>
                {f.rows.map(r => (
                  <tr key={r.value}>
                    <td className={`${cell} px-2 py-1.5 font-semibold text-xs`}>{tr(r.label, lang)}</td>
                    {f.cols.map(c => {
                      const k = `${f.key}.${r.value}.${c.value}`;
                      return (
                        <td key={c.value} className={`${cell} p-0`}>
                          <input className={input} disabled={readOnly} maxLength={200} aria-label={`${tr(r.label, lang)} — ${tr(c.label, lang)}`}
                            value={strVal(data, k)} onChange={(e) => onChange(k, e.target.value)} />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      case 'textRow':
        return (
          <div key={i} className="overflow-x-auto">
            <table className="w-full border-collapse text-sm min-w-[520px]">
              <thead>
                <tr className="bg-[#e0ecf8] text-[#1E3A5F]">
                  {f.cols.map(c => <th key={c.value} className={`${cell} px-2 py-1.5 text-xs`}>{tr(c.label, lang)}</th>)}
                </tr>
              </thead>
              <tbody>
                <tr>
                  {f.cols.map(c => {
                    const k = `${f.key}.${c.value}`;
                    return (
                      <td key={c.value} className={`${cell} p-0`}>
                        {f.multiline ? (
                          <textarea className={`${input} resize-y block`} rows={3} disabled={readOnly} maxLength={1000} aria-label={tr(c.label, lang)}
                            value={strVal(data, k)} onChange={(e) => onChange(k, e.target.value)} />
                        ) : (
                          <input className={input} disabled={readOnly} maxLength={200} aria-label={tr(c.label, lang)}
                            value={strVal(data, k)} onChange={(e) => onChange(k, e.target.value)} />
                        )}
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
        );
      case 'sideRatings':
        return (
          <div key={i} className="overflow-x-auto">
            <table className="w-full border-collapse text-sm min-w-[520px]">
              <thead>
                <tr className="bg-[#e0ecf8] text-[#1E3A5F]">
                  <th className={`${cell} px-2 py-1.5 w-1/4`} />
                  {SIDES.map(s => <th key={s.value} className={`${cell} px-2 py-1.5`}>{tr(s.label, lang)}</th>)}
                </tr>
              </thead>
              <tbody>
                {f.rows.map(r => (
                  <tr key={r.value}>
                    <td className={`${cell} px-2 py-1.5 font-semibold`}>{tr(r.label, lang)}</td>
                    {SIDES.map(side => {
                      const k = `${f.key}.${r.value}.${side.value}`;
                      const v = strVal(data, k);
                      return (
                        <td key={side.value} className={`${cell} px-2 py-1`}>
                          <div className="flex gap-1.5 flex-wrap">
                            {PFG.map(s => pill(v === s.value, tr(s.label, lang),
                              () => onChange(k, v === s.value ? '' : s.value), s.value))}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
    }
  };

  return (
    <div dir={dir} className="space-y-4">
      {sections.map(sec => (
        <section key={sec.key} className="border border-gray-200 rounded-xl overflow-hidden">
          <h4 className="bg-[#1E3A5F] text-white font-bold text-sm px-3 py-2">{tr(sec.title, lang)}</h4>
          <div className="p-3 space-y-3">{sec.fields.map(renderField)}</div>
        </section>
      ))}
    </div>
  );
}

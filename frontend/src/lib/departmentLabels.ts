import { DEPARTMENTS } from '@/types';

/** «النطق واللغة» → «للنطق واللغة» */
export const forDept = (label: string) => (label.startsWith('ال') ? `ل${label.slice(1)}` : `لـ${label}`);

const toArabicDigits = (n: number | string) => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);

const FEMININE_ORDINALS = ['الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة', 'الثامنة', 'التاسعة', 'العاشرة'];
const feminineOrdinal = (n: number) => FEMININE_ORDINALS[n - 1] || `(${toArabicDigits(n)})`;

export interface PlanLabels {
  /** العمود الأول (يمتد على صفوفه) */
  domainCol: string;
  /** عمود النص */
  goalCol: string;
  /** عنوان الخطة الفصلية */
  quarterlyTitle: string;
  /** خانة التاريخ في «المعلومات الأولية» للخطة الفصلية */
  quarterlyDateLabel: string;
  /** عنوان الخطة الشهرية رقم n */
  monthlyTitle: (n: number) => string;
  /** اسم قصير للخطة الشهرية رقم n — للأزرار والرسائل */
  monthlyShort: (n: number) => string;
}

/** أسماء النموذج الورقي لكل قسم — كل قسم له نماذجه (العلاج الوظيفي: «الأهداف | م | الخطة العلاجية») */
export function planLabels(department?: string | null): PlanLabels {
  const label = DEPARTMENTS.find(d => d.value === department)?.label;
  const forLabel = label ? ` ${forDept(label)}` : '';

  if (department === 'ot') {
    return {
      domainCol: 'الأهداف',
      goalCol: 'الخطة العلاجية',
      quarterlyTitle: 'الخطة التأهيلية الترمية للعلاج الوظيفي',
      quarterlyDateLabel: 'تاريخ الخطة',
      monthlyTitle: n => `الخطة التأهيلية ${feminineOrdinal(n)} للعلاج الوظيفي`,
      monthlyShort: n => `الخطة ${feminineOrdinal(n)}`,
    };
  }
  return {
    domainCol: 'المجال',
    goalCol: 'الأهداف',
    quarterlyTitle: `الخطة الترمية الفردية${forLabel}`,
    quarterlyDateLabel: 'تاريخ التقرير',
    monthlyTitle: n => `الخطة الشهرية (${toArabicDigits(n)})${forLabel}`,
    monthlyShort: n => `الخطة الشهرية (${toArabicDigits(n)})`,
  };
}

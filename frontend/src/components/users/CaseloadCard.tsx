'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Users2, Plus, X, Search } from 'lucide-react';
import { siteSettingsApi, specialistAssignmentsApi, studentsApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import { SCHEDULE_SHIFTS } from '@/types';
import type { BusShiftType, PaginatedResponse, SiteSettings, Student } from '@/types';

interface Props {
  specialistId: number;
  department: string;
  canManage: boolean;   // إسناد/إلغاء إسناد — للمدير فقط (نفس صلاحية تكليفات الأخصائيين)
}

const SHIFT_HOURS: Record<BusShiftType, string> = { morning: '6:30 – 11:30', evening: '12:30 – 5:30' };
// نفس CASELOAD_STATUSES بالخادم — من يشغل مقعدًا عند الأخصائي
const SEAT_STATUSES = ['active', 'pending'];

function apiError(e: unknown, fallback: string) {
  const data = (e as { response?: { data?: { error?: string } } })?.response?.data;
  return data?.error || fallback;
}

// ── مستفيديّ: عهدة الأخصائي مقسّمة على الفترتين مع الحد الأقصى لكل فترة ─────────
export default function CaseloadCard({ specialistId, department, canManage }: Props) {
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState<BusShiftType | null>(null);

  const { data: settings } = useQuery<SiteSettings>({
    queryKey: ['site-settings'],
    queryFn:  () => siteSettingsApi.get().then(r => r.data),
  });
  const limit = settings?.caseload_limit_per_shift ?? 21;

  const { data, isError, isLoading } = useQuery<PaginatedResponse<Student>>({
    queryKey: ['students', 'caseload', String(specialistId), department],
    queryFn:  () => studentsApi.list({ specialist: specialistId, department, page_size: 1000 }).then(r => r.data),
    retry: false,
  });
  const students = data?.results || [];

  const removeMutation = useMutation({
    mutationFn: (studentId: number) => specialistAssignmentsApi.set(studentId, { [department]: null }),
    onSuccess:  () => {
      queryClient.invalidateQueries({ queryKey: ['students', 'caseload'] });
      toast.success('تم إلغاء الإسناد');
    },
    onError: (e) => toast.error(apiError(e, 'تعذّر إلغاء الإسناد')),
  });

  return (
    <div className="card space-y-5">
      <div className="flex items-center gap-2">
        <Users2 size={18} className="text-primary-600" />
        <h3 className="section-title mb-0">مستفيديّ</h3>
        {!!limit && <span className="text-xs text-gray-400">الحد الأقصى {limit} مستفيدًا لكل فترة</span>}
      </div>

      {isError ? (
        <p className="text-sm text-gray-400 text-center py-6">لا تملك صلاحية عرض عهدة هذا المختص</p>
      ) : isLoading ? (
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin w-6 h-6 border-4 border-primary-600 border-t-transparent rounded-full" />
        </div>
      ) : (
        SCHEDULE_SHIFTS.map(({ value: shift, label }) => {
          const list = students.filter(s => (s.study_shift || 'morning') === shift);
          const seats = list.filter(s => SEAT_STATUSES.includes(s.status)).length;
          const full = !!limit && seats >= limit;
          return (
            <section key={shift} className="space-y-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <h4 className="font-bold text-gray-800">
                  الفترة {label === 'صباحي' ? 'الصباحية' : 'المسائية'}
                  <span className="text-xs font-normal text-gray-500 mr-2">{SHIFT_HOURS[shift]}</span>
                </h4>
                <div className="flex items-center gap-3 flex-wrap">
                  {!!limit && (
                    <div className="flex items-center gap-2">
                      <div className="w-32 h-2 rounded-full bg-gray-200 overflow-hidden">
                        <div
                          className={cn('h-full rounded-full', full ? 'bg-red-600' : 'bg-primary-600')}
                          style={{ width: `${Math.min(100, Math.round((seats / limit) * 100))}%` }}
                        />
                      </div>
                      <span className={cn('text-sm font-bold', full ? 'text-red-700' : 'text-gray-700')}>
                        {seats} من {limit}
                        {seats > limit ? ` · تتجاوز الحد بـ${seats - limit}` : full && ' · مكتملة'}
                      </span>
                    </div>
                  )}
                  {canManage && (
                    <button
                      className="btn-primary py-1.5 px-3 text-xs"
                      onClick={() => setAdding(shift)}
                      disabled={full}
                      title={full ? 'اكتمل العدد في هذه الفترة' : undefined}
                    >
                      <Plus size={13} /> إضافة مستفيد
                    </button>
                  )}
                </div>
              </div>

              {list.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-5 border-2 border-dashed border-gray-200 rounded-xl">
                  لا يوجد مستفيدون في هذه الفترة
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
                  {list.map((s, i) => (
                    <div key={s.id} className="flex items-center gap-2 p-3 rounded-lg border border-gray-200 bg-white">
                      <span className="text-xs text-gray-400 w-5 flex-shrink-0">{i + 1}</span>
                      <Link href={`/students/${s.id}?tab=quarterly_plans`} className="min-w-0 flex-1 hover:text-primary-700">
                        <p className="font-semibold text-gray-800 truncate">{s.full_name}</p>
                        <p className="text-xs text-gray-400">
                          {s.file_number}
                          {!SEAT_STATUSES.includes(s.status) && <span className="mr-1 text-amber-600">· {s.status_display}</span>}
                        </p>
                      </Link>
                      {canManage && (
                        <button
                          onClick={() => { if (confirm(`إلغاء إسناد ${s.full_name} من هذا الأخصائي؟`)) removeMutation.mutate(s.id); }}
                          className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 flex-shrink-0"
                          aria-label={`إلغاء إسناد ${s.full_name}`}
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })
      )}

      {adding && (
        <AddBeneficiaryModal
          shift={adding}
          specialistId={specialistId}
          department={department}
          excludeIds={students.map(s => s.id)}
          onClose={() => setAdding(null)}
        />
      )}
    </div>
  );
}

// ── نافذة إسناد مستفيد لفترة معيّنة ─────────────────────────────────────────────
function AddBeneficiaryModal({ shift, specialistId, department, excludeIds, onClose }: {
  shift: BusShiftType;
  specialistId: number;
  department: string;
  excludeIds: number[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const shiftLabel = SCHEDULE_SHIFTS.find(s => s.value === shift)?.label;

  const { data, isLoading } = useQuery<PaginatedResponse<Student>>({
    queryKey: ['students', 'caseload-candidates', search],
    queryFn:  () => studentsApi.list({ search: search.trim() || undefined, page_size: 1000 }).then(r => r.data),
  });
  const candidates = (data?.results || []).filter(s =>
    (s.study_shift || 'morning') === shift && SEAT_STATUSES.includes(s.status) && !excludeIds.includes(s.id),
  );

  const assignMutation = useMutation({
    mutationFn: (studentId: number) => specialistAssignmentsApi.set(studentId, { [department]: specialistId }),
    onSuccess:  () => {
      queryClient.invalidateQueries({ queryKey: ['students', 'caseload'] });
      toast.success('تم إسناد المستفيد');
      onClose();
    },
    onError: (e) => toast.error(apiError(e, 'تعذّر الإسناد'), { duration: 6000 }),
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[85vh] flex flex-col" dir="rtl">
        <div className="flex items-center justify-between p-5 border-b border-gray-100">
          <div>
            <h3 className="font-semibold text-gray-800">إضافة مستفيد — الفترة {shiftLabel}</h3>
            <p className="text-xs text-gray-400 mt-0.5">تظهر طلاب الفترة {shiftLabel} فقط. إن كان للمستفيد أخصائي آخر بهذا القسم يُنقل إليك.</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
        </div>
        <div className="p-4 border-b border-gray-100">
          <div className="relative">
            <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              className="form-input pr-9"
              placeholder="ابحث بالاسم أو رقم الملف"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              autoFocus
            />
          </div>
        </div>
        <div className="overflow-y-auto p-2 flex-1">
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <div className="animate-spin w-6 h-6 border-4 border-primary-600 border-t-transparent rounded-full" />
            </div>
          ) : candidates.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-8">لا يوجد طلاب متاحون</p>
          ) : (
            candidates.map(s => (
              <button
                key={s.id}
                onClick={() => assignMutation.mutate(s.id)}
                disabled={assignMutation.isPending}
                className="w-full flex items-center justify-between gap-3 p-3 rounded-lg hover:bg-primary-50 text-right"
              >
                <span className="font-medium text-gray-800">{s.full_name}</span>
                <span className="text-xs text-gray-400">{s.file_number}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

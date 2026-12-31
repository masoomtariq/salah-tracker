import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Download, ShieldAlert } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { STATUS_LABELS } from '../lib/i18n';
import {
  ATTENDANCE_STATUSES,
  formatKarachiDate,
  getPrayerLabels,
  getProgramSchedule,
  PRAYER_KEYS,
  type AttendanceByDate,
  type AttendanceStatus,
  type MonthlyReportSummary,
  type PrayerKey,
} from '../utils/salahLogic';
import { StatusIndicator } from './SharedUI';
import { StudentMonthlyReportView, StudentWeeklyReportView } from './StudentReports';

interface StudentReportResponse {
  todayKarachi: string;
  student: {
    id: string;
    studentCode: string;
    fullName: string;
    maskedMobile: string;
    preferredLanguage: 'en' | 'ur';
    isMinor: boolean;
    guardianName: string;
    guardianConsent: boolean;
    status: 'active' | 'pending' | 'inactive';
    enrollmentDate: string;
  };
  selectedProgram: {
    id: string;
    titleEn: string;
    titleUr: string;
    startDate: string;
    endDate: string;
  } | null;
  programs: Array<{ id: string; titleEn: string; titleUr: string; startDate: string }>;
  attendanceByDate: AttendanceByDate;
  monthlyReport: MonthlyReportSummary | null;
  auditHistory: Array<{
    id: string;
    admin_slot: string;
    action: string;
    reason: string;
    details_json: string;
    created_at: string;
  }>;
}

export const AdminStudentProfile: React.FC<{
  studentId: string;
  onBack: () => void;
  onExportStudent: (studentId: string) => void;
}> = ({ studentId, onBack, onExportStudent }) => {
  const { lang, t, apiFetch } = useApp();
  const [data, setData] = useState<StudentReportResponse | null>(null);
  const [programId, setProgramId] = useState('');
  const [subTab, setSubTab] = useState<'overview' | 'weekly' | 'monthly' | 'correct'>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Profile edit state
  const [editName, setEditName] = useState('');
  const [editStatus, setEditStatus] = useState<'active' | 'pending' | 'inactive'>('active');

  // Correction state
  const [corrDate, setCorrDate] = useState('');
  const [corrPrayer, setCorrPrayer] = useState<PrayerKey>('fajr');
  const [corrStatus, setCorrStatus] = useState<AttendanceStatus>('performed');
  const [corrReason, setCorrReason] = useState('');

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = programId ? `?programId=${encodeURIComponent(programId)}` : '';
      const res = await apiFetch<StudentReportResponse>(
        `/api/admin/students/${studentId}/report${qs}`
      );
      setData(res);
      setEditName(res.student.fullName);
      setEditStatus(res.student.status);
      setCorrDate((prev) => prev || res.todayKarachi);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, studentId, programId]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleSaveProfileChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setToast('');
    try {
      await apiFetch(`/api/admin/students/${studentId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: editName,
          status: editStatus,
          reason: 'Updated via Individual Student Profile',
        }),
      });
      setToast(t.dashboard.savedSuccess);
      await loadProfile();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleApplyCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.selectedProgram) return;
    setError('');
    setToast('');
    try {
      await apiFetch(`/api/admin/students/${studentId}/attendance`, {
        method: 'PUT',
        body: JSON.stringify({
          programId: data.selectedProgram.id,
          date: corrDate,
          prayerName: corrPrayer,
          status: corrStatus,
          reason: corrReason,
        }),
      });
      setCorrReason('');
      setToast(t.dashboard.savedSuccess);
      await loadProfile();
    } catch (err: any) {
      setError(err.message);
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-sm text-slate-500">{t.common.loading}</div>;
  }
  if (!data) {
    return <div className="p-6 text-sm text-red-600">{error || 'Student not found.'}</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#142D60] hover:underline"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          <span>{t.adminNav.students}</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {data.programs.length > 0 && (
            <select
              value={programId || data.selectedProgram?.id || ''}
              onChange={(e) => setProgramId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
            >
              {data.programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {lang === 'ur' ? p.titleUr : p.titleEn}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => onExportStudent(studentId)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#142D60] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.adminNav.exportReports}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}
      {toast && (
        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-xs text-[#15803D] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
          <span>{toast}</span>
        </div>
      )}

      {/* Header Profile Summary & Quick Edit */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 space-y-1.5">
            <p className="font-mono-num text-xs font-semibold text-[#142D60]">
              {data.student.studentCode} · {data.student.maskedMobile}
            </p>
            <h1 className="text-2xl font-bold text-[#172033]">{data.student.fullName}</h1>
            <p className="text-xs text-slate-500">
              {lang === 'ur' ? 'تاریخِ اندراج:' : 'Enrolled:'} {data.student.enrollmentDate} ·{' '}
              {lang === 'ur' ? 'حیثیت:' : 'Status:'} {data.student.status}
              {data.student.isMinor && data.student.guardianName
                ? ` · ${lang === 'ur' ? 'سرپرست:' : 'Guardian:'} ${data.student.guardianName}`
                : ''}
            </p>
          </div>

          <form
            onSubmit={handleSaveProfileChanges}
            className="lg:col-span-6 flex flex-wrap items-end gap-3"
          >
            <div className="flex-1 min-w-[160px]">
              <label htmlFor="edit-student-name" className="block text-[11px] font-semibold text-slate-600 mb-1">
                {t.auth.fullName}
              </label>
              <input
                id="edit-student-name"
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label htmlFor="edit-student-status" className="block text-[11px] font-semibold text-slate-600 mb-1">
                {t.common.status}
              </label>
              <select
                id="edit-student-status"
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as any)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="active">{lang === 'ur' ? 'فعال' : 'Active'}</option>
                <option value="pending">{lang === 'ur' ? 'زیرِ التواء' : 'Pending'}</option>
                <option value="inactive">{lang === 'ur' ? 'غیر فعال' : 'Inactive'}</option>
              </select>
            </div>
            <button
              type="submit"
              className="rounded-lg bg-[#142D60] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]"
            >
              {t.common.save}
            </button>
          </form>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap gap-2">
          {[
            { id: 'overview' as const, label: t.studentNav.calendar },
            { id: 'weekly' as const, label: t.studentNav.weekly },
            { id: 'monthly' as const, label: t.studentNav.monthly },
            { id: 'correct' as const, label: lang === 'ur' ? 'حاضری کی تصحیح' : 'Attendance Correction' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                subTab === tab.id
                  ? 'bg-[#142D60] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Sub-tab: 30-Day Calendar Table */}
      {subTab === 'overview' && data.selectedProgram && data.monthlyReport && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 text-start font-semibold">{t.common.day}</th>
                  <th className="py-2.5 px-3 text-start font-semibold">{t.common.date}</th>
                  <th className="py-2.5 px-3 text-center font-semibold">{lang === 'ur' ? 'فجر' : 'Fajr'}</th>
                  <th className="py-2.5 px-3 text-center font-semibold">{lang === 'ur' ? 'ظہر/جمعہ' : "Dhuhr/Jumu'ah"}</th>
                  <th className="py-2.5 px-3 text-center font-semibold">{lang === 'ur' ? 'عصر' : 'Asr'}</th>
                  <th className="py-2.5 px-3 text-center font-semibold">{lang === 'ur' ? 'مغرب' : 'Maghrib'}</th>
                  <th className="py-2.5 px-3 text-center font-semibold">{lang === 'ur' ? 'عشاء' : 'Isha'}</th>
                  <th className="py-2.5 px-3 text-end font-semibold">{t.common.progress}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {getProgramSchedule(data.selectedProgram.startDate, data.todayKarachi).map((item, idx) => {
                  const dayRow = data.monthlyReport!.dailyHistory[idx];
                  return (
                    <tr key={item.date} className={item.isToday ? 'bg-blue-50/50' : ''}>
                      <td className="py-2.5 px-3 font-mono-num font-semibold">{item.dayNumber}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {formatKarachiDate(item.date, lang).shortDate}
                      </td>
                      {PRAYER_KEYS.map((pk) => (
                        <td key={pk} className="py-2.5 px-3 text-center">
                          <StatusIndicator
                            status={item.isFuture ? 'future' : dayRow.prayers[pk]}
                            compact
                          />
                        </td>
                      ))}
                      <td className="py-2.5 px-3 text-end font-mono-num font-semibold text-[#142D60]">
                        {item.isFuture
                          ? '—'
                          : dayRow.percentage === null
                          ? t.common.na
                          : `${dayRow.percentage}%`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'weekly' && data.monthlyReport && (
        <StudentWeeklyReportView weeklyReports={data.monthlyReport.weeklyReports} />
      )}

      {subTab === 'monthly' && data.monthlyReport && (
        <StudentMonthlyReportView monthlyReport={data.monthlyReport} />
      )}

      {subTab === 'correct' && data.selectedProgram && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleApplyCorrection}
            className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-[#142D60]">
              <ShieldAlert className="w-5 h-5 text-[#D4AF37]" />
              <h3 className="text-base font-bold text-[#172033]">
                {lang === 'ur' ? 'نماز حاضری کی تصحیح (مع آڈٹ لاگ)' : 'Attendance Correction (Audited)'}
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="corr-date" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.common.date}
                </label>
                <input
                  id="corr-date"
                  type="date"
                  required
                  min={data.selectedProgram.startDate}
                  max={data.todayKarachi}
                  value={corrDate}
                  onChange={(e) => setCorrDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-num"
                />
              </div>

              <div>
                <label htmlFor="corr-prayer" className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'ur' ? 'نماز' : 'Prayer'}
                </label>
                <select
                  id="corr-prayer"
                  value={corrPrayer}
                  onChange={(e) => setCorrPrayer(e.target.value as PrayerKey)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  {getPrayerLabels(corrDate || data.todayKarachi).map((pl) => (
                    <option key={pl.key} value={pl.key}>
                      {lang === 'ur' ? pl.ur : pl.en}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="corr-status" className="block text-xs font-semibold text-slate-700 mb-1">
                {t.common.status}
              </label>
              <select
                id="corr-status"
                value={corrStatus}
                onChange={(e) => setCorrStatus(e.target.value as AttendanceStatus)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                {ATTENDANCE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {STATUS_LABELS[lang][st]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="corr-reason" className="block text-xs font-semibold text-slate-700 mb-1">
                {t.admin.correctionReason}
              </label>
              <textarea
                id="corr-reason"
                required
                minLength={3}
                rows={3}
                value={corrReason}
                onChange={(e) => setCorrReason(e.target.value)}
                placeholder={
                  lang === 'ur'
                    ? 'والدین یا طالب علم کی درخواست پر تصحیح...'
                    : 'e.g., Guardian confirmed Fajr was performed on time...'
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-lg bg-[#142D60] py-2.5 text-xs font-semibold text-white hover:bg-[#1E40AF]"
            >
              {t.admin.applyCorrection}
            </button>
          </form>

          <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-6">
            <h3 className="text-base font-bold text-[#172033] mb-4">
              {t.admin.auditLogsTitle}
            </h3>
            {data.auditHistory.length === 0 ? (
              <p className="text-xs text-slate-500">
                {lang === 'ur' ? 'کوئی آڈٹ ریکارڈ موجود نہیں۔' : 'No audit entries recorded yet.'}
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 space-y-2">
                {data.auditHistory.map((log) => (
                  <li key={log.id} className="pt-2.5 text-xs">
                    <div className="flex items-center justify-between text-slate-500">
                      <span className="font-semibold text-[#142D60]">{log.action}</span>
                      <span className="font-mono-num">{log.created_at.slice(0, 16).replace('T', ' ')}</span>
                    </div>
                    <p className="mt-1 text-slate-700">{log.reason}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400 font-mono-num">
                      {log.admin_slot}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

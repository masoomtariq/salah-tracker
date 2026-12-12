import React, { useEffect, useRef, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  downloadCsvReport,
  downloadExcelReport,
  downloadPdfFromElement,
  type ExportReportPayload,
} from '../lib/exportReports';
import { BrandLogo } from './SharedUI';

interface AdminExportViewProps {
  programs: Array<{ id: string; titleEn: string; titleUr: string; startDate: string; endDate: string }>;
  students: Array<{ id: string; studentCode: string; fullName: string }>;
  preselectedStudentId?: string;
}

export const AdminExportView: React.FC<AdminExportViewProps> = ({
  programs,
  students,
  preselectedStudentId = '',
}) => {
  const { lang, t, apiFetch } = useApp();
  const [reportType, setReportType] = useState<
    'academy' | 'individual' | 'daily' | 'weekly' | 'monthly' | 'custom'
  >(preselectedStudentId ? 'individual' : 'academy');
  const [programId, setProgramId] = useState(programs[0]?.id || '');
  const [studentId, setStudentId] = useState(preselectedStudentId || students[0]?.id || '');
  const [weekNumber, setWeekNumber] = useState(1);
  const [fromDate, setFromDate] = useState(programs[0]?.startDate || '');
  const [toDate, setToDate] = useState(programs[0]?.endDate || '');
  const [payload, setPayload] = useState<ExportReportPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [error, setError] = useState('');
  const printSheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!programId && programs[0]?.id) setProgramId(programs[0].id);
  }, [programs, programId]);

  useEffect(() => {
    if (preselectedStudentId) {
      setStudentId(preselectedStudentId);
      setReportType('individual');
    }
  }, [preselectedStudentId]);

  const fetchPreview = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        type: reportType,
        ...(programId ? { programId } : {}),
        ...(reportType === 'individual' && studentId ? { studentId } : {}),
        ...(reportType === 'weekly' ? { weekNumber: String(weekNumber) } : {}),
        ...(fromDate ? { fromDate } : {}),
        ...(toDate ? { toDate } : {}),
      });
      const data = await apiFetch<ExportReportPayload>(`/api/admin/reports/data?${qs}`);
      setPayload(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportType, programId, studentId, weekNumber]);

  const handleDownloadPdf = async () => {
    if (!printSheetRef.current || !payload) return;
    setExportingPdf(true);
    try {
      await downloadPdfFromElement(
        printSheetRef.current,
        `mir-academy-salah-report-${payload.reportType}-${payload.periodStart}.pdf`
      );
    } catch (err: any) {
      setError(err.message || 'Failed to generate PDF');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="no-print rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
        <div>
          <h2 className="text-xl font-bold text-[#172033]">{t.admin.exportTitle}</h2>
          <p className="text-xs text-slate-500 mt-1">
            {lang === 'ur'
              ? 'MIR ACADEMY لوگو، نام، رابطہ نمبرز، مدت اور اردو/انگریزی اعدادوشمار کے ساتھ رپورٹس ڈاؤن لوڈ کریں۔'
              : 'Every exported report includes MIR ACADEMY branding, tagline, contact details, reporting period, attendance stats, and generation date.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {lang === 'ur' ? 'رپورٹ کی قسم' : 'Report Type'}
            </label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value as any)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
            >
              <option value="academy">{lang === 'ur' ? 'مکمل اکیڈمی رپورٹ' : 'Complete Academy Report'}</option>
              <option value="individual">{lang === 'ur' ? 'انفرادی طالب علم رپورٹ' : 'Individual Student Report'}</option>
              <option value="daily">{lang === 'ur' ? 'روزانہ حاضری رپورٹ' : 'Daily Attendance Report'}</option>
              <option value="weekly">{lang === 'ur' ? 'ہفتہ وار کارکردگی رپورٹ' : 'Weekly Performance Report'}</option>
              <option value="monthly">{lang === 'ur' ? 'ماہانہ کارکردگی رپورٹ' : 'Monthly Performance Report'}</option>
              <option value="custom">{lang === 'ur' ? 'مخصوص تاریخ کی رپورٹ' : 'Custom Date Range Report'}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {lang === 'ur' ? 'پروگرام' : 'Program'}
            </label>
            <select
              value={programId}
              onChange={(e) => setProgramId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
            >
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {lang === 'ur' ? p.titleUr : p.titleEn}
                </option>
              ))}
            </select>
          </div>

          {reportType === 'individual' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'ur' ? 'طالب علم' : 'Student'}
              </label>
              <select
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.studentCode} — {s.fullName}
                  </option>
                ))}
              </select>
            </div>
          )}

          {reportType === 'weekly' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'ur' ? 'ہفتہ' : 'Week'}
              </label>
              <select
                value={weekNumber}
                onChange={(e) => setWeekNumber(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
              >
                <option value={1}>Week 1 (Days 1–7)</option>
                <option value={2}>Week 2 (Days 8–14)</option>
                <option value={3}>Week 3 (Days 15–21)</option>
                <option value={4}>Week 4 (Days 22–28)</option>
                <option value={5}>Days 29–30</option>
              </select>
            </div>
          )}

          {(reportType === 'daily' || reportType === 'custom') && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'ur' ? 'شروع تاریخ' : 'From Date'}
                </label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-num"
                />
              </div>
              {reportType === 'custom' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'ur' ? 'آخری تاریخ' : 'To Date'}
                  </label>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-num"
                  />
                </div>
              )}
            </>
          )}
        </div>

        {(reportType === 'daily' || reportType === 'custom') && (
          <button
            type="button"
            onClick={fetchPreview}
            className="rounded-lg border border-[#142D60] px-4 py-2 text-xs font-semibold text-[#142D60] hover:bg-blue-50"
          >
            {lang === 'ur' ? 'رپورٹ تازہ کریں' : 'Apply Date Filter'}
          </button>
        )}

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={!payload || exportingPdf}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-2 rounded-lg bg-[#142D60] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
          >
            <FileText className="w-4 h-4" />
            <span>{exportingPdf ? t.common.loading : t.admin.exportPdf}</span>
          </button>
          <button
            type="button"
            disabled={!payload}
            onClick={() => payload && downloadExcelReport(payload, lang)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-[#172033] hover:bg-slate-50 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#16A34A]" />
            <span>{t.admin.exportExcel}</span>
          </button>
          <button
            type="button"
            disabled={!payload}
            onClick={() => payload && downloadCsvReport(payload, lang)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-[#172033] hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="w-4 h-4 text-[#142D60]" />
            <span>{t.admin.exportCsv}</span>
          </button>
          <button
            type="button"
            disabled={!payload}
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-[#172033] hover:bg-slate-50 disabled:opacity-50"
          >
            <Printer className="w-4 h-4 text-slate-600" />
            <span>{t.admin.printReport}</span>
          </button>
        </div>
      </div>

      {/* Printable & PDF Export Preview Sheet */}
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          {t.common.loading}
        </div>
      ) : payload ? (
        <div
          ref={printSheetRef}
          className="print-only-full rounded-2xl border border-slate-200 bg-white p-6 sm:p-8"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
            <div className="flex items-center gap-3">
              <BrandLogo
                src={payload.academy.logoUrl}
                alt={payload.academy.nameEn || 'MIR ACADEMY'}
                sizeClass="w-12 h-12"
              />
              <div>
                <h3 className="text-lg font-bold text-[#142D60]">
                  {payload.academy.nameEn || 'MIR ACADEMY'} ·{' '}
                  <span className="text-sm font-semibold text-[#B48C1D]">
                    {payload.academy.taglineEn || 'We Build Confidence'}
                  </span>
                </h3>
                <p className="text-xs text-slate-600">
                  {lang === 'ur' ? payload.program.titleUr : payload.program.titleEn}
                </p>
                {payload.academy.phone1 && (
                  <p className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                    {payload.academy.phone1}
                    {payload.academy.phone2 ? ` · ${payload.academy.phone2}` : ''}
                    {payload.academy.address ? ` · ${payload.academy.address}` : ''}
                  </p>
                )}
              </div>
            </div>
            <div className="text-xs text-slate-500 sm:text-end space-y-0.5 font-mono-num">
              <p>
                {lang === 'ur' ? 'مدت:' : 'Period:'} {payload.periodStart} — {payload.periodEnd}
              </p>
              <p>
                {lang === 'ur' ? 'تاریخِ اجراء:' : 'Generated:'}{' '}
                {new Date(payload.generatedAt).toLocaleString(lang === 'ur' ? 'ur-PK' : 'en-GB', {
                  timeZone: 'Asia/Karachi',
                })}
              </p>
            </div>
          </div>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                <tr>
                  <th className="py-2.5 px-3 text-start font-semibold">#</th>
                  <th className="py-2.5 px-3 text-start font-semibold">
                    {lang === 'ur' ? 'آئی ڈی' : 'ID'}
                  </th>
                  <th className="py-2.5 px-3 text-start font-semibold">
                    {lang === 'ur' ? 'نام' : 'Student Name'}
                  </th>
                  <th className="py-2.5 px-3 text-end font-semibold">{t.dashboard.performedPrayers}</th>
                  <th className="py-2.5 px-3 text-end font-semibold">{t.dashboard.missedPrayers}</th>
                  <th className="py-2.5 px-3 text-end font-semibold">{t.dashboard.unrecordedPrayers}</th>
                  <th className="py-2.5 px-3 text-end font-semibold">{t.dashboard.notApplicablePrayers}</th>
                  <th className="py-2.5 px-3 text-end font-semibold">{t.common.progress}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payload.rows.map((r, idx) => (
                  <tr key={r.studentCode}>
                    <td className="py-2.5 px-3 font-mono-num">{idx + 1}</td>
                    <td className="py-2.5 px-3 font-mono-num font-semibold text-[#142D60]">
                      {r.studentCode}
                    </td>
                    <td className="py-2.5 px-3 font-medium">{r.fullName}</td>
                    <td className="py-2.5 px-3 text-end font-mono-num text-[#16A34A] font-semibold">
                      {r.performed}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono-num text-amber-600">{r.missed}</td>
                    <td className="py-2.5 px-3 text-end font-mono-num text-slate-500">{r.notRecorded}</td>
                    <td className="py-2.5 px-3 text-end font-mono-num text-slate-400">{r.notApplicable}</td>
                    <td className="py-2.5 px-3 text-end font-mono-num font-bold text-[#142D60]">
                      {r.percentage === null ? t.common.na : `${r.percentage}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
};

import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import {
  formatKarachiDate,
  getPrayerLabels,
  PRAYER_KEYS,
  type MonthlyReportSummary,
  type WeeklyReportSummary,
} from '../utils/salahLogic';
import { StatusIndicator } from './SharedUI';

const DONUT_COLORS = ['#16A34A', '#D97706', '#94A3B8', '#CBD5E1'];

export const StudentWeeklyReportView: React.FC<{
  weeklyReports: WeeklyReportSummary[];
}> = ({ weeklyReports }) => {
  const { lang, t } = useApp();
  const activeDefaultIdx = Math.max(
    0,
    weeklyReports.findIndex((w) => w.isProvisional)
  );
  const [selectedWeekIdx, setSelectedWeekIdx] = useState(
    activeDefaultIdx >= 0 ? activeDefaultIdx : 0
  );

  const week = weeklyReports[selectedWeekIdx] || weeklyReports[0];
  if (!week) return null;

  const weekTitle = week.isFinalTwoDayPeriod
    ? t.dashboard.finalTwoDaysLabel
    : t.dashboard.weekLabel.replace('{n}', String(week.weekNumber));

  const dailyChartData = week.dailyStats.map((d) => ({
    name: `${t.common.day} ${d.dayNumber ?? ''}`,
    percentage: d.isFuture ? 0 : d.percentage ?? 0,
    performed: d.performed,
    missed: d.missed,
  }));

  const donutData = [
    { name: t.dashboard.performedPrayers, value: week.stats.performed },
    { name: t.dashboard.missedPrayers, value: week.stats.missed },
    { name: t.dashboard.unrecordedPrayers, value: week.stats.notRecorded },
    { name: t.dashboard.notApplicablePrayers, value: week.stats.notApplicable },
  ].filter((d) => d.value > 0);

  const prayerLabels = getPrayerLabels(week.startDate);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#172033]">{t.studentNav.weekly}</h2>
          <p className="text-xs text-slate-500 mt-1">
            {weekTitle} · {formatKarachiDate(week.startDate, lang).shortDate} —{' '}
            {formatKarachiDate(week.endDate, lang).shortDate}
            {week.isProvisional ? ` · ${t.dashboard.provisional}` : ` · ${t.dashboard.final}`}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
          {weeklyReports.map((w, idx) => (
            <button
              key={w.weekNumber}
              type="button"
              onClick={() => setSelectedWeekIdx(idx)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                idx === selectedWeekIdx
                  ? 'bg-white text-[#142D60] shadow-sm'
                  : 'text-slate-600 hover:text-[#172033]'
              }`}
            >
              {w.isFinalTwoDayPeriod
                ? lang === 'ur'
                  ? 'آخری 2 دن'
                  : 'Days 29–30'
                : t.dashboard.weekLabel.replace('{n}', String(w.weekNumber))}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">{t.dashboard.completionRate}</p>
          <p className="mt-1 text-2xl font-bold text-[#142D60] tabular-nums">
            {week.stats.percentage === null ? t.common.na : `${week.stats.percentage}%`}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">{t.dashboard.applicablePrayers}</p>
          <p className="mt-1 text-2xl font-bold text-[#172033] tabular-nums">
            {week.stats.applicableSlots}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">{t.dashboard.performedPrayers}</p>
          <p className="mt-1 text-2xl font-bold text-[#16A34A] tabular-nums">
            {week.stats.performed}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">{t.dashboard.missedPrayers}</p>
          <p className="mt-1 text-2xl font-bold text-amber-600 tabular-nums">
            {week.stats.missed}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">{t.dashboard.unrecordedPrayers}</p>
          <p className="mt-1 text-2xl font-bold text-slate-500 tabular-nums">
            {week.stats.notRecorded}
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-[#172033] mb-4">
            {t.dashboard.dailyChartTitle}
          </h3>
          <div className="h-64 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} unit="%" />
                <Tooltip />
                <Bar dataKey="percentage" fill="#142D60" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-[#172033] mb-4">
            {t.dashboard.prayerWiseStats}
          </h3>
          {donutData.length > 0 ? (
            <div className="h-44 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={44}
                    outerRadius={70}
                    paddingAngle={2}
                  >
                    {donutData.map((_, i) => (
                      <Cell key={i} fill={DONUT_COLORS[i % DONUT_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-44 flex items-center justify-center text-xs text-slate-400">
              {t.common.na}
            </div>
          )}

          <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
            {prayerLabels.map((pl) => {
              const pStats = week.stats.prayerBreakdown[pl.key];
              return (
                <div key={pl.key} className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">
                    {lang === 'ur' ? pl.ur : pl.en}
                  </span>
                  <span className="font-mono-num text-[#142D60] font-semibold">
                    {pStats.performed}/{pStats.applicableSlots} (
                    {pStats.percentage === null ? t.common.na : `${pStats.percentage}%`})
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export const StudentMonthlyReportView: React.FC<{
  monthlyReport: MonthlyReportSummary;
}> = ({ monthlyReport }) => {
  const { lang, t } = useApp();

  const weeklyBarData = monthlyReport.weeklyReports.map((w) => ({
    name: w.isFinalTwoDayPeriod
      ? lang === 'ur'
        ? 'دن 29–30'
        : 'Days 29–30'
      : t.dashboard.weekLabel.replace('{n}', String(w.weekNumber)),
    percentage: w.stats.percentage ?? 0,
  }));

  const prayerCards = PRAYER_KEYS.map((key) => {
    const labelMap: Record<string, { en: string; ur: string }> = {
      fajr: { en: 'Fajr', ur: 'فجر' },
      dhuhr: { en: "Dhuhr / Jumu'ah", ur: 'ظہر / جمعہ' },
      asr: { en: 'Asr', ur: 'عصر' },
      maghrib: { en: 'Maghrib', ur: 'مغرب' },
      isha: { en: 'Isha', ur: 'عشاء' },
    };
    return {
      key,
      label: lang === 'ur' ? labelMap[key].ur : labelMap[key].en,
      stats: monthlyReport.stats.prayerBreakdown[key],
    };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-[#172033]">{t.studentNav.monthly}</h2>
          <p className="text-xs text-slate-500 mt-1">
            {formatKarachiDate(monthlyReport.programStartDate, lang).shortDate} —{' '}
            {formatKarachiDate(monthlyReport.programEndDate, lang).shortDate} ·{' '}
            {monthlyReport.isCompleted ? t.dashboard.programCompleted : t.dashboard.provisional}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">{t.dashboard.monthlyProgress}</p>
          <p className="mt-1 text-2xl font-bold text-[#142D60] tabular-nums">
            {monthlyReport.stats.percentage === null
              ? t.common.na
              : `${monthlyReport.stats.percentage}%`}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">{t.dashboard.elapsedDays}</p>
          <p className="mt-1 text-2xl font-bold text-[#172033] tabular-nums">
            {monthlyReport.elapsedDays}/30
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">{t.dashboard.remainingDays}</p>
          <p className="mt-1 text-2xl font-bold text-[#172033] tabular-nums">
            {monthlyReport.remainingDays}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">{t.dashboard.applicablePrayers}</p>
          <p className="mt-1 text-2xl font-bold text-[#172033] tabular-nums">
            {monthlyReport.stats.applicableSlots}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">{t.dashboard.performedPrayers}</p>
          <p className="mt-1 text-2xl font-bold text-[#16A34A] tabular-nums">
            {monthlyReport.stats.performed}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">{t.dashboard.missedPrayers}</p>
          <p className="mt-1 text-2xl font-bold text-amber-600 tabular-nums">
            {monthlyReport.stats.missed}
          </p>
        </div>
      </div>

      {/* Prayer-wise Completion Cards */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-semibold text-[#172033] mb-4">
          {t.dashboard.prayerWiseStats}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {prayerCards.map((pc) => (
            <div key={pc.key} className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
              <p className="text-xs font-semibold text-slate-600">{pc.label}</p>
              <p className="mt-1.5 text-2xl font-bold text-[#142D60] tabular-nums">
                {pc.stats.percentage === null ? t.common.na : `${pc.stats.percentage}%`}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {pc.stats.performed} / {pc.stats.applicableSlots}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Weekly Comparison Chart */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-semibold text-[#172033] mb-4">
          {lang === 'ur' ? 'ہفتہ وار کارکردگی کا موازنہ' : 'Weekly Progress Comparison'}
        </h3>
        <div className="h-64 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weeklyBarData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} unit="%" />
              <Tooltip />
              <Bar dataKey="percentage" fill="#2563EB" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Daily History Summary Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-[#172033]">{t.studentNav.history}</h3>
        </div>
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
              {monthlyReport.dailyHistory
                .filter((d) => !d.isFuture)
                .reverse()
                .map((d) => (
                  <tr key={d.date} className={d.isToday ? 'bg-blue-50/50' : 'hover:bg-slate-50'}>
                    <td className="py-2.5 px-3 font-mono-num font-semibold">{d.dayNumber}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {formatKarachiDate(d.date, lang).shortDate}
                    </td>
                    {PRAYER_KEYS.map((pk) => (
                      <td key={pk} className="py-2.5 px-3 text-center">
                        <StatusIndicator status={d.prayers[pk]} compact />
                      </td>
                    ))}
                    <td className="py-2.5 px-3 text-end font-mono-num font-semibold text-[#142D60]">
                      {d.percentage === null ? t.common.na : `${d.percentage}%`}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

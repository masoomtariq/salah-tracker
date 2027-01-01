import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Bell,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  Clock,
  Database,
  FileBarChart2,
  History,
  LayoutDashboard,
  Lock,
  LogOut,
  MapPin,
  MessageCircle,
  Phone,
  Save,
  Settings,
  User,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MOTIVATIONAL_MESSAGES, STATUS_LABELS } from '../lib/i18n';
import {
  STUDENT_ATTENDANCE_STATUSES,
  calculateDayStats,
  calculateMonthlyReport,
  canStudentEditDate,
  formatKarachiDate,
  formatKarachiDateTime,
  getPrayerLabels,
  getProgramDayNumber,
  getProgramSchedule,
  PRAYER_KEYS,
  type AttendanceByDate,
  type AttendanceStatus,
  type PrayerKey,
} from '../utils/salahLogic';
import { PWAInstallButton } from './PWAInstallButton';
import {
  BrandLogo,
  CircularProgressRing,
  LanguageSwitcher,
  StatusIndicator,
  WhatsAppSupportButton,
} from './SharedUI';
import { StudentMonthlyReportView, StudentWeeklyReportView } from './StudentReports';

type StudentTab =
  | 'dashboard'
  | 'today'
  | 'calendar'
  | 'history'
  | 'weekly'
  | 'monthly'
  | 'support'
  | 'profile'
  | 'settings';

interface DashboardPayload {
  todayKarachi: string;
  dbConnected?: boolean;
  lastSavedAt?: string | null;
  student: {
    id: string;
    studentCode: string;
    fullName: string;
    mobileNumber: string;
    maskedMobile: string;
    preferredLanguage: 'en' | 'ur';
    isMinor: boolean;
    guardianName: string;
    guardianConsent: boolean;
    status: string;
    remindersEnabled: boolean;
    reminderTime: string;
    createdAt: string;
  };
  selectedProgram: {
    id: string;
    titleEn: string;
    titleUr: string;
    startDate: string;
    endDate: string;
    isActive: boolean;
    allowPastStudentEdits: boolean;
    pastEditWindowDays: number;
  } | null;
  programs: Array<{
    id: string;
    titleEn: string;
    titleUr: string;
    startDate: string;
    endDate: string;
    isActive: boolean;
  }>;
  attendanceByDate: AttendanceByDate;
  notifications: Array<{
    id: string;
    type: string;
    messageEn: string;
    messageUr: string;
    isRead: boolean;
    createdAt: string;
  }>;
  academySettings: {
    academyNameEn: string;
    academyNameUr: string;
    logoUrl: string;
  };
}

function toTelHref(phone: string): string {
  const digits = phone.replace(/[^0-9+]/g, '');
  if (digits.startsWith('03') && digits.length === 11) {
    return `tel:+92${digits.slice(1)}`;
  }
  return `tel:${digits}`;
}

export const StudentPortal: React.FC = () => {
  const { lang, setLang, t, apiFetch, logout, academy, dbConnected } = useApp();
  const [activeTab, setActiveTab] = useState<StudentTab>('dashboard');
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [draftAttendance, setDraftAttendance] = useState<AttendanceByDate>({});
  const [dirtyDates, setDirtyDates] = useState<Record<string, boolean>>({});
  const [liveDbConnected, setLiveDbConnected] = useState<boolean>(dbConnected);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [savePhase, setSavePhase] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedProgramId, setSelectedProgramId] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [calendarMode, setCalendarMode] = useState<'table' | 'grid'>('table');
  const [saving, setSaving] = useState(false);
  const [saveToast, setSaveToast] = useState('');

  // Profile / Settings edit state
  const [editName, setEditName] = useState('');
  const [editGuardian, setEditGuardian] = useState('');
  const [editLang, setEditLang] = useState<'en' | 'ur'>('en');
  const [editReminders, setEditReminders] = useState(true);
  const [editReminderTime, setEditReminderTime] = useState('20:30');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const checkHealth = useCallback(async () => {
    try {
      const res = await fetch('/api/health');
      if (!res.ok) {
        setLiveDbConnected(false);
        return false;
      }
      const json = await res.json();
      const connected = Boolean(json.dbConnected);
      setLiveDbConnected(connected);
      return connected;
    } catch {
      setLiveDbConnected(false);
      return false;
    }
  }, []);

  const loadDashboard = useCallback(
    async (progId?: string) => {
      try {
        setError('');
        const qs = progId ? `?programId=${encodeURIComponent(progId)}` : '';
        const res = await apiFetch<DashboardPayload>(`/api/student/dashboard${qs}`);
        setData(res);
        setDraftAttendance(res.attendanceByDate || {});
        setDirtyDates({});
        if (typeof res.dbConnected === 'boolean') {
          setLiveDbConnected(res.dbConnected);
        }
        if (res.lastSavedAt !== undefined) {
          setLastSavedAt(res.lastSavedAt || null);
        }
        setSelectedDate((prev) => prev || res.todayKarachi);
        setEditName(res.student.fullName);
        setEditGuardian(res.student.guardianName);
        setEditLang(res.student.preferredLanguage);
        setEditReminders(res.student.remindersEnabled);
        setEditReminderTime(res.student.reminderTime || '20:30');
      } catch (err: any) {
        setError(err.message);
        setLiveDbConnected(false);
      } finally {
        setLoading(false);
      }
    },
    [apiFetch]
  );

  useEffect(() => {
    loadDashboard(selectedProgramId || undefined);
    checkHealth();
  }, [loadDashboard, checkHealth, selectedProgramId]);

  const activeDate = selectedDate || data?.todayKarachi || '2026-12-04';
  const todayStr = data?.todayKarachi || '2026-12-04';
  const program = data?.selectedProgram;

  const monthlyReport = useMemo(() => {
    if (!program || !data) return null;
    return calculateMonthlyReport(program.startDate, todayStr, draftAttendance);
  }, [program, data, todayStr, draftAttendance]);

  const todayStats = useMemo(() => {
    if (!data || !program) return null;
    const dayNum = getProgramDayNumber(program.startDate, todayStr);
    return calculateDayStats(todayStr, todayStr, draftAttendance[todayStr], dayNum);
  }, [data, program, todayStr, draftAttendance]);

  const activeDateStats = useMemo(() => {
    if (!data || !program) return null;
    const dayNum = getProgramDayNumber(program.startDate, activeDate);
    return calculateDayStats(activeDate, todayStr, draftAttendance[activeDate], dayNum);
  }, [data, program, activeDate, todayStr, draftAttendance]);

  const currentWeek = useMemo(() => {
    if (!monthlyReport) return null;
    return (
      monthlyReport.weeklyReports.find((w) => w.isProvisional) ||
      monthlyReport.weeklyReports[0]
    );
  }, [monthlyReport]);

  const editPermission = useMemo(() => {
    if (!program) return { allowed: false, reason: 'outside_program' as const };
    return canStudentEditDate(
      activeDate,
      todayStr,
      program.startDate,
      program.allowPastStudentEdits,
      program.pastEditWindowDays
    );
  }, [program, activeDate, todayStr]);

  const handleSelectDraftPrayer = (
    dateStr: string,
    prayerName: PrayerKey,
    status: AttendanceStatus
  ) => {
    setError('');
    setSaveToast('');
    setSavePhase('idle');
    setDraftAttendance((prev) => ({
      ...prev,
      [dateStr]: {
        ...(prev[dateStr] || {}),
        [prayerName]: status,
      },
    }));
    setDirtyDates((prev) => ({ ...prev, [dateStr]: true }));
  };

  const handleSaveAttendanceForDate = async (dateStr: string) => {
    if (!data || !program) return;
    setSaving(true);
    setSavePhase('saving');
    setSaveToast('');
    setError('');

    const dayDraft = draftAttendance[dateStr] || {};
    const entries = PRAYER_KEYS.map((prayerName) => ({
      prayerName,
      status: dayDraft[prayerName] || 'not_recorded',
    }));

    try {
      const res = await apiFetch<{
        ok: boolean;
        dbConnected: boolean;
        savedAt: string;
        attendanceByDate: AttendanceByDate;
      }>('/api/student/attendance', {
        method: 'PUT',
        body: JSON.stringify({
          programId: program.id,
          date: dateStr,
          entries,
        }),
      });

      if (!res.ok || !res.dbConnected) {
        throw new Error(t.dashboard.saveError);
      }

      setLiveDbConnected(true);
      setLastSavedAt(res.savedAt || new Date().toISOString());
      setData((prev) => (prev ? { ...prev, attendanceByDate: res.attendanceByDate } : prev));
      setDraftAttendance((prev) => ({
        ...res.attendanceByDate,
        ...Object.fromEntries(
          Object.entries(prev).filter(([d]) => d !== dateStr && dirtyDates[d])
        ),
      }));
      setDirtyDates((prev) => {
        const next = { ...prev };
        delete next[dateStr];
        return next;
      });
      setSavePhase('saved');
      setSaveToast(t.dashboard.savedSuccess);
    } catch (err: any) {
      // Preserve unsaved local draft selections on failure and report real error
      setSavePhase('error');
      setSaveToast('');
      setError(err?.message || t.dashboard.saveError);
      await checkHealth();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveToast('');
    setError('');
    try {
      await apiFetch('/api/student/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName: editName,
          guardianName: editGuardian,
          preferredLanguage: editLang,
          remindersEnabled: editReminders,
          reminderTime: editReminderTime,
        }),
      });
      setLang(editLang);
      await loadDashboard(program?.id);
      setSaveToast(t.dashboard.savedSuccess);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleMarkNotificationsRead = async () => {
    await apiFetch('/api/student/notifications/read', { method: 'POST' });
    setData((prev) =>
      prev
        ? {
            ...prev,
            notifications: prev.notifications.map((n) => ({ ...n, isRead: true })),
          }
        : prev
    );
  };

  const handleDeleteAccount = async () => {
    await apiFetch('/api/student/account', { method: 'DELETE' });
    await logout();
  };

  const navItems: Array<{ id: StudentTab; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: t.studentNav.dashboard, icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'today', label: t.studentNav.today, icon: <Clock className="w-4 h-4" /> },
    { id: 'calendar', label: t.studentNav.calendar, icon: <CalendarDays className="w-4 h-4" /> },
    { id: 'history', label: t.studentNav.history, icon: <History className="w-4 h-4" /> },
    { id: 'weekly', label: t.studentNav.weekly, icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'monthly', label: t.studentNav.monthly, icon: <FileBarChart2 className="w-4 h-4" /> },
    { id: 'support', label: t.studentNav.support, icon: <MessageCircle className="w-4 h-4" /> },
    { id: 'profile', label: t.studentNav.profile, icon: <User className="w-4 h-4" /> },
    { id: 'settings', label: t.studentNav.settings, icon: <Settings className="w-4 h-4" /> },
  ];

  const academyTitle = academy.academyNameEn || t.brandName;
  const todayEnFormatted = formatKarachiDate(todayStr, 'en').fullDate;
  const todayUrFormatted = formatKarachiDate(todayStr, 'ur').fullDate;
  const programDay = program ? getProgramDayNumber(program.startDate, todayStr) : null;
  const motivationalIdx = programDay ? (programDay - 1) % MOTIVATIONAL_MESSAGES[lang].length : 0;
  const motivationalText = MOTIVATIONAL_MESSAGES[lang][motivationalIdx];

  const renderSavingStatusCard = (targetDate: string) => {
    const isDirty = Boolean(dirtyDates[targetDate]);
    const statusText =
      savePhase === 'saving'
        ? t.dashboard.savingAttendance
        : savePhase === 'error'
        ? t.dashboard.saveError
        : isDirty
        ? t.dashboard.unsavedChanges
        : t.dashboard.allChangesSaved;

    const statusBadgeClass =
      savePhase === 'error'
        ? 'bg-red-50 text-red-700 border-red-200'
        : savePhase === 'saving' || isDirty
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : 'bg-green-50 text-[#15803D] border-green-200';

    return (
      <div
        data-testid="saving-status-panel"
        className="mt-4 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[#142D60]" aria-hidden="true" />
            <span className="text-xs font-bold text-[#142D60]">
              {t.dashboard.savingStatusTitle}
            </span>
          </div>

          <span
            data-testid="db-connection-badge"
            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
              liveDbConnected
                ? 'border-green-200 bg-green-50 text-[#15803D]'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                liveDbConnected ? 'bg-[#16A34A]' : 'bg-red-600'
              }`}
            />
            {liveDbConnected ? t.dashboard.dbConnected : t.dashboard.dbDisconnected}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <span
            data-testid="save-state-label"
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-semibold self-start ${statusBadgeClass}`}
          >
            {savePhase === 'error' ? (
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{statusText}</span>
          </span>

          <span data-testid="last-saved-label" className="text-slate-600 font-mono-num">
            {t.dashboard.lastSavedLabel}:{' '}
            <strong className="text-[#172033]">
              {lastSavedAt ? formatKarachiDateTime(lastSavedAt, lang) : t.dashboard.notSavedYet}
            </strong>
          </span>
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-sm text-slate-600">
        {t.common.loading}
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#172033]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-e border-slate-200">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200">
          <BrandLogo src={academy.logoUrl} alt={academyTitle} sizeClass="w-8 h-8" />
          <div className="min-w-0">
            <span className="block text-sm font-bold text-[#142D60] truncate">{academyTitle}</span>
            <span className="block text-[10px] font-medium text-[#B48C1D] truncate">
              {academy.taglineEn || t.brandTagline}
            </span>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Student portal navigation">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                activeTab === item.id
                  ? 'bg-[#142D60] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-[#172033]'
              }`}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-2">
          <WhatsAppSupportButton className="w-full" />
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-red-700 hover:bg-red-50 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>{t.studentNav.logout}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:ps-64 flex flex-col min-w-0 pb-24 lg:pb-12">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="lg:hidden">
              <BrandLogo src={academy.logoUrl} alt={academyTitle} sizeClass="w-7 h-7" />
            </div>
            <div className="min-w-0 hidden sm:block">
              <p className="text-sm font-semibold text-[#172033] truncate">
                <span className="text-[#142D60] font-bold">{academyTitle}</span> ·{' '}
                {data?.student.fullName} ·{' '}
                <span className="font-mono-num text-xs text-[#2563EB]">
                  {data?.student.studentCode}
                </span>
              </p>
            </div>
            <select
              value={activeTab}
              onChange={(e) => setActiveTab(e.target.value as StudentTab)}
              aria-label="Student section selector"
              className="lg:hidden rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#142D60] max-w-[150px]"
            >
              {navItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <LanguageSwitcher compact />
            <button
              type="button"
              onClick={logout}
              className="lg:hidden inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
              aria-label={t.studentNav.logout}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
          {error && (
            <div
              role="alert"
              data-testid="student-error-banner"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-700 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {saveToast && (
            <div
              role="status"
              data-testid="student-save-toast"
              className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-xs sm:text-sm font-semibold text-[#15803D] flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
              <span>{saveToast}</span>
            </div>
          )}

          {/* DASHBOARD */}
          {activeTab === 'dashboard' && data && program && todayStats && monthlyReport && (
            <div className="space-y-6">
              {/* Greeting & Date Card */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                  <div className="lg:col-span-8 space-y-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#B48C1D]">
                      {academyTitle} · {lang === 'ur' ? academy.subtitleUr : academy.subtitleEn}
                    </p>
                    <p className="text-sm font-semibold text-[#142D60]">
                      {t.dashboard.assalamuAlaikum} {data.student.fullName}
                    </p>
                    <h1 className="text-xl sm:text-2xl font-bold text-[#172033]">
                      {lang === 'ur' ? todayUrFormatted : todayEnFormatted}
                    </h1>
                    <p className="text-sm text-slate-500">
                      {lang === 'ur' ? todayEnFormatted : todayUrFormatted}
                    </p>
                    <div className="pt-2 flex flex-wrap items-center gap-3 text-xs font-medium text-slate-600">
                      <span className="font-semibold text-[#142D60]">
                        {programDay
                          ? t.dashboard.dayOfProgram.replace('{day}', String(programDay))
                          : t.dashboard.programCompleted}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {t.dashboard.remainingDays}: {monthlyReport.remainingDays}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{lang === 'ur' ? program.titleUr : program.titleEn}</span>
                    </div>
                    <p className="pt-2 text-sm text-[#1E40AF] font-medium">{motivationalText}</p>
                  </div>

                  <div className="lg:col-span-4 flex justify-center lg:justify-end">
                    <CircularProgressRing
                      percentage={todayStats.percentage}
                      label={t.dashboard.dailyProgress}
                      sublabel={`${todayStats.performed}/${todayStats.applicableSlots} · ${t.dashboard.provisional}`}
                    />
                  </div>
                </div>
              </div>

              {/* Progress Overview Metrics */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs text-slate-500">
                    {t.dashboard.dailyProgress} · {t.dashboard.provisional}
                  </p>
                  <p className="mt-1.5 text-2xl font-bold text-[#142D60] tabular-nums">
                    {todayStats.percentage === null ? t.common.na : `${todayStats.percentage}%`}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {todayStats.performed} {t.dashboard.performedPrayers} · {todayStats.notRecorded}{' '}
                    {t.dashboard.unrecordedPrayers}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs text-slate-500">
                    {t.dashboard.weeklyProgress} ·{' '}
                    {currentWeek?.isProvisional ? t.dashboard.provisional : t.dashboard.final}
                  </p>
                  <p className="mt-1.5 text-2xl font-bold text-[#142D60] tabular-nums">
                    {currentWeek?.stats.percentage === null || currentWeek === null
                      ? t.common.na
                      : `${currentWeek.stats.percentage}%`}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {currentWeek?.stats.performed ?? 0}/{currentWeek?.stats.applicableSlots ?? 0}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs text-slate-500">
                    {t.dashboard.monthlyProgress} ·{' '}
                    {monthlyReport.isProvisional ? t.dashboard.provisional : t.dashboard.final}
                  </p>
                  <p className="mt-1.5 text-2xl font-bold text-[#142D60] tabular-nums">
                    {monthlyReport.stats.percentage === null
                      ? t.common.na
                      : `${monthlyReport.stats.percentage}%`}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {monthlyReport.stats.performed}/{monthlyReport.stats.applicableSlots}
                  </p>
                </div>
              </div>

              {/* Today's Salah Interactive Card + Prominent Save Button + Real Saving Status */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div>
                    <h2 className="text-lg font-bold text-[#172033]">{t.studentNav.today}</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {t.dashboard.noPrivateReasonNote}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDate(todayStr);
                      setActiveTab('today');
                    }}
                    className="text-xs font-semibold text-[#2563EB] hover:underline"
                  >
                    {t.common.edit}
                  </button>
                </div>

                <div className="divide-y divide-slate-100">
                  {getPrayerLabels(todayStr).map((prayer) => {
                    const currentStatus = todayStats.prayers[prayer.key];
                    return (
                      <div
                        key={prayer.key}
                        className="py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3">
                          <span className="text-sm font-bold text-[#172033] min-w-[130px]">
                            {lang === 'ur' ? prayer.ur : prayer.en}
                          </span>
                          <span className="text-xs text-slate-400">
                            {lang === 'ur' ? prayer.en : prayer.ur}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                          {STUDENT_ATTENDANCE_STATUSES.map((st) => {
                            const active = currentStatus === st;
                            return (
                              <button
                                key={st}
                                type="button"
                                disabled={saving}
                                onClick={() => handleSelectDraftPrayer(todayStr, prayer.key, st)}
                                className={`min-h-[42px] rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                                  active
                                    ? st === 'performed'
                                      ? 'border-[#16A34A] bg-[#16A34A] text-white shadow-sm'
                                      : st === 'missed'
                                      ? 'border-amber-600 bg-amber-600 text-white shadow-sm'
                                      : 'border-red-600 bg-red-600 text-white shadow-sm'
                                    : 'border-slate-200 bg-[#F8FAFC] text-slate-700 hover:border-slate-300'
                                }`}
                              >
                                <span className="block">{STATUS_LABELS[lang][st]}</span>
                                {st === 'not_applicable' && (
                                  <span className="block mt-0.5 text-[10px] opacity-90">
                                    {lang === 'ur' ? 'صرف لڑکیوں کے لیے' : 'For Girls only'}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-5 pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-slate-500">{t.dashboard.noPrivateReasonNote}</p>
                  <button
                    type="button"
                    data-testid="save-attendance-btn"
                    disabled={saving}
                    onClick={() => handleSaveAttendanceForDate(todayStr)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#142D60] px-6 py-3 text-sm font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50 shadow-sm transition-colors"
                  >
                    <Save className="w-4 h-4" />
                    <span>{saving ? t.dashboard.savingAttendance : t.dashboard.saveAttendance}</span>
                  </button>
                </div>

                {renderSavingStatusCard(todayStr)}
              </div>

              {/* Reminders & Notifications + Direct Support */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex items-center justify-between gap-3 mb-3">
                    <div className="flex items-center gap-2">
                      <Bell className="w-4 h-4 text-[#D4AF37]" />
                      <h3 className="text-sm font-semibold text-[#172033]">
                        {t.dashboard.notificationsTitle}
                      </h3>
                    </div>
                    {data.notifications.some((n) => !n.isRead) && (
                      <button
                        type="button"
                        onClick={handleMarkNotificationsRead}
                        className="text-xs font-semibold text-[#142D60] hover:underline"
                      >
                        {t.dashboard.markAllRead}
                      </button>
                    )}
                  </div>
                  {data.notifications.length === 0 ? (
                    <p className="text-xs text-slate-500">{t.dashboard.noNotifications}</p>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {data.notifications.slice(0, 5).map((n) => (
                        <li key={n.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                          <span className={n.isRead ? 'text-slate-500' : 'text-[#172033] font-medium'}>
                            {lang === 'ur' ? n.messageUr : n.messageEn}
                          </span>
                          <span className="text-slate-400 shrink-0 font-mono-num">
                            {n.createdAt.slice(0, 10)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <h3 className="text-sm font-bold text-[#142D60]">
                      {academyTitle} · {t.studentNav.support}
                    </h3>
                    <p className="text-xs text-slate-600">{t.homeSections.contactSubtitle}</p>
                    <div className="flex flex-wrap gap-3 text-xs font-mono-num font-semibold text-[#142D60]">
                      <a href={toTelHref(academy.phone1)} className="hover:underline">
                        {academy.phone1}
                      </a>
                      <a href={toTelHref(academy.phone2)} className="hover:underline">
                        {academy.phone2}
                      </a>
                    </div>
                    <p className="text-[11px] text-slate-500">{academy.address}</p>
                  </div>
                  <WhatsAppSupportButton className="w-full" />
                </div>
              </div>
            </div>
          )}

          {/* TODAY'S SALAH ATTENDANCE (DEDICATED) */}
          {activeTab === 'today' && data && program && activeDateStats && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
                  <div>
                    <h1 className="text-xl font-bold text-[#172033]">
                      {formatKarachiDate(activeDate, lang).fullDate}
                    </h1>
                    <p className="text-xs text-slate-500 mt-1">
                      {activeDate === todayStr
                        ? `${academyTitle} · ${t.dashboard.provisional}`
                        : formatKarachiDate(activeDate, lang === 'ur' ? 'en' : 'ur').fullDate}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <input
                      type="date"
                      value={activeDate}
                      min={program.startDate}
                      max={todayStr}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      aria-label={t.common.date}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-num bg-white"
                    />
                    <span className="text-lg font-bold text-[#142D60] tabular-nums">
                      {activeDateStats.percentage === null
                        ? t.common.na
                        : `${activeDateStats.percentage}%`}
                    </span>
                  </div>
                </div>

                {!editPermission.allowed && (
                  <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 flex items-center gap-2">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>
                      {editPermission.reason === 'future_date'
                        ? t.dashboard.futureLocked
                        : t.dashboard.pastLocked}
                    </span>
                  </div>
                )}

                <div className="mt-4 divide-y divide-slate-100">
                  {getPrayerLabels(activeDate).map((prayer) => {
                    const currentStatus = activeDateStats.prayers[prayer.key];
                    return (
                      <div
                        key={prayer.key}
                        className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                      >
                        <div>
                          <p className="text-base font-bold text-[#172033]">
                            {lang === 'ur' ? prayer.ur : prayer.en}
                          </p>
                          <p className="text-xs text-slate-500">
                            {lang === 'ur' ? prayer.en : prayer.ur}
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {STUDENT_ATTENDANCE_STATUSES.map((st) => {
                            const active = currentStatus === st;
                            return (
                              <button
                                key={st}
                                type="button"
                                disabled={!editPermission.allowed || saving}
                                onClick={() => handleSelectDraftPrayer(activeDate, prayer.key, st)}
                                className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-50 ${
                                  active
                                    ? st === 'performed'
                                      ? 'border-[#16A34A] bg-[#16A34A] text-white shadow-sm'
                                      : st === 'missed'
                                      ? 'border-amber-600 bg-amber-600 text-white shadow-sm'
                                      : 'border-red-600 bg-red-600 text-white shadow-sm'
                                    : 'border-slate-200 bg-[#F8FAFC] text-slate-700 hover:border-slate-300'
                                }`}
                              >
                                <span className="block">{STATUS_LABELS[lang][st]}</span>
                                {st === 'not_applicable' && (
                                  <span className="block mt-0.5 text-[10px] opacity-90">
                                    {lang === 'ur' ? 'صرف لڑکیوں کے لیے' : 'For Girls only'}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-6 pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-slate-500">{t.dashboard.noPrivateReasonNote}</p>
                  <button
                    type="button"
                    data-testid="save-attendance-btn-today"
                    disabled={!editPermission.allowed || saving}
                    onClick={() => handleSaveAttendanceForDate(activeDate)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#142D60] px-6 py-3 text-sm font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50 shadow-sm transition-colors"
                  >
                    <Save className="w-4 h-4" />
                    <span>{saving ? t.dashboard.savingAttendance : t.dashboard.saveAttendance}</span>
                  </button>
                </div>

                {renderSavingStatusCard(activeDate)}
              </div>
            </div>
          )}

          {/* 30-DAY ATTENDANCE CALENDAR */}
          {activeTab === 'calendar' && data && program && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-xl font-bold text-[#172033]">{t.studentNav.calendar}</h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {lang === 'ur' ? program.titleUr : program.titleEn} · 30 {t.common.day} (150{' '}
                    {lang === 'ur' ? 'نمازیں' : 'slots'})
                  </p>
                </div>

                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 self-start">
                  <button
                    type="button"
                    onClick={() => setCalendarMode('table')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                      calendarMode === 'table' ? 'bg-white text-[#142D60] shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {t.dashboard.tableView}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalendarMode('grid')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                      calendarMode === 'grid' ? 'bg-white text-[#142D60] shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {t.dashboard.calendarView}
                  </button>
                </div>
              </div>

              {calendarMode === 'table' ? (
                <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs sm:text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-3 px-3 text-start font-semibold">{t.common.day}</th>
                          <th className="py-3 px-3 text-start font-semibold">{t.common.date}</th>
                          <th className="py-3 px-3 text-center font-semibold">{lang === 'ur' ? 'فجر' : 'Fajr'}</th>
                          <th className="py-3 px-3 text-center font-semibold">{lang === 'ur' ? 'ظہر / جمعہ' : "Dhuhr/Jumu'ah"}</th>
                          <th className="py-3 px-3 text-center font-semibold">{lang === 'ur' ? 'عصر' : 'Asr'}</th>
                          <th className="py-3 px-3 text-center font-semibold">{lang === 'ur' ? 'مغرب' : 'Maghrib'}</th>
                          <th className="py-3 px-3 text-center font-semibold">{lang === 'ur' ? 'عشاء' : 'Isha'}</th>
                          <th className="py-3 px-3 text-end font-semibold">{t.common.progress}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {getProgramSchedule(program.startDate, todayStr).map((item) => {
                          const daySum = calculateDayStats(
                            item.date,
                            todayStr,
                            draftAttendance[item.date],
                            item.dayNumber
                          );
                          return (
                            <tr
                              key={item.date}
                              onClick={() => {
                                if (!item.isFuture) {
                                  setSelectedDate(item.date);
                                  setActiveTab('today');
                                }
                              }}
                              className={`${
                                item.isToday
                                  ? 'bg-blue-50/70 font-semibold'
                                  : item.isFuture
                                  ? 'bg-slate-50/50 text-slate-400'
                                  : 'hover:bg-slate-50 cursor-pointer'
                              }`}
                            >
                              <td className="py-2.5 px-3 font-mono-num">
                                {item.dayNumber}
                                {item.isToday && (
                                  <span className="ms-1.5 text-[10px] text-[#142D60] font-semibold">
                                    • {lang === 'ur' ? 'آج' : 'Today'}
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                {formatKarachiDate(item.date, lang).shortDate}
                                {item.isFriday && (
                                  <span className="ms-1.5 text-[11px] text-[#B48C1D] font-medium">
                                    ({lang === 'ur' ? 'جمعہ' : 'Fri'})
                                  </span>
                                )}
                              </td>
                              {PRAYER_KEYS.map((pk) => (
                                <td key={pk} className="py-2.5 px-3 text-center">
                                  <StatusIndicator
                                    status={item.isFuture ? 'future' : daySum.prayers[pk]}
                                    compact
                                  />
                                </td>
                              ))}
                              <td className="py-2.5 px-3 text-end font-mono-num font-semibold text-[#142D60]">
                                {item.isFuture ? (
                                  <span className="inline-flex items-center justify-end">
                                    <Lock className="w-3.5 h-3.5 text-slate-400" />
                                  </span>
                                ) : daySum.percentage === null ? (
                                  t.common.na
                                ) : (
                                  `${daySum.percentage}%`
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-6 gap-3">
                  {getProgramSchedule(program.startDate, todayStr).map((item) => {
                    const daySum = calculateDayStats(
                      item.date,
                      todayStr,
                      draftAttendance[item.date],
                      item.dayNumber
                    );
                    return (
                      <button
                        key={item.date}
                        type="button"
                        disabled={item.isFuture}
                        onClick={() => {
                          setSelectedDate(item.date);
                          setActiveTab('today');
                        }}
                        className={`rounded-xl border p-3.5 text-start transition-colors ${
                          item.isToday
                            ? 'border-[#142D60] bg-blue-50/60'
                            : item.isFuture
                            ? 'border-slate-200 bg-slate-50 opacity-65 cursor-not-allowed'
                            : 'border-slate-200 bg-white hover:border-[#142D60]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono-num font-bold text-[#142D60]">
                            {t.common.day} {item.dayNumber}
                          </span>
                          {item.isFuture ? (
                            <Lock className="w-3.5 h-3.5 text-slate-400" />
                          ) : (
                            <span className="font-mono-num font-semibold text-[#172033]">
                              {daySum.percentage === null ? t.common.na : `${daySum.percentage}%`}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500 truncate">
                          {formatKarachiDate(item.date, lang).shortDate}
                        </p>
                        {!item.isFuture && (
                          <div className="mt-2.5 flex items-center justify-between gap-1">
                            {PRAYER_KEYS.map((pk) => (
                              <StatusIndicator key={pk} status={daySum.prayers[pk]} compact />
                            ))}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ATTENDANCE HISTORY & PROGRAM ARCHIVE */}
          {activeTab === 'history' && data && monthlyReport && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h1 className="text-xl font-bold text-[#172033]">{t.studentNav.history}</h1>
                {data.programs.length > 0 && (
                  <select
                    value={selectedProgramId || program?.id || ''}
                    onChange={(e) => setSelectedProgramId(e.target.value)}
                    aria-label="Select 30-day program"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
                  >
                    {data.programs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {lang === 'ur' ? p.titleUr : p.titleEn} ({p.startDate})
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <StudentMonthlyReportView monthlyReport={monthlyReport} />
            </div>
          )}

          {/* WEEKLY REPORT */}
          {activeTab === 'weekly' && monthlyReport && (
            <StudentWeeklyReportView weeklyReports={monthlyReport.weeklyReports} />
          )}

          {/* MONTHLY REPORT */}
          {activeTab === 'monthly' && monthlyReport && (
            <StudentMonthlyReportView monthlyReport={monthlyReport} />
          )}

          {/* ACADEMY SUPPORT & CONTACT */}
          {activeTab === 'support' && (
            <div className="max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
              <div className="flex items-center gap-3 pb-4 border-b border-slate-200">
                <BrandLogo src={academy.logoUrl} alt={academyTitle} sizeClass="w-11 h-11" />
                <div>
                  <h1 className="text-xl font-bold text-[#142D60]">
                    {academyTitle} — {t.studentNav.support}
                  </h1>
                  <p className="text-xs text-slate-500 mt-0.5">{t.homeSections.contactSubtitle}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#142D60]">
                    <Phone className="w-4 h-4 text-[#2563EB]" />
                    <span>{t.homeSections.phoneLabel}</span>
                  </div>
                  <div className="flex flex-col gap-1.5 text-sm font-mono-num font-semibold">
                    <a
                      href={toTelHref(academy.phone1)}
                      className="text-[#142D60] hover:text-[#2563EB] hover:underline"
                    >
                      {academy.phone1}
                    </a>
                    <a
                      href={toTelHref(academy.phone2)}
                      className="text-[#142D60] hover:text-[#2563EB] hover:underline"
                    >
                      {academy.phone2}
                    </a>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#142D60]">
                    <MapPin className="w-4 h-4 text-[#D4AF37]" />
                    <span>{t.homeSections.addressLabel}</span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                    {academy.address}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <WhatsAppSupportButton />
                <WhatsAppSupportButton secondary />
              </div>
            </div>
          )}

          {/* PROFILE & SETTINGS */}
          {(activeTab === 'profile' || activeTab === 'settings') && data && (
            <div className="max-w-2xl space-y-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-6">
                <h1 className="text-xl font-bold text-[#172033]">
                  {activeTab === 'profile' ? t.studentNav.profile : t.studentNav.settings}
                </h1>
                <p className="text-xs text-slate-500 mt-1">
                  {data.student.studentCode} · {data.student.maskedMobile} ·{' '}
                  {lang === 'ur' ? 'اندراج:' : 'Enrolled:'} {data.student.createdAt.slice(0, 10)}
                </p>

                <form onSubmit={handleSaveProfile} className="mt-6 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {t.auth.fullName}
                    </label>
                    <input
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {t.auth.preferredLanguage}
                    </label>
                    <select
                      value={editLang}
                      onChange={(e) => setEditLang(e.target.value === 'ur' ? 'ur' : 'en')}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
                    >
                      <option value="en">English</option>
                      <option value="ur">اردو (Urdu)</option>
                    </select>
                  </div>

                  {data.student.isMinor && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {t.auth.guardianName}
                      </label>
                      <input
                        type="text"
                        value={editGuardian}
                        onChange={(e) => setEditGuardian(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
                      />
                    </div>
                  )}

                  <div className="pt-3 border-t border-slate-100 space-y-3">
                    <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editReminders}
                        onChange={(e) => setEditReminders(e.target.checked)}
                        className="rounded border-slate-300 text-[#142D60]"
                      />
                      <span>
                        {lang === 'ur'
                          ? 'روزانہ نماز یاددہانی اور ہفتہ وار رپورٹس فعال کریں'
                          : 'Enable daily Salah reminders & weekly report notifications'}
                      </span>
                    </label>

                    {editReminders && (
                      <div className="max-w-xs">
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {lang === 'ur' ? 'یاددہانی کا وقت (پاکستان)' : 'Reminder Time (Asia/Karachi)'}
                        </label>
                        <input
                          type="time"
                          value={editReminderTime}
                          onChange={(e) => setEditReminderTime(e.target.value)}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                        />
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-lg bg-[#142D60] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                  >
                    {saving ? t.common.loading : t.common.save}
                  </button>
                </form>

                <div className="mt-8 pt-6 border-t border-slate-200">
                  {!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="text-xs font-semibold text-red-600 hover:underline"
                    >
                      {t.common.deleteAccount}
                    </button>
                  ) : (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-3">
                      <p className="text-xs text-red-800 font-medium">{t.common.deleteConfirm}</p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={handleDeleteAccount}
                          className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700"
                        >
                          {t.common.deleteAccount}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
                        >
                          {t.common.cancel}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>

        {/* Mobile Bottom Navigation (Compact <= 15% viewport height) */}
        <nav
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-14 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 items-center"
          aria-label="Mobile student navigation"
        >
          {[
            {
              id: 'dashboard' as StudentTab,
              label: lang === 'ur' ? 'ڈیش بورڈ' : 'Home',
              icon: <LayoutDashboard className="w-4 h-4" />,
            },
            {
              id: 'today' as StudentTab,
              label: lang === 'ur' ? 'نماز' : 'Salah',
              icon: <Clock className="w-4 h-4" />,
            },
            {
              id: 'calendar' as StudentTab,
              label: lang === 'ur' ? 'کیلنڈر' : 'Calendar',
              icon: <CalendarRange className="w-4 h-4" />,
            },
            {
              id: 'weekly' as StudentTab,
              label: lang === 'ur' ? 'رپورٹس' : 'Reports',
              icon: <BarChart3 className="w-4 h-4" />,
            },
            {
              id: 'support' as StudentTab,
              label: lang === 'ur' ? 'رابطہ' : 'Support',
              icon: <MessageCircle className="w-4 h-4" />,
            },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center h-full px-1 ${
                activeTab === item.id ? 'text-[#142D60] font-semibold' : 'text-slate-500'
              }`}
            >
              {item.icon}
              <span className="text-[11px] mt-0.5 leading-tight whitespace-nowrap">{item.label}</span>
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
};

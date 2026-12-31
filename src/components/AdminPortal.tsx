import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  CalendarCog,
  CalendarDays,
  CheckCircle2,
  Database,
  Download,
  FileBarChart2,
  HardDriveDownload,
  History,
  LayoutDashboard,
  LogOut,
  Search,
  Settings,
  Shield,
  UserPlus,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  addDays,
  formatKarachiDateTime,
  PRAYER_KEYS,
  type PrayerKey,
} from '../utils/salahLogic';
import { AdminExportView } from './AdminExportView';
import { AdminStudentProfile } from './AdminStudentProfile';
import { PWAInstallButton } from './PWAInstallButton';
import { BrandLogo, LanguageSwitcher, StatusIndicator } from './SharedUI';

type AdminTab =
  | 'dashboard'
  | 'students'
  | 'add_student'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'programs'
  | 'history'
  | 'data_management'
  | 'export'
  | 'academy_settings'
  | 'account';

interface AdminOverview {
  todayKarachi: string;
  program: {
    id: string;
    titleEn: string;
    titleUr: string;
    startDate: string;
    endDate: string;
    isActive: boolean;
    allowPastStudentEdits: boolean;
    pastEditWindowDays: number;
  } | null;
  kpis: {
    totalStudents: number;
    activeStudents: number;
    pendingStudents: number;
    todaySubmissions: number;
    pendingSubmissions: number;
    totalPerformedPrayers: number;
    overallDailyPercentage: number | null;
    overallWeeklyPercentage: number | null;
    overallMonthlyPercentage: number | null;
    elapsedDays: number;
    remainingDays: number;
  };
  prayerBreakdown: Record<PrayerKey, { performed: number; applicable: number; percentage: number | null }>;
  dailyTrend: Array<{ dayNumber: number; date: string; performed: number; missed: number; percentage: number }>;
}

interface StudentListResponse {
  items: Array<{
    id: string;
    studentCode: string;
    fullName: string;
    maskedMobile: string;
    preferredLanguage: 'en' | 'ur';
    status: 'active' | 'pending' | 'inactive';
    registrationDate: string;
    lastSubmissionAt: string | null;
    todaySummary: {
      prayers: Record<PrayerKey, 'performed' | 'missed' | 'not_recorded' | 'not_applicable'>;
    };
    hasSubmittedDay: boolean;
    dailyPercentage: number | null;
    weeklyPercentage: number | null;
    monthlyPercentage: number | null;
  }>;
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  targetDate: string;
}

interface DatabaseStatusPayload {
  dbConnected: boolean;
  engine: string;
  dbFileSizeBytes: number;
  lastBackupAt: string | null;
  counts: {
    students: number;
    programs: number;
    attendanceRecords: number;
    enrollments: number;
    auditLogs: number;
  };
  backups: Array<{
    id: string;
    filename: string;
    sizeBytes: number;
    createdBySlot: string;
    createdAt: string;
  }>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const AdminPortal: React.FC = () => {
  const { lang, t, user, token, apiFetch, logout, academy, refreshPublicContext } = useApp();
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [exportStudentId, setExportStudentId] = useState<string>('');

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [studentList, setStudentList] = useState<StudentListResponse | null>(null);
  const [programs, setPrograms] = useState<
    Array<{
      id: string;
      titleEn: string;
      titleUr: string;
      startDate: string;
      endDate: string;
      isActive: boolean;
      allowPastStudentEdits: boolean;
      pastEditWindowDays: number;
      enrolledCount: number;
    }>
  >([]);
  const [auditLogs, setAuditLogs] = useState<
    Array<{
      id: string;
      admin_slot: string;
      action: string;
      target_type: string;
      target_id: string;
      reason: string;
      created_at: string;
    }>
  >([]);
  const [dbStatus, setDbStatus] = useState<DatabaseStatusPayload | null>(null);
  const [creatingBackup, setCreatingBackup] = useState(false);

  // Filters for Student Management Table
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [submissionFilter, setSubmissionFilter] = useState('all');
  const [perfFilter, setPerfFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [weekFilter, setWeekFilter] = useState('current');
  const [programFilter, setProgramFilter] = useState('');
  const [page, setPage] = useState(1);

  // Add Student form
  const [newStuName, setNewStuName] = useState('');
  const [newStuMobile, setNewStuMobile] = useState('');
  const [newStuLang, setNewStuLang] = useState<'en' | 'ur'>('en');
  const [newStuMinor, setNewStuMinor] = useState(false);
  const [newStuGuardian, setNewStuGuardian] = useState('');
  const [newStuStatus, setNewStuStatus] = useState<'active' | 'pending'>('active');

  // New Program form
  const [progTitleEn, setProgTitleEn] = useState('');
  const [progTitleUr, setProgTitleUr] = useState('');
  const [progStart, setProgStart] = useState('');
  const [progEnd, setProgEnd] = useState('');
  const [progAllowPast, setProgAllowPast] = useState(true);
  const [progWindowDays, setProgWindowDays] = useState(2);
  const [editingProgramId, setEditingProgramId] = useState<string | null>(null);
  const [editProgTitleEn, setEditProgTitleEn] = useState('');
  const [editProgTitleUr, setEditProgTitleUr] = useState('');
  const [editProgStart, setEditProgStart] = useState('');
  const [editProgEnd, setEditProgEnd] = useState('');
  const [editProgAllowPast, setEditProgAllowPast] = useState(true);
  const [editProgWindowDays, setEditProgWindowDays] = useState(2);

  // Academy Settings form
  const [setNameEn, setSetNameEn] = useState('');
  const [setNameUr, setSetNameUr] = useState('');
  const [setTaglineEn, setSetTaglineEn] = useState('');
  const [setTaglineUr, setSetTaglineUr] = useState('');
  const [setSubtitleEn, setSetSubtitleEn] = useState('');
  const [setSubtitleUr, setSetSubtitleUr] = useState('');
  const [setPhone1, setSetPhone1] = useState('');
  const [setPhone2, setSetPhone2] = useState('');
  const [setWhatsappPrimary, setSetWhatsappPrimary] = useState('');
  const [setWhatsappSecondary, setSetWhatsappSecondary] = useState('');
  const [setAddress, setSetAddress] = useState('');
  const [setLogoUrl, setSetLogoUrl] = useState('');
  const [setDailyRem, setSetDailyRem] = useState(true);
  const [setWeeklyNotify, setSetWeeklyNotify] = useState(true);
  const [setRetentionDays, setSetRetentionDays] = useState(365);

  // Account Settings form
  const [accDisplayName, setAccDisplayName] = useState(user?.displayName || '');
  const [accMobileNumber, setAccMobileNumber] = useState('');
  const [accNewPassword, setAccNewPassword] = useState('');
  const [accRecoveryCode, setAccRecoveryCode] = useState('');

  const [toast, setToast] = useState('');
  const [error, setError] = useState('');

  const loadCoreData = useCallback(async () => {
    try {
      const qs = programFilter ? `?programId=${encodeURIComponent(programFilter)}` : '';
      const [ov, progs, settings] = await Promise.all([
        apiFetch<AdminOverview>(`/api/admin/overview${qs}`),
        apiFetch<typeof programs>('/api/admin/programs'),
        apiFetch<{
          academyNameEn: string;
          academyNameUr: string;
          logoUrl: string;
          taglineEn: string;
          taglineUr: string;
          subtitleEn: string;
          subtitleUr: string;
          phone1: string;
          phone2: string;
          whatsappPrimary: string;
          whatsappSecondary: string;
          address: string;
          dailyReminderDefault: boolean;
          weeklyReportNotify: boolean;
          retentionDays: number;
        }>('/api/admin/settings'),
      ]);
      setOverview(ov);
      setPrograms(progs);
      setSetNameEn(settings.academyNameEn);
      setSetNameUr(settings.academyNameUr);
      setSetTaglineEn(settings.taglineEn || 'We Build Confidence');
      setSetTaglineUr(settings.taglineUr || 'ہم اعتماد کی تعمیر کرتے ہیں');
      setSetSubtitleEn(settings.subtitleEn || 'Salah Attendance & Student Monitoring System');
      setSetSubtitleUr(settings.subtitleUr || 'نظامِ پابندیِ نماز و نگرانیِ طلبہ');
      setSetPhone1(settings.phone1 || '0349-4977739');
      setSetPhone2(settings.phone2 || '0316-4018523');
      setSetWhatsappPrimary(settings.whatsappPrimary || '923494977739');
      setSetWhatsappSecondary(settings.whatsappSecondary || '923164018523');
      setSetAddress(
        settings.address ||
          'R-Block Main Market, Plaza No. R-222, Lahore Motorway City, Lahore, Pakistan.'
      );
      setSetLogoUrl(settings.logoUrl);
      setSetDailyRem(settings.dailyReminderDefault);
      setSetWeeklyNotify(settings.weeklyReportNotify);
      setSetRetentionDays(settings.retentionDays);
      if (!dateFilter && ov.todayKarachi) setDateFilter(ov.todayKarachi);
      if (!progStart && ov.todayKarachi) {
        setProgStart(ov.todayKarachi);
        setProgEnd(addDays(ov.todayKarachi, 29));
      }
    } catch (err: any) {
      setError(err.message);
    }
  }, [apiFetch, programFilter, dateFilter, progStart]);

  const loadStudents = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: '10',
        status: statusFilter,
        submission: submissionFilter,
        performance: perfFilter,
        week: weekFilter,
        ...(search ? { search } : {}),
        ...(dateFilter ? { date: dateFilter } : {}),
        ...(programFilter ? { programId: programFilter } : {}),
      });
      const res = await apiFetch<StudentListResponse>(`/api/admin/students?${params}`);
      setStudentList(res);
    } catch (err: any) {
      setError(err.message);
    }
  }, [apiFetch, page, statusFilter, submissionFilter, perfFilter, weekFilter, search, dateFilter, programFilter]);

  const loadAuditLogs = useCallback(async () => {
    try {
      const logs = await apiFetch<typeof auditLogs>('/api/admin/audit-logs');
      setAuditLogs(logs);
    } catch (err: any) {
      setError(err.message);
    }
  }, [apiFetch]);

  const loadDatabaseStatus = useCallback(async () => {
    try {
      const status = await apiFetch<DatabaseStatusPayload>('/api/admin/database/status');
      setDbStatus(status);
    } catch (err: any) {
      setError(err.message);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadCoreData();
  }, [loadCoreData]);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  useEffect(() => {
    if (activeTab === 'history') loadAuditLogs();
    if (activeTab === 'data_management') loadDatabaseStatus();
  }, [activeTab, loadAuditLogs, loadDatabaseStatus]);

  const notifySaved = (msg: string = t.dashboard.savedSuccess) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const handleQuickApproveOrToggle = async (
    id: string,
    nextStatus: 'active' | 'inactive'
  ) => {
    setError('');
    try {
      await apiFetch(`/api/admin/students/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, reason: `Status changed to ${nextStatus}` }),
      });
      notifySaved();
      await Promise.all([loadStudents(), loadCoreData()]);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDeleteStudent = async (student: { id: string; fullName: string }) => {
    if (!window.confirm(
      lang === 'ur'
        ? `${student.fullName} اور اس کا تمام ڈیٹا مستقل طور پر حذف کریں؟`
        : `Permanently delete ${student.fullName} and all related data?`
    )) return;
    setError('');
    try {
      await apiFetch(`/api/admin/students/${student.id}`, { method: 'DELETE' });
      notifySaved(lang === 'ur' ? 'طالب علم مستقل طور پر حذف ہو گیا' : 'Student permanently deleted');
      await Promise.all([loadStudents(), loadCoreData()]);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/admin/students', {
        method: 'POST',
        body: JSON.stringify({
          fullName: newStuName,
          mobileNumber: newStuMobile,
          preferredLanguage: newStuLang,
          isMinor: newStuMinor,
          guardianName: newStuGuardian,
          guardianConsent: newStuMinor,
          status: newStuStatus,
        }),
      });
      setNewStuName('');
      setNewStuMobile('');
      setNewStuGuardian('');
      notifySaved();
      await Promise.all([loadStudents(), loadCoreData()]);
      setActiveTab('students');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleStartNewProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/admin/programs', {
        method: 'POST',
        body: JSON.stringify({
          titleEn: progTitleEn,
          titleUr: progTitleUr,
          startDate: progStart,
          endDate: progEnd,
          allowPastStudentEdits: progAllowPast,
          pastEditWindowDays: progWindowDays,
        }),
      });
      setProgTitleEn('');
      setProgTitleUr('');
      setProgEnd('');
      notifySaved();
      await loadCoreData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleToggleProgramPolicy = async (
    progId: string,
    allowPastStudentEdits: boolean,
    pastEditWindowDays: number
  ) => {
    setError('');
    try {
      await apiFetch(`/api/admin/programs/${progId}`, {
        method: 'PATCH',
        body: JSON.stringify({ allowPastStudentEdits, pastEditWindowDays }),
      });
      notifySaved();
      await loadCoreData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleStartEditingProgram = (p: {
    id: string;
    titleEn: string;
    titleUr: string;
    startDate: string;
    endDate: string;
    allowPastStudentEdits: boolean;
    pastEditWindowDays: number;
  }) => {
    setEditingProgramId(p.id);
    setEditProgTitleEn(p.titleEn);
    setEditProgTitleUr(p.titleUr);
    setEditProgStart(p.startDate);
    setEditProgEnd(p.endDate);
    setEditProgAllowPast(p.allowPastStudentEdits);
    setEditProgWindowDays(p.pastEditWindowDays);
  };

  const handleSaveProgram = async (e: React.FormEvent, programId: string) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch(`/api/admin/programs/${programId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          titleEn: editProgTitleEn,
          titleUr: editProgTitleUr,
          startDate: editProgStart,
          endDate: editProgEnd,
          allowPastStudentEdits: editProgAllowPast,
          pastEditWindowDays: editProgWindowDays,
        }),
      });
      setEditingProgramId(null);
      notifySaved();
      await loadCoreData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDeleteProgram = async (program: { id: string; titleEn: string; titleUr: string }) => {
    const title = lang === 'ur' ? program.titleUr : program.titleEn;
    if (!window.confirm(
      lang === 'ur'
        ? `${title} اور اس سے متعلق تمام حاضری کا ڈیٹا مستقل طور پر حذف کریں؟`
        : `Permanently delete ${title} and all related attendance and enrollment data?`
    )) return;
    setError('');
    try {
      await apiFetch(`/api/admin/programs/${program.id}`, { method: 'DELETE' });
      notifySaved(lang === 'ur' ? 'پروگرام مستقل طور پر حذف ہو گیا' : 'Program permanently deleted');
      await loadCoreData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSaveAcademySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          academyNameEn: setNameEn,
          academyNameUr: setNameUr,
          taglineEn: setTaglineEn,
          taglineUr: setTaglineUr,
          subtitleEn: setSubtitleEn,
          subtitleUr: setSubtitleUr,
          phone1: setPhone1,
          phone2: setPhone2,
          whatsappPrimary: setWhatsappPrimary,
          whatsappSecondary: setWhatsappSecondary,
          address: setAddress,
          logoUrl: setLogoUrl,
          dailyReminderDefault: setDailyRem,
          weeklyReportNotify: setWeeklyNotify,
          retentionDays: setRetentionDays,
        }),
      });
      notifySaved();
      await Promise.all([refreshPublicContext(), loadCoreData()]);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleSaveAdminAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/admin/account', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: accDisplayName,
          ...(accMobileNumber.trim() ? { mobileNumber: accMobileNumber.trim() } : {}),
          ...(accNewPassword ? { newPassword: accNewPassword } : {}),
          ...(accRecoveryCode.trim() ? { recoveryCode: accRecoveryCode.trim() } : {}),
        }),
      });
      setAccNewPassword('');
      setAccMobileNumber('');
      setAccRecoveryCode('');
      notifySaved();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleCreateDatabaseBackup = async () => {
    setError('');
    setCreatingBackup(true);
    try {
      await apiFetch('/api/admin/database/backup', { method: 'POST' });
      notifySaved(t.admin.backupSuccess);
      await loadDatabaseStatus();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleDownloadBackupFile = async (backupId: string, filename: string) => {
    setError('');
    try {
      const headers = new Headers();
      if (token) headers.set('Authorization', `Bearer ${token}`);
      const res = await fetch(`/api/admin/database/backups/${encodeURIComponent(backupId)}/download`, {
        headers,
      });
      if (!res.ok) throw new Error('Failed to download backup snapshot.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const adminNavItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: t.adminNav.dashboard, icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'students', label: t.adminNav.students, icon: <Users className="w-4 h-4" /> },
    { id: 'add_student', label: t.adminNav.addStudent, icon: <UserPlus className="w-4 h-4" /> },
    { id: 'daily', label: t.adminNav.dailyAttendance, icon: <CalendarDays className="w-4 h-4" /> },
    { id: 'weekly', label: t.adminNav.weeklyReports, icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'monthly', label: t.adminNav.monthlyReports, icon: <FileBarChart2 className="w-4 h-4" /> },
    { id: 'programs', label: t.adminNav.programs, icon: <CalendarCog className="w-4 h-4" /> },
    { id: 'history', label: t.adminNav.history, icon: <History className="w-4 h-4" /> },
    { id: 'data_management', label: t.adminNav.dataManagement, icon: <Database className="w-4 h-4" /> },
    { id: 'export', label: t.adminNav.exportReports, icon: <Download className="w-4 h-4" /> },
    { id: 'academy_settings', label: t.adminNav.academySettings, icon: <Settings className="w-4 h-4" /> },
    { id: 'account', label: t.adminNav.accountSettings, icon: <Shield className="w-4 h-4" /> },
  ];

  const academyTitle = academy.academyNameEn || t.brandName;

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#172033]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-e border-slate-200">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200">
          <BrandLogo src={academy.logoUrl} alt={academyTitle} sizeClass="w-8 h-8" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#142D60] truncate">{academyTitle}</p>
            <p className="text-[11px] text-slate-500 truncate">{user?.displayName}</p>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Administrator navigation">
          {adminNavItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSelectedStudentId(null);
                setActiveTab(item.id);
              }}
              className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                activeTab === item.id && !selectedStudentId
                  ? 'bg-[#142D60] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-[#172033]'
              }`}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-200">
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
          >
            <LogOut className="w-4 h-4" />
            <span>{t.adminNav.logout}</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 lg:ps-64 flex flex-col min-w-0 pb-16">
        <header className="no-print sticky top-0 z-20 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="lg:hidden">
              <BrandLogo src={academy.logoUrl} alt={academyTitle} sizeClass="w-7 h-7" />
            </div>
            <select
              value={activeTab}
              onChange={(e) => {
                setSelectedStudentId(null);
                setActiveTab(e.target.value as AdminTab);
              }}
              aria-label="Admin section selector"
              className="lg:hidden rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#142D60] max-w-[160px]"
            >
              {adminNavItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
            <span className="hidden sm:inline text-xs font-semibold text-[#142D60] truncate">
              {academyTitle} · {user?.slot === 'head_admin_2' ? t.auth.adminSlot2 : t.auth.adminSlot1}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <LanguageSwitcher compact />
            <button
              type="button"
              onClick={logout}
              className="lg:hidden rounded-lg border border-slate-200 p-2 text-slate-600"
              aria-label={t.adminNav.logout}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
          {error && (
            <div className="no-print rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-700">
              {error}
            </div>
          )}
          {toast && (
            <div className="no-print rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-xs sm:text-sm font-semibold text-[#15803D] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
              <span>{toast}</span>
            </div>
          )}

          {/* INDIVIDUAL STUDENT PROFILE ROUTE */}
          {selectedStudentId ? (
            <AdminStudentProfile
              studentId={selectedStudentId}
              onBack={() => setSelectedStudentId(null)}
              onExportStudent={(sid) => {
                setSelectedStudentId(null);
                setExportStudentId(sid);
                setActiveTab('export');
              }}
            />
          ) : (
            <>
              {/* ADMIN DASHBOARD OVERVIEW */}
              {activeTab === 'dashboard' && overview && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-[#B48C1D]">
                        {academyTitle} · {academy.taglineEn || t.brandTagline}
                      </p>
                      <h1 className="text-xl sm:text-2xl font-bold text-[#172033]">
                        {academyTitle} — {t.adminNav.dashboard}
                      </h1>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {overview.program
                          ? `${lang === 'ur' ? overview.program.titleUr : overview.program.titleEn} · ${
                              overview.kpis.elapsedDays
                            }/30 ${t.common.day}`
                          : ''}
                      </p>
                    </div>
                    {programs.length > 0 && (
                      <select
                        value={programFilter || overview.program?.id || ''}
                        onChange={(e) => setProgramFilter(e.target.value)}
                        aria-label="Program filter"
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
                      >
                        {programs.map((p) => (
                          <option key={p.id} value={p.id}>
                            {lang === 'ur' ? p.titleUr : p.titleEn}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* 9 Analytics KPI Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <p className="text-xs text-slate-500">{t.admin.totalStudents}</p>
                      <p className="mt-1 text-2xl font-bold text-[#172033] tabular-nums">
                        {overview.kpis.totalStudents}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <p className="text-xs text-slate-500">{t.admin.activeStudents}</p>
                      <p className="mt-1 text-2xl font-bold text-[#142D60] tabular-nums">
                        {overview.kpis.activeStudents}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <p className="text-xs text-slate-500">{t.admin.todaySubmissions}</p>
                      <p className="mt-1 text-2xl font-bold text-[#16A34A] tabular-nums">
                        {overview.kpis.todaySubmissions}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <p className="text-xs text-slate-500">{t.admin.pendingSubmissions}</p>
                      <p className="mt-1 text-2xl font-bold text-amber-600 tabular-nums">
                        {overview.kpis.pendingSubmissions}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <p className="text-xs text-slate-500">{t.admin.totalPerformed}</p>
                      <p className="mt-1 text-2xl font-bold text-[#142D60] tabular-nums">
                        {overview.kpis.totalPerformedPrayers}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <p className="text-xs text-slate-500">{t.admin.overallDaily}</p>
                      <p className="mt-1 text-2xl font-bold text-[#142D60] tabular-nums">
                        {overview.kpis.overallDailyPercentage === null
                          ? t.common.na
                          : `${overview.kpis.overallDailyPercentage}%`}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <p className="text-xs text-slate-500">{t.admin.overallWeekly}</p>
                      <p className="mt-1 text-2xl font-bold text-[#142D60] tabular-nums">
                        {overview.kpis.overallWeeklyPercentage === null
                          ? t.common.na
                          : `${overview.kpis.overallWeeklyPercentage}%`}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <p className="text-xs text-slate-500">{t.admin.overallMonthly}</p>
                      <p className="mt-1 text-2xl font-bold text-[#142D60] tabular-nums">
                        {overview.kpis.overallMonthlyPercentage === null
                          ? t.common.na
                          : `${overview.kpis.overallMonthlyPercentage}%`}
                      </p>
                    </div>
                    <div className="col-span-2 sm:col-span-1 rounded-xl border border-slate-200 bg-white p-4">
                      <p className="text-xs text-slate-500">
                        {lang === 'ur' ? 'پروگرام کا فعال دن' : 'Active Program Progress'}
                      </p>
                      <p className="mt-1 text-2xl font-bold text-[#142D60] tabular-nums">
                        {overview.kpis.elapsedDays}/30
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                        {t.dashboard.remainingDays}: {overview.kpis.remainingDays}
                      </p>
                    </div>
                  </div>

                  {/* Charts */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5">
                      <h2 className="text-sm font-semibold text-[#172033] mb-4">
                        {t.dashboard.dailyChartTitle}
                      </h2>
                      <div className="h-64 w-full" dir="ltr">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={overview.dailyTrend}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                            <XAxis
                              dataKey="dayNumber"
                              tickFormatter={(v) => `D${v}`}
                              tick={{ fontSize: 11, fill: '#64748B' }}
                            />
                            <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#64748B' }} />
                            <Tooltip />
                            <Bar dataKey="percentage" fill="#142D60" radius={[6, 6, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5">
                      <h2 className="text-sm font-semibold text-[#172033] mb-4">
                        {t.dashboard.prayerWiseStats}
                      </h2>
                      <div className="space-y-3.5">
                        {PRAYER_KEYS.map((pk) => {
                          const item = overview.prayerBreakdown[pk];
                          const pct = item?.percentage ?? 0;
                          return (
                            <div key={pk}>
                              <div className="flex justify-between text-xs font-medium mb-1">
                                <span className="capitalize">{pk}</span>
                                <span className="font-mono-num text-[#142D60]">
                                  {item?.percentage === null ? t.common.na : `${pct}%`}
                                </span>
                              </div>
                              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[#2563EB]"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* STUDENT MANAGEMENT TABLE / DAILY / WEEKLY / MONTHLY VIEWS */}
              {(activeTab === 'dashboard' ||
                activeTab === 'students' ||
                activeTab === 'daily' ||
                activeTab === 'weekly' ||
                activeTab === 'monthly') &&
                studentList && (
                  <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                    <div className="p-5 border-b border-slate-200 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h2 className="text-lg font-bold text-[#172033]">
                            {activeTab === 'daily'
                              ? t.adminNav.dailyAttendance
                              : activeTab === 'weekly'
                              ? t.adminNav.weeklyReports
                              : activeTab === 'monthly'
                              ? t.adminNav.monthlyReports
                              : t.adminNav.students}
                          </h2>
                          {activeTab !== 'dashboard' && activeTab !== 'students' && (
                            <p className="text-xs text-slate-500 mt-0.5">
                              {lang === 'ur'
                                ? 'طالب علم کے نام پر کلک کرکے مکمل 30 روزہ رپورٹ دیکھیں یا تصحیح کریں۔'
                                : 'Select any student below to inspect full 30-day attendance or apply audited corrections.'}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('add_student')}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#142D60] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>{t.adminNav.addStudent}</span>
                        </button>
                      </div>

                      {/* Search & Filters */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                        <div className="lg:col-span-2 relative">
                          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-2.5" />
                          <input
                            type="text"
                            value={search}
                            onChange={(e) => {
                              setSearch(e.target.value);
                              setPage(1);
                            }}
                            placeholder={t.admin.searchPlaceholder}
                            className="w-full rounded-lg border border-slate-300 ps-9 pe-3 py-2 text-xs"
                          />
                        </div>

                        <input
                          type="date"
                          value={dateFilter}
                          onChange={(e) => {
                            setDateFilter(e.target.value);
                            setPage(1);
                          }}
                          aria-label={t.common.date}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-num"
                        />

                        <select
                          value={weekFilter}
                          onChange={(e) => {
                            setWeekFilter(e.target.value);
                            setPage(1);
                          }}
                          aria-label="Week filter"
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                        >
                          <option value="current">{lang === 'ur' ? 'موجودہ ہفتہ' : 'Current Week'}</option>
                          <option value="1">Week 1</option>
                          <option value="2">Week 2</option>
                          <option value="3">Week 3</option>
                          <option value="4">Week 4</option>
                          <option value="5">Days 29–30</option>
                        </select>

                        <select
                          value={submissionFilter}
                          onChange={(e) => {
                            setSubmissionFilter(e.target.value);
                            setPage(1);
                          }}
                          aria-label="Submission filter"
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                        >
                          <option value="all">{t.admin.allStatuses}</option>
                          <option value="submitted">{t.admin.submitted}</option>
                          <option value="pending">{t.admin.pending}</option>
                        </select>

                        <select
                          value={perfFilter}
                          onChange={(e) => {
                            setPerfFilter(e.target.value);
                            setPage(1);
                          }}
                          aria-label="Performance filter"
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                        >
                          <option value="all">{lang === 'ur' ? 'تمام کارکردگی' : 'All Performance'}</option>
                          <option value="high">80% – 100%</option>
                          <option value="medium">50% – 79%</option>
                          <option value="needs_support">&lt; 50%</option>
                        </select>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {(
                          [
                            { id: 'all', en: 'All', ur: 'تمام' },
                            { id: 'active', en: 'Active', ur: 'فعال' },
                            { id: 'pending', en: 'Pending', ur: 'زیرِ التواء' },
                            { id: 'inactive', en: 'Inactive', ur: 'غیر فعال' },
                          ] as const
                        ).map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => {
                              setStatusFilter(st.id);
                              setPage(1);
                            }}
                            className={`rounded-lg px-3 py-1.5 text-xs font-semibold border transition-colors ${
                              statusFilter === st.id
                                ? 'border-[#142D60] bg-blue-50 text-[#142D60]'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            {lang === 'ur' ? st.ur : st.en}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs sm:text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <tr>
                            <th className="py-3 px-3 text-start font-semibold">#</th>
                            <th className="py-3 px-3 text-start font-semibold">ID</th>
                            <th className="py-3 px-3 text-start font-semibold">{t.auth.fullName}</th>
                            <th className="py-3 px-3 text-start font-semibold">{t.admin.lastSubmission}</th>
                            <th className="py-3 px-3 text-center font-semibold">{t.adminNav.dailyAttendance}</th>
                            <th className="py-3 px-3 text-end font-semibold">{t.dashboard.dailyProgress}</th>
                            <th className="py-3 px-3 text-end font-semibold">{t.dashboard.weeklyProgress}</th>
                            <th className="py-3 px-3 text-end font-semibold">{t.dashboard.monthlyProgress}</th>
                            <th className="py-3 px-3 text-start font-semibold">{t.common.status}</th>
                            <th className="py-3 px-3 text-end font-semibold">{t.common.actions}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {studentList.items.map((stu, i) => (
                            <tr key={stu.id} className="hover:bg-slate-50/70">
                              <td className="py-3 px-3 font-mono-num text-slate-500">
                                {(studentList.page - 1) * studentList.pageSize + i + 1}
                              </td>
                              <td className="py-3 px-3 font-mono-num font-semibold text-[#142D60] whitespace-nowrap">
                                {stu.studentCode}
                              </td>
                              <td className="py-3 px-3">
                                <button
                                  type="button"
                                  onClick={() => setSelectedStudentId(stu.id)}
                                  className="font-semibold text-[#172033] hover:text-[#142D60] hover:underline text-start"
                                >
                                  {stu.fullName}
                                </button>
                                <p className="text-[11px] text-slate-400 font-mono-num">
                                  {stu.maskedMobile}
                                </p>
                              </td>
                              <td className="py-3 px-3 font-mono-num text-xs text-slate-500 whitespace-nowrap">
                                {stu.lastSubmissionAt
                                  ? formatKarachiDateTime(stu.lastSubmissionAt, lang)
                                  : '—'}
                              </td>
                              <td className="py-3 px-3">
                                <div className="flex items-center justify-center gap-1">
                                  {PRAYER_KEYS.map((pk) => (
                                    <StatusIndicator
                                      key={pk}
                                      status={stu.todaySummary.prayers[pk]}
                                      compact
                                    />
                                  ))}
                                </div>
                              </td>
                              <td className="py-3 px-3 text-end font-mono-num font-semibold">
                                {stu.dailyPercentage === null ? t.common.na : `${stu.dailyPercentage}%`}
                              </td>
                              <td className="py-3 px-3 text-end font-mono-num font-semibold">
                                {stu.weeklyPercentage === null ? t.common.na : `${stu.weeklyPercentage}%`}
                              </td>
                              <td className="py-3 px-3 text-end font-mono-num font-bold text-[#142D60]">
                                {stu.monthlyPercentage === null ? t.common.na : `${stu.monthlyPercentage}%`}
                              </td>
                              <td className="py-3 px-3">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-medium capitalize text-slate-700">
                                    {stu.status}
                                  </span>
                                  {stu.status === 'pending' ? (
                                    <button
                                      type="button"
                                      onClick={() => handleQuickApproveOrToggle(stu.id, 'active')}
                                      className="text-[11px] font-semibold text-[#16A34A] hover:underline"
                                    >
                                      {lang === 'ur' ? 'منظور' : 'Approve'}
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleQuickApproveOrToggle(
                                          stu.id,
                                          stu.status === 'active' ? 'inactive' : 'active'
                                        )
                                      }
                                      className="text-[11px] text-slate-500 hover:underline"
                                    >
                                      {stu.status === 'active'
                                        ? lang === 'ur'
                                          ? 'معطل'
                                          : 'Disable'
                                        : lang === 'ur'
                                        ? 'فعال'
                                        : 'Enable'}
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-3 text-end whitespace-nowrap">
                                <div className="flex justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedStudentId(stu.id)}
                                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-[#142D60] hover:bg-blue-50"
                                  >
                                    {t.admin.viewReport}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteStudent(stu)}
                                    className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                                  >
                                    {lang === 'ur' ? 'حذف' : 'Delete'}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Pagination */}
                    <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
                      <span className="tabular-nums">
                        {studentList.total} {lang === 'ur' ? 'طلبہ' : 'students'} ·{' '}
                        {studentList.page}/{studentList.totalPages}
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={studentList.page <= 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                          className="rounded-lg border border-slate-300 px-3 py-1 disabled:opacity-40"
                        >
                          {lang === 'ur' ? 'پچھلا' : 'Prev'}
                        </button>
                        <button
                          type="button"
                          disabled={studentList.page >= studentList.totalPages}
                          onClick={() => setPage((p) => p + 1)}
                          className="rounded-lg border border-slate-300 px-3 py-1 disabled:opacity-40"
                        >
                          {lang === 'ur' ? 'اگلا' : 'Next'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

              {/* ADD STUDENT */}
              {activeTab === 'add_student' && (
                <form
                  onSubmit={handleAddStudent}
                  className="max-w-xl rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
                >
                  <h1 className="text-xl font-bold text-[#172033]">{t.adminNav.addStudent}</h1>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.auth.fullName}
                    </label>
                    <input
                      type="text"
                      required
                      value={newStuName}
                      onChange={(e) => setNewStuName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.auth.mobileNumber}
                    </label>
                    <input
                      type="tel"
                      required
                      value={newStuMobile}
                      onChange={(e) => setNewStuMobile(e.target.value)}
                      placeholder="03XX-XXXXXXX or +923XXXXXXXXX"
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono-num"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {t.auth.preferredLanguage}
                      </label>
                      <select
                        value={newStuLang}
                        onChange={(e) => setNewStuLang(e.target.value as 'en' | 'ur')}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="en">English</option>
                        <option value="ur">اردو</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {t.common.status}
                      </label>
                      <select
                        value={newStuStatus}
                        onChange={(e) => setNewStuStatus(e.target.value as 'active' | 'pending')}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="active">Active</option>
                        <option value="pending">Pending</option>
                      </select>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={newStuMinor}
                      onChange={(e) => setNewStuMinor(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>{t.auth.isMinorLabel}</span>
                  </label>
                  {newStuMinor && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {t.auth.guardianName}
                      </label>
                      <input
                        type="text"
                        required
                        value={newStuGuardian}
                        onChange={(e) => setNewStuGuardian(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                      />
                    </div>
                  )}
                  <button
                    type="submit"
                    className="rounded-lg bg-[#142D60] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E40AF]"
                  >
                    {t.adminNav.addStudent}
                  </button>
                </form>
              )}

              {/* PROGRAM MANAGEMENT */}
              {activeTab === 'programs' && (
                <div className="space-y-6">
                  <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
                    <h2 className="text-lg font-bold text-[#172033]">{t.adminNav.programs}</h2>
                    <div className="divide-y divide-slate-200">
                      {programs.map((p) => (
                        <div
                          key={p.id}
                          className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                        >
                          <div>
                            <p className="text-sm font-bold text-[#172033]">
                              {lang === 'ur' ? p.titleUr : p.titleEn}{' '}
                              {p.isActive && (
                                <span className="text-xs font-semibold text-[#16A34A]">
                                  · {lang === 'ur' ? 'فعال' : 'Active'}
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-slate-500 font-mono-num mt-0.5">
                              {p.startDate} — {p.endDate} · {p.enrolledCount}{' '}
                              {lang === 'ur' ? 'طلبہ' : 'enrolled'}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-xs">
                            <label className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={p.allowPastStudentEdits}
                                onChange={(e) =>
                                  handleToggleProgramPolicy(
                                    p.id,
                                    e.target.checked,
                                    p.pastEditWindowDays
                                  )
                                }
                              />
                              <span>
                                {lang === 'ur'
                                  ? 'طلبہ کو سابقہ دنوں میں ترمیم کی اجازت'
                                  : 'Allow past-date student edits'}
                              </span>
                            </label>
                            <select
                              value={p.pastEditWindowDays}
                              onChange={(e) =>
                                handleToggleProgramPolicy(
                                  p.id,
                                  p.allowPastStudentEdits,
                                  Number(e.target.value)
                                )
                              }
                              aria-label="Past edit window days"
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                            >
                              <option value={0}>0 days</option>
                              <option value={1}>1 day</option>
                              <option value={2}>2 days</option>
                              <option value={7}>7 days</option>
                              <option value={30}>30 days</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => handleStartEditingProgram(p)}
                              className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-[#142D60] hover:bg-blue-50"
                            >
                              {lang === 'ur' ? 'ترمیم' : 'Edit'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteProgram(p)}
                              className="rounded-lg border border-red-200 px-3 py-1.5 font-semibold text-red-700 hover:bg-red-50"
                            >
                              {lang === 'ur' ? 'حذف' : 'Delete'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {editingProgramId && (
                    <form
                      onSubmit={(e) => handleSaveProgram(e, editingProgramId)}
                      className="max-w-3xl rounded-2xl border border-blue-200 bg-blue-50/30 p-6 space-y-4"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="text-base font-bold text-[#142D60]">
                          {lang === 'ur' ? 'پروگرام میں ترمیم' : 'Edit Program'}
                        </h3>
                        <button
                          type="button"
                          onClick={() => setEditingProgramId(null)}
                          className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                        >
                          {lang === 'ur' ? 'منسوخ' : 'Cancel'}
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Program Title (English)</label>
                          <input
                            type="text"
                            required
                            value={editProgTitleEn}
                            onChange={(e) => setEditProgTitleEn(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">پروگرام کا عنوان (اردو)</label>
                          <input
                            type="text"
                            required
                            value={editProgTitleUr}
                            onChange={(e) => setEditProgTitleUr(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Start Date</label>
                          <input type="date" required value={editProgStart} onChange={(e) => setEditProgStart(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">End Date</label>
                          <input type="date" required min={editProgStart} value={editProgEnd} onChange={(e) => setEditProgEnd(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Past Edit Window</label>
                          <input type="number" min={0} max={30} value={editProgWindowDays} onChange={(e) => setEditProgWindowDays(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                        </div>
                        <label className="flex items-end gap-2 pb-2 text-xs text-slate-700">
                          <input type="checkbox" checked={editProgAllowPast} onChange={(e) => setEditProgAllowPast(e.target.checked)} />
                          <span>Allow past-date edits</span>
                        </label>
                      </div>
                      <button type="submit" className="rounded-lg bg-[#142D60] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E40AF]">
                        {lang === 'ur' ? 'تبدیلیاں محفوظ کریں' : 'Save Changes'}
                      </button>
                    </form>
                  )}

                  <form
                    onSubmit={handleStartNewProgram}
                    className="max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
                  >
                    <h3 className="text-base font-bold text-[#142D60]">
                      {t.admin.startNewProgram}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Program Title (English)
                        </label>
                        <input
                          type="text"
                          required
                          value={progTitleEn}
                          onChange={(e) => setProgTitleEn(e.target.value)}
                          placeholder="30-Day Salah Program — Cohort II"
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          پروگرام کا عنوان (اردو)
                        </label>
                        <input
                          type="text"
                          required
                          value={progTitleUr}
                          onChange={(e) => setProgTitleUr(e.target.value)}
                          placeholder="30 روزہ پابندیِ نماز پروگرام — بیچ دوم"
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {lang === 'ur' ? 'آغاز کی تاریخ' : 'Start Date'}
                        </label>
                        <input
                          type="date"
                          required
                          value={progStart}
                          onChange={(e) => {
                            setProgStart(e.target.value);
                            if (e.target.value) setProgEnd(addDays(e.target.value, 29));
                          }}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {lang === 'ur' ? 'اختتامی تاریخ' : 'End Date'}
                        </label>
                        <input
                          type="date"
                          required
                          min={progStart}
                          value={progEnd}
                          onChange={(e) => setProgEnd(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {lang === 'ur' ? 'سابقہ ترمیم کے دن' : 'Past Edit Window (Days)'}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={30}
                          value={progWindowDays}
                          onChange={(e) => setProgWindowDays(Number(e.target.value))}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                        />
                      </div>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={progAllowPast}
                        onChange={(e) => setProgAllowPast(e.target.checked)}
                      />
                      <span>
                        {lang === 'ur'
                          ? 'طلبہ کو سابقہ دنوں میں ترمیم کی اجازت دیں'
                          : 'Allow students to update past days within window'}
                      </span>
                    </label>
                    <button
                      type="submit"
                      className="rounded-lg bg-[#142D60] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E40AF]"
                    >
                      {t.admin.startNewProgram}
                    </button>
                  </form>
                </div>
              )}

              {/* AUDIT HISTORY */}
              {activeTab === 'history' && (
                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200">
                    <h2 className="text-lg font-bold text-[#172033]">{t.admin.auditLogsTitle}</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs sm:text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-2.5 px-3 text-start font-semibold">{t.common.date}</th>
                          <th className="py-2.5 px-3 text-start font-semibold">Admin</th>
                          <th className="py-2.5 px-3 text-start font-semibold">Action</th>
                          <th className="py-2.5 px-3 text-start font-semibold">Reason</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {auditLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="py-2.5 px-3 font-mono-num text-xs text-slate-500 whitespace-nowrap">
                              {log.created_at.slice(0, 19).replace('T', ' ')}
                            </td>
                            <td className="py-2.5 px-3 font-mono-num text-xs text-[#142D60]">
                              {log.admin_slot}
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-xs">{log.action}</td>
                            <td className="py-2.5 px-3 text-xs text-slate-600">{log.reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* DATA MANAGEMENT & BACKUPS */}
              {activeTab === 'data_management' && (
                <div className="space-y-6">
                  <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <h1 className="text-xl font-bold text-[#172033]">
                          {t.admin.dataManagementTitle}
                        </h1>
                        <p className="text-xs text-slate-500 mt-1">
                          {academyTitle} · {t.adminNav.dataManagement}
                        </p>
                      </div>
                      <button
                        type="button"
                        data-testid="create-backup-btn"
                        disabled={creatingBackup}
                        onClick={handleCreateDatabaseBackup}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#142D60] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                      >
                        <HardDriveDownload className="w-4 h-4" />
                        <span>
                          {creatingBackup ? t.admin.creatingBackup : t.admin.createBackup}
                        </span>
                      </button>
                    </div>

                    {dbStatus && (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
                            <p className="text-xs text-slate-500">{t.admin.dbStatusTitle}</p>
                            <p
                              className={`mt-1.5 text-sm font-bold ${
                                dbStatus.dbConnected ? 'text-[#16A34A]' : 'text-red-700'
                              }`}
                            >
                              {dbStatus.dbConnected
                                ? t.dashboard.dbConnected
                                : t.dashboard.dbDisconnected}
                            </p>
                            <p className="text-[11px] text-slate-500 font-mono-num mt-1">
                              {dbStatus.engine} · {formatBytes(dbStatus.dbFileSizeBytes)}
                            </p>
                          </div>

                          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
                            <p className="text-xs text-slate-500">{t.admin.savedRecordsCount}</p>
                            <p className="mt-1.5 text-2xl font-bold text-[#142D60] tabular-nums">
                              {dbStatus.counts.attendanceRecords}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {dbStatus.counts.students} {lang === 'ur' ? 'طلبہ' : 'students'}
                            </p>
                          </div>

                          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
                            <p className="text-xs text-slate-500">{t.admin.monthlyRecords}</p>
                            <p className="mt-1.5 text-2xl font-bold text-[#142D60] tabular-nums">
                              {dbStatus.counts.programs}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {dbStatus.counts.enrollments}{' '}
                              {lang === 'ur' ? 'اندراجات' : 'enrollments'}
                            </p>
                          </div>

                          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
                            <p className="text-xs text-slate-500">{t.admin.lastBackupLabel}</p>
                            <p
                              data-testid="last-backup-label"
                              className="mt-1.5 text-xs font-bold text-[#172033] font-mono-num"
                            >
                              {dbStatus.lastBackupAt
                                ? formatKarachiDateTime(dbStatus.lastBackupAt, lang)
                                : t.admin.neverBackedUp}
                            </p>
                          </div>
                        </div>

                        {/* Quick Jump Links to Records & Exports */}
                        <div className="pt-2 flex flex-wrap gap-2.5">
                          <button
                            type="button"
                            onClick={() => setActiveTab('monthly')}
                            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#142D60] hover:bg-blue-50"
                          >
                            {t.admin.monthlyRecords}
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('programs')}
                            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#142D60] hover:bg-blue-50"
                          >
                            {t.admin.previousPrograms}
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('history')}
                            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#142D60] hover:bg-blue-50"
                          >
                            {t.admin.auditLogsTitle}
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('export')}
                            className="rounded-lg border border-[#142D60] bg-blue-50 px-3.5 py-2 text-xs font-semibold text-[#142D60] hover:bg-blue-100"
                          >
                            {t.admin.exportTitle}
                          </button>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Backup Snapshots Table */}
                  {dbStatus && (
                    <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                      <div className="px-5 py-4 border-b border-slate-200">
                        <h2 className="text-base font-bold text-[#172033]">
                          {t.admin.backupHistory}
                        </h2>
                      </div>
                      {dbStatus.backups.length === 0 ? (
                        <div className="p-6 text-xs text-slate-500">
                          {t.admin.neverBackedUp}
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs sm:text-sm">
                            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                              <tr>
                                <th className="py-2.5 px-4 text-start font-semibold">Filename</th>
                                <th className="py-2.5 px-4 text-start font-semibold">{t.common.date}</th>
                                <th className="py-2.5 px-4 text-start font-semibold">Admin</th>
                                <th className="py-2.5 px-4 text-end font-semibold">Size</th>
                                <th className="py-2.5 px-4 text-end font-semibold">{t.common.actions}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {dbStatus.backups.map((b) => (
                                <tr key={b.id} className="hover:bg-slate-50">
                                  <td className="py-2.5 px-4 font-mono-num text-xs font-semibold text-[#142D60]">
                                    {b.filename}
                                  </td>
                                  <td className="py-2.5 px-4 font-mono-num text-xs text-slate-600 whitespace-nowrap">
                                    {formatKarachiDateTime(b.createdAt, lang)}
                                  </td>
                                  <td className="py-2.5 px-4 font-mono-num text-xs text-slate-500">
                                    {b.createdBySlot}
                                  </td>
                                  <td className="py-2.5 px-4 text-end font-mono-num text-xs">
                                    {formatBytes(b.sizeBytes)}
                                  </td>
                                  <td className="py-2.5 px-4 text-end whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => handleDownloadBackupFile(b.id, b.filename)}
                                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-[#142D60] hover:bg-blue-50"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                      <span>{t.admin.downloadBackup}</span>
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* EXPORT REPORTS */}
              {activeTab === 'export' && (
                <AdminExportView
                  programs={programs}
                  students={(studentList?.items || []).map((s) => ({
                    id: s.id,
                    studentCode: s.studentCode,
                    fullName: s.fullName,
                  }))}
                  preselectedStudentId={exportStudentId}
                />
              )}

              {/* ACADEMY SETTINGS */}
              {activeTab === 'academy_settings' && (
                <form
                  onSubmit={handleSaveAcademySettings}
                  className="max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
                >
                  <h1 className="text-xl font-bold text-[#172033]">{t.adminNav.academySettings}</h1>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Academy Name (English)
                      </label>
                      <input
                        type="text"
                        required
                        value={setNameEn}
                        onChange={(e) => setSetNameEn(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        اکیڈمی کا نام (اردو)
                      </label>
                      <input
                        type="text"
                        required
                        value={setNameUr}
                        onChange={(e) => setSetNameUr(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Tagline (English)
                      </label>
                      <input
                        type="text"
                        value={setTaglineEn}
                        onChange={(e) => setSetTaglineEn(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Tagline (Urdu)
                      </label>
                      <input
                        type="text"
                        value={setTaglineUr}
                        onChange={(e) => setSetTaglineUr(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Portal Subtitle (English)
                      </label>
                      <input
                        type="text"
                        value={setSubtitleEn}
                        onChange={(e) => setSetSubtitleEn(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Portal Subtitle (Urdu)
                      </label>
                      <input
                        type="text"
                        value={setSubtitleUr}
                        onChange={(e) => setSetSubtitleUr(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Primary WhatsApp Number
                      </label>
                      <input
                        type="tel"
                        value={setWhatsappPrimary}
                        onChange={(e) => setSetWhatsappPrimary(e.target.value)}
                        placeholder="923494977739 or 03494977739"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Secondary WhatsApp Number
                      </label>
                      <input
                        type="tel"
                        value={setWhatsappSecondary}
                        onChange={(e) => setSetWhatsappSecondary(e.target.value)}
                        placeholder="923164018523"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono-num"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Phone Number 1
                      </label>
                      <input
                        type="tel"
                        value={setPhone1}
                        onChange={(e) => setSetPhone1(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Phone Number 2
                      </label>
                      <input
                        type="tel"
                        value={setPhone2}
                        onChange={(e) => setSetPhone2(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono-num"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Academy Address
                    </label>
                    <input
                      type="text"
                      value={setAddress}
                      onChange={(e) => setSetAddress(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Academy Logo URL
                    </label>
                    <input
                      type="text"
                      value={setLogoUrl}
                      onChange={(e) => setSetLogoUrl(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono-num"
                    />
                  </div>
                  <div className="space-y-2 pt-2">
                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={setDailyRem}
                        onChange={(e) => setSetDailyRem(e.target.checked)}
                      />
                      <span>
                        {lang === 'ur'
                          ? 'نئے طلبہ کے لیے روزانہ یاددہانی فعال رکھیں'
                          : 'Enable daily Salah reminder default for enrolled students'}
                      </span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={setWeeklyNotify}
                        onChange={(e) => setSetWeeklyNotify(e.target.checked)}
                      />
                      <span>
                        {lang === 'ur'
                          ? 'ہفتہ وار اور ماہانہ رپورٹس کی اطلاع فعال رکھیں'
                          : 'Enable weekly and monthly report notifications'}
                      </span>
                    </label>
                  </div>
                  <div className="max-w-xs">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {lang === 'ur' ? 'ڈیٹا برقرار رکھنے کی مدت (دن)' : 'Data Retention Period (Days)'}
                    </label>
                    <input
                      type="number"
                      min={30}
                      max={3650}
                      value={setRetentionDays}
                      onChange={(e) => setSetRetentionDays(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-[#142D60] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E40AF]"
                  >
                    {t.common.save}
                  </button>
                </form>
              )}

              {/* ADMIN ACCOUNT SETTINGS */}
              {activeTab === 'account' && (
                <form
                  onSubmit={handleSaveAdminAccount}
                  className="max-w-lg rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
                >
                  <h1 className="text-xl font-bold text-[#172033]">{t.adminNav.accountSettings}</h1>
                  <p className="text-xs text-slate-500 font-mono-num">
                    {user?.slot} · {user?.maskedMobile || user?.email}
                  </p>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t.auth.adminDisplayName}
                    </label>
                    <input
                      type="text"
                      required
                      value={accDisplayName}
                      onChange={(e) => setAccDisplayName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {lang === 'ur'
                        ? 'موبائل نمبر اپ ڈیٹ کریں (اختیاری)'
                        : 'Update Registered Mobile Number (Optional)'}
                    </label>
                    <input
                      type="tel"
                      value={accMobileNumber}
                      onChange={(e) => setAccMobileNumber(e.target.value)}
                      placeholder="03XX-XXXXXXX or +923XXXXXXXXX"
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {lang === 'ur' ? 'نیا پاس ورڈ (اختیاری)' : 'Rotate Password (Optional)'}
                    </label>
                    <input
                      type="password"
                      minLength={8}
                      value={accNewPassword}
                      onChange={(e) => setAccNewPassword(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {lang === 'ur'
                        ? 'خفیہ ریکوری پاس کی اپ ڈیٹ کریں (اختیاری)'
                        : 'Update Recovery Passkey (Optional, 6+ chars)'}
                    </label>
                    <input
                      type="password"
                      minLength={6}
                      value={accRecoveryCode}
                      onChange={(e) => setAccRecoveryCode(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono-num"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-[#142D60] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1E40AF]"
                  >
                    {t.common.save}
                  </button>
                </form>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};

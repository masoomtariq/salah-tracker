export type Language = 'en' | 'ur';

export type PrayerKey = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export type AttendanceStatus = 'performed' | 'missed' | 'not_recorded' | 'not_applicable';

export const PRAYER_KEYS: PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export const ATTENDANCE_STATUSES: AttendanceStatus[] = [
  'performed',
  'missed',
  'not_applicable',
];

export const STUDENT_ATTENDANCE_STATUSES: AttendanceStatus[] = [
  'performed',
  'missed',
];

export const KARACHI_TZ = 'Asia/Karachi';

export interface PrayerLabels {
  key: PrayerKey;
  en: string;
  ur: string;
}

export function getPrayerLabels(dateStr: string): PrayerLabels[] {
  const friday = isFriday(dateStr);
  return [
    { key: 'fajr', en: 'Fajr', ur: 'فجر' },
    {
      key: 'dhuhr',
      en: friday ? "Dhuhr / Jumu'ah" : 'Dhuhr',
      ur: friday ? 'ظہر / جمعہ' : 'ظہر',
    },
    { key: 'asr', en: 'Asr', ur: 'عصر' },
    { key: 'maghrib', en: 'Maghrib', ur: 'مغرب' },
    { key: 'isha', en: 'Isha', ur: 'عشاء' },
  ];
}

/**
 * Returns YYYY-MM-DD in Asia/Karachi timezone.
 */
export function getKarachiDateString(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: KARACHI_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getKarachiTimeString(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: KARACHI_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(now);
}

export function parseDateOnly(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function formatDateOnly(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr: string, days: number): string {
  const d = parseDateOnly(dateStr);
  d.setUTCDate(d.getUTCDate() + days);
  return formatDateOnly(d);
}

export function diffDays(fromDateStr: string, toDateStr: string): number {
  const from = parseDateOnly(fromDateStr).getTime();
  const to = parseDateOnly(toDateStr).getTime();
  return Math.round((to - from) / 86_400_000);
}

export function getDayOfWeek(dateStr: string): number {
  return parseDateOnly(dateStr).getUTCDay();
}

export function isFriday(dateStr: string): boolean {
  return getDayOfWeek(dateStr) === 5;
}

const EN_WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const UR_WEEKDAYS = [
  'اتوار',
  'پیر',
  'منگل',
  'بدھ',
  'جمعرات',
  'جمعۃ المبارک',
  'ہفتہ',
];

const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const UR_MONTHS = [
  'جنوری',
  'فروری',
  'مارچ',
  'اپریل',
  'مئی',
  'جون',
  'جولائی',
  'اگست',
  'ستمبر',
  'اکتوبر',
  'نومبر',
  'دسمبر',
];

export function formatKarachiDate(
  dateStr: string,
  lang: Language
): { weekday: string; fullDate: string; shortDate: string } {
  const d = parseDateOnly(dateStr);
  const dow = d.getUTCDay();
  const day = d.getUTCDate();
  const dayPadded = String(day).padStart(2, '0');
  const monthIdx = d.getUTCMonth();
  const year = d.getUTCFullYear();

  if (lang === 'ur') {
    const weekday = UR_WEEKDAYS[dow];
    const month = UR_MONTHS[monthIdx];
    return {
      weekday,
      fullDate: `${weekday}، ${day} ${month} ${year}`,
      shortDate: `${day} ${month} ${year}`,
    };
  }

  const weekday = EN_WEEKDAYS[dow];
  const month = EN_MONTHS[monthIdx];
  return {
    weekday,
    fullDate: `${weekday}, ${dayPadded} ${month} ${year}`,
    shortDate: `${dayPadded} ${month.slice(0, 3)} ${year}`,
  };
}

export interface ProgramDayInfo {
  dayNumber: number; // 1..30
  date: string;
  weekNumber: number; // 1..5
  isFriday: boolean;
  isToday: boolean;
  isFuture: boolean;
  isPast: boolean;
}

export function getProgramDayNumber(
  programStartDate: string,
  targetDate: string
): number | null {
  const offset = diffDays(programStartDate, targetDate);
  if (offset < 0 || offset >= 30) return null;
  return offset + 1;
}

export function getProgramSchedule(
  programStartDate: string,
  todayStr: string
): ProgramDayInfo[] {
  const days: ProgramDayInfo[] = [];
  for (let i = 0; i < 30; i++) {
    const date = addDays(programStartDate, i);
    const dayNumber = i + 1;
    const weekNumber = dayNumber <= 28 ? Math.ceil(dayNumber / 7) : 5;
    days.push({
      dayNumber,
      date,
      weekNumber,
      isFriday: isFriday(date),
      isToday: date === todayStr,
      isFuture: date > todayStr,
      isPast: date < todayStr,
    });
  }
  return days;
}

export type DayAttendanceMap = Partial<Record<PrayerKey, AttendanceStatus>>;
export type AttendanceByDate = Record<string, DayAttendanceMap>;

export interface PrayerCountSummary {
  performed: number;
  missed: number;
  notRecorded: number;
  notApplicable: number;
  applicableSlots: number;
  totalSlots: number;
  percentage: number | null;
}

export interface DaySummary extends PrayerCountSummary {
  date: string;
  dayNumber: number | null;
  isFriday: boolean;
  isToday: boolean;
  isFuture: boolean;
  isProvisional: boolean;
  prayers: Record<PrayerKey, AttendanceStatus>;
}

export function roundPercentage(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return Math.round((numerator / denominator) * 1000) / 10;
}

export function calculateDayStats(
  dateStr: string,
  todayStr: string,
  recordsForDay: DayAttendanceMap = {},
  dayNumber: number | null = null
): DaySummary {
  const isFuture = dateStr > todayStr;
  const isToday = dateStr === todayStr;
  const prayers: Record<PrayerKey, AttendanceStatus> = {
    fajr: recordsForDay.fajr ?? 'not_recorded',
    dhuhr: recordsForDay.dhuhr ?? 'not_recorded',
    asr: recordsForDay.asr ?? 'not_recorded',
    maghrib: recordsForDay.maghrib ?? 'not_recorded',
    isha: recordsForDay.isha ?? 'not_recorded',
  };

  if (isFuture) {
    return {
      date: dateStr,
      dayNumber,
      isFriday: isFriday(dateStr),
      isToday: false,
      isFuture: true,
      isProvisional: false,
      prayers,
      performed: 0,
      missed: 0,
      notRecorded: 0,
      notApplicable: 0,
      applicableSlots: 0,
      totalSlots: 5,
      percentage: null,
    };
  }

  let performed = 0;
  let missed = 0;
  let notRecorded = 0;
  let notApplicable = 0;

  for (const key of PRAYER_KEYS) {
    const status = prayers[key];
    if (status === 'performed') performed += 1;
    else if (status === 'missed') missed += 1;
    else if (status === 'not_applicable') notApplicable += 1;
    else notRecorded += 1;
  }

  const applicableSlots = 5 - notApplicable;
  return {
    date: dateStr,
    dayNumber,
    isFriday: isFriday(dateStr),
    isToday,
    isFuture: false,
    isProvisional: isToday,
    prayers,
    performed,
    missed,
    notRecorded,
    notApplicable,
    applicableSlots,
    totalSlots: 5,
    percentage: roundPercentage(performed, applicableSlots),
  };
}

export interface RangeStats extends PrayerCountSummary {
  isProvisional: boolean;
  prayerBreakdown: Record<PrayerKey, PrayerCountSummary>;
}

export function calculateRangeStats(
  dates: string[],
  todayStr: string,
  attendanceByDate: AttendanceByDate
): RangeStats {
  let performed = 0;
  let missed = 0;
  let notRecorded = 0;
  let notApplicable = 0;
  let totalSlots = 0;
  let includesTodayOrFuture = false;

  const prayerBreakdown: Record<PrayerKey, PrayerCountSummary> = {
    fajr: { performed: 0, missed: 0, notRecorded: 0, notApplicable: 0, applicableSlots: 0, totalSlots: 0, percentage: null },
    dhuhr: { performed: 0, missed: 0, notRecorded: 0, notApplicable: 0, applicableSlots: 0, totalSlots: 0, percentage: null },
    asr: { performed: 0, missed: 0, notRecorded: 0, notApplicable: 0, applicableSlots: 0, totalSlots: 0, percentage: null },
    maghrib: { performed: 0, missed: 0, notRecorded: 0, notApplicable: 0, applicableSlots: 0, totalSlots: 0, percentage: null },
    isha: { performed: 0, missed: 0, notRecorded: 0, notApplicable: 0, applicableSlots: 0, totalSlots: 0, percentage: null },
  };

  for (const dateStr of dates) {
    if (dateStr >= todayStr) {
      includesTodayOrFuture = true;
    }
    if (dateStr > todayStr) {
      // Exclude future dates from calculations
      continue;
    }
    const dayStats = calculateDayStats(dateStr, todayStr, attendanceByDate[dateStr]);
    performed += dayStats.performed;
    missed += dayStats.missed;
    notRecorded += dayStats.notRecorded;
    notApplicable += dayStats.notApplicable;
    totalSlots += 5;

    for (const key of PRAYER_KEYS) {
      const st = dayStats.prayers[key];
      const pb = prayerBreakdown[key];
      pb.totalSlots += 1;
      if (st === 'performed') pb.performed += 1;
      else if (st === 'missed') pb.missed += 1;
      else if (st === 'not_applicable') pb.notApplicable += 1;
      else pb.notRecorded += 1;
    }
  }

  for (const key of PRAYER_KEYS) {
    const pb = prayerBreakdown[key];
    pb.applicableSlots = pb.totalSlots - pb.notApplicable;
    pb.percentage = roundPercentage(pb.performed, pb.applicableSlots);
  }

  const applicableSlots = totalSlots - notApplicable;
  return {
    performed,
    missed,
    notRecorded,
    notApplicable,
    applicableSlots,
    totalSlots,
    percentage: roundPercentage(performed, applicableSlots),
    isProvisional: includesTodayOrFuture,
    prayerBreakdown,
  };
}

export interface WeeklyReportSummary {
  weekNumber: number;
  isFinalTwoDayPeriod: boolean;
  startDate: string;
  endDate: string;
  hasStarted: boolean;
  isProvisional: boolean;
  stats: RangeStats;
  dailyStats: DaySummary[];
}

export function calculateWeeklyReports(
  programStartDate: string,
  todayStr: string,
  attendanceByDate: AttendanceByDate
): WeeklyReportSummary[] {
  const ranges = [
    { weekNumber: 1, startOffset: 0, length: 7, isFinalTwoDayPeriod: false },
    { weekNumber: 2, startOffset: 7, length: 7, isFinalTwoDayPeriod: false },
    { weekNumber: 3, startOffset: 14, length: 7, isFinalTwoDayPeriod: false },
    { weekNumber: 4, startOffset: 21, length: 7, isFinalTwoDayPeriod: false },
    { weekNumber: 5, startOffset: 28, length: 2, isFinalTwoDayPeriod: true },
  ];

  return ranges.map((range) => {
    const dates: string[] = [];
    const dailyStats: DaySummary[] = [];
    for (let i = 0; i < range.length; i++) {
      const dateStr = addDays(programStartDate, range.startOffset + i);
      const dayNumber = range.startOffset + i + 1;
      dates.push(dateStr);
      dailyStats.push(
        calculateDayStats(dateStr, todayStr, attendanceByDate[dateStr], dayNumber)
      );
    }
    const startDate = dates[0];
    const endDate = dates[dates.length - 1];
    const hasStarted = startDate <= todayStr;
    const isProvisional = hasStarted && endDate >= todayStr;
    const stats = calculateRangeStats(dates, todayStr, attendanceByDate);

    return {
      weekNumber: range.weekNumber,
      isFinalTwoDayPeriod: range.isFinalTwoDayPeriod,
      startDate,
      endDate,
      hasStarted,
      isProvisional,
      stats,
      dailyStats,
    };
  });
}

export interface MonthlyReportSummary {
  programStartDate: string;
  programEndDate: string;
  totalProgramDays: number;
  elapsedDays: number;
  remainingDays: number;
  totalProgramSlots: number;
  isCompleted: boolean;
  isProvisional: boolean;
  stats: RangeStats;
  weeklyReports: WeeklyReportSummary[];
  dailyHistory: DaySummary[];
}

export function calculateMonthlyReport(
  programStartDate: string,
  todayStr: string,
  attendanceByDate: AttendanceByDate
): MonthlyReportSummary {
  const programEndDate = addDays(programStartDate, 29);
  const schedule = getProgramSchedule(programStartDate, todayStr);
  const allDates = schedule.map((d) => d.date);
  const elapsedDays = schedule.filter((d) => !d.isFuture).length;
  const remainingDays = Math.max(0, 30 - elapsedDays);
  const isCompleted = todayStr > programEndDate;

  const stats = calculateRangeStats(allDates, todayStr, attendanceByDate);
  const weeklyReports = calculateWeeklyReports(programStartDate, todayStr, attendanceByDate);
  const dailyHistory = schedule.map((item) =>
    calculateDayStats(item.date, todayStr, attendanceByDate[item.date], item.dayNumber)
  );

  return {
    programStartDate,
    programEndDate,
    totalProgramDays: 30,
    elapsedDays,
    remainingDays,
    totalProgramSlots: 150,
    isCompleted,
    isProvisional: !isCompleted,
    stats,
    weeklyReports,
    dailyHistory,
  };
}

export function canStudentEditDate(
  targetDate: string,
  todayStr: string,
  programStartDate: string,
  allowPastStudentEdits: boolean,
  pastEditWindowDays: number
): { allowed: boolean; reason?: 'future_date' | 'outside_program' | 'past_locked' } {
  if (targetDate > todayStr) {
    return { allowed: false, reason: 'future_date' };
  }
  const dayNum = getProgramDayNumber(programStartDate, targetDate);
  if (dayNum === null) {
    return { allowed: false, reason: 'outside_program' };
  }
  if (targetDate === todayStr) {
    return { allowed: true };
  }
  if (!allowPastStudentEdits) {
    return { allowed: false, reason: 'past_locked' };
  }
  const ageDays = diffDays(targetDate, todayStr);
  if (ageDays > pastEditWindowDays) {
    return { allowed: false, reason: 'past_locked' };
  }
  return { allowed: true };
}

export function maskMobileNumber(mobile: string): string {
  const trimmed = mobile.trim();
  if (trimmed.length <= 4) return '****';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-3)}`;
}

/**
 * Normalizes Pakistani & international mobile numbers into canonical E.164 format.
 * Examples:
 *  - "0349-4977739" -> "+923494977739"
 *  - "0316 4018523" -> "+923164018523"
 *  - "923001234567" -> "+923001234567"
 *  - "00923001234567" -> "+923001234567"
 *  - "+923001234567" -> "+923001234567"
 */
export function normalizeMobileNumber(mobile: string): string {
  const cleaned = mobile.replace(/[\s().-]/g, '').trim();
  if (!cleaned) return '';

  // Strip leading 00 international prefix if present
  let normalized = cleaned.startsWith('00') ? `+${cleaned.slice(2)}` : cleaned;

  // Pakistani local mobile: 03XXXXXXXXX (11 digits starting with 03)
  if (/^03[0-9]{9}$/.test(normalized)) {
    return `+92${normalized.slice(1)}`;
  }

  // Pakistani mobile missing '+' prefix: 923XXXXXXXXX (12 digits starting with 923)
  if (/^923[0-9]{9}$/.test(normalized)) {
    return `+${normalized}`;
  }

  // Pakistani mobile starting directly with 3XXXXXXXXX (10 digits)
  if (/^3[0-9]{9}$/.test(normalized)) {
    return `+92${normalized}`;
  }

  // Ensure + prefix on international numeric formats
  if (/^[1-9][0-9]{7,14}$/.test(normalized)) {
    return `+${normalized}`;
  }

  return normalized;
}

export function isValidMobileNumber(mobile: string): boolean {
  const normalized = normalizeMobileNumber(mobile);
  if (!normalized) return false;
  // If Pakistani (+92), strictly require +923XXXXXXXXX (10 digits after +92)
  if (normalized.startsWith('+92')) {
    return /^\+923[0-9]{9}$/.test(normalized);
  }
  return /^\+[1-9][0-9]{7,14}$/.test(normalized);
}

/**
 * Converts a canonical "+923XXXXXXXXX" mobile into a WhatsApp wa.me digits string ("923XXXXXXXXX")
 */
export function toWhatsAppDigits(mobileOrDigits: string): string {
  const norm = normalizeMobileNumber(mobileOrDigits);
  return norm.replace(/^\+/, '');
}

export function formatKarachiDateTime(isoOrDate: string | Date, lang: Language): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(lang === 'ur' ? 'ur-PK' : 'en-GB', {
    timeZone: 'Asia/Karachi',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

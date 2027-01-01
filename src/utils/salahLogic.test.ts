import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ATTENDANCE_STATUSES,
  STUDENT_ATTENDANCE_STATUSES,
  addDays,
  calculateDayStats,
  calculateMonthlyReport,
  calculateRangeStats,
  calculateWeeklyReports,
  canStudentEditDate,
  formatKarachiDate,
  getKarachiDateString,
  getPrayerLabels,
  getProgramDayNumber,
  isFriday,
  isValidMobileNumber,
  maskMobileNumber,
  normalizeMobileNumber,
  toWhatsAppDigits,
} from './salahLogic';

test('Student-facing attendance choices contain only performed and missed', () => {
  assert.deepEqual(STUDENT_ATTENDANCE_STATUSES, ['performed', 'missed']);
  assert.deepEqual(ATTENDANCE_STATUSES, ['performed', 'missed', 'not_applicable']);
});

test('Asia/Karachi date detection converts UTC timestamp accurately', () => {
  // 2026-12-03T20:00:00Z is 2026-12-04 01:00 AM in Asia/Karachi (+05:00)
  const date = new Date('2026-12-03T20:00:00Z');
  assert.equal(getKarachiDateString(date), '2026-12-04');
});

test('Friday prayer label automatically switches Dhuhr to Dhuhr / Jumuah', () => {
  assert.equal(isFriday('2026-12-04'), true);
  assert.equal(isFriday('2026-12-03'), false);

  const fridayPrayers = getPrayerLabels('2026-12-04');
  const dhuhrFriday = fridayPrayers.find((p) => p.key === 'dhuhr');
  assert.equal(dhuhrFriday?.en, "Dhuhr / Jumu'ah");
  assert.equal(dhuhrFriday?.ur, 'ظہر / جمعہ');

  const thursdayPrayers = getPrayerLabels('2026-12-03');
  const dhuhrThursday = thursdayPrayers.find((p) => p.key === 'dhuhr');
  assert.equal(dhuhrThursday?.en, 'Dhuhr');
  assert.equal(dhuhrThursday?.ur, 'ظہر');
});

test('Bilingual Karachi date formatting produces expected Friday output', () => {
  const en = formatKarachiDate('2026-12-04', 'en');
  assert.equal(en.fullDate, 'Friday, 04 December 2026');
  const ur = formatKarachiDate('2026-12-04', 'ur');
  assert.equal(ur.fullDate, 'جمعۃ المبارک، 4 دسمبر 2026');
});

test('Daily percentage excludes Not Applicable and returns N/A (null) when 0 applicable', () => {
  const today = '2026-12-04';
  const full = calculateDayStats(today, today, {
    fajr: 'performed',
    dhuhr: 'performed',
    asr: 'performed',
    maghrib: 'performed',
    isha: 'performed',
  });
  assert.equal(full.percentage, 100);
  assert.equal(full.isProvisional, true);

  const fourOfFive = calculateDayStats(today, today, {
    fajr: 'performed',
    dhuhr: 'performed',
    asr: 'performed',
    maghrib: 'performed',
    isha: 'missed',
  });
  assert.equal(fourOfFive.percentage, 80);

  const withNotApplicable = calculateDayStats(today, today, {
    fajr: 'performed',
    dhuhr: 'performed',
    asr: 'not_applicable',
    maghrib: 'not_applicable',
    isha: 'not_recorded',
  });
  assert.equal(withNotApplicable.applicableSlots, 3);
  assert.equal(withNotApplicable.notRecorded, 1);
  assert.equal(withNotApplicable.notApplicable, 2);
  assert.equal(withNotApplicable.percentage, 66.7);

  const allNotApplicable = calculateDayStats(today, today, {
    fajr: 'not_applicable',
    dhuhr: 'not_applicable',
    asr: 'not_applicable',
    maghrib: 'not_applicable',
    isha: 'not_applicable',
  });
  assert.equal(allNotApplicable.applicableSlots, 0);
  assert.equal(allNotApplicable.percentage, null);
});

test('Future dates are excluded from range stats and locked for students', () => {
  const start = '2026-12-01';
  const today = '2026-12-04';
  const future = '2026-12-05';

  assert.equal(getProgramDayNumber(start, today), 4);
  assert.equal(canStudentEditDate(future, today, start, true, 7).allowed, false);
  assert.equal(canStudentEditDate(future, today, start, true, 7).reason, 'future_date');
  assert.equal(canStudentEditDate('2026-12-03', today, start, false, 0).reason, 'past_locked');
  assert.equal(canStudentEditDate('2026-12-03', today, start, true, 2).allowed, true);
  assert.equal(canStudentEditDate('2026-12-01', today, start, true, 2).allowed, false);

  const stats = calculateRangeStats([today, future], today, {
    [today]: { fajr: 'performed', dhuhr: 'performed', asr: 'performed', maghrib: 'missed', isha: 'not_recorded' },
    [future]: { fajr: 'performed', dhuhr: 'performed', asr: 'performed', maghrib: 'performed', isha: 'performed' },
  });
  assert.equal(stats.totalSlots, 5);
  assert.equal(stats.performed, 3);
  assert.equal(stats.missed, 1);
  assert.equal(stats.notRecorded, 1);
  assert.equal(stats.percentage, 60);
});

test('Weekly and Monthly reports split 30 days into 4 weeks + 2-day final period (150 slots)', () => {
  const start = '2026-12-01';
  const today = '2026-12-04';
  const end = addDays(start, 29);
  assert.equal(end, '2026-12-30');

  const weeks = calculateWeeklyReports(start, today, {
    '2026-12-01': { fajr: 'performed', dhuhr: 'performed', asr: 'performed', maghrib: 'performed', isha: 'performed' },
    '2026-12-02': { fajr: 'performed', dhuhr: 'performed', asr: 'missed', maghrib: 'performed', isha: 'performed' },
  });
  assert.equal(weeks.length, 5);
  assert.equal(weeks[0].dailyStats.length, 7);
  assert.equal(weeks[3].dailyStats.length, 7);
  assert.equal(weeks[4].dailyStats.length, 2);
  assert.equal(weeks[4].isFinalTwoDayPeriod, true);
  assert.equal(weeks[0].isProvisional, true);
  assert.equal(weeks[1].hasStarted, false);

  const monthly = calculateMonthlyReport(start, today, {
    '2026-12-01': { fajr: 'performed', dhuhr: 'performed', asr: 'performed', maghrib: 'performed', isha: 'performed' },
  });
  assert.equal(monthly.totalProgramDays, 30);
  assert.equal(monthly.totalProgramSlots, 150);
  assert.equal(monthly.elapsedDays, 4);
  assert.equal(monthly.remainingDays, 26);
  assert.equal(monthly.isCompleted, false);
  assert.equal(monthly.stats.prayerBreakdown.fajr.performed, 1);
});

test('Mobile masking protects student PII', () => {
  assert.equal(maskMobileNumber('+923001234567'), '+923••••567');
});

test('Pakistani mobile numbers normalize identically across formats', () => {
  assert.equal(normalizeMobileNumber('0349-4977739'), '+923494977739');
  assert.equal(normalizeMobileNumber('03494977739'), '+923494977739');
  assert.equal(normalizeMobileNumber('923494977739'), '+923494977739');
  assert.equal(normalizeMobileNumber('+92 349 4977739'), '+923494977739');
  assert.equal(normalizeMobileNumber('0092316-4018523'), '+923164018523');
  assert.equal(normalizeMobileNumber('03164018523'), '+923164018523');
  assert.equal(toWhatsAppDigits('0349-4977739'), '923494977739');
  assert.equal(isValidMobileNumber('0349-4977739'), true);
  assert.equal(isValidMobileNumber('+923164018523'), true);
  assert.equal(isValidMobileNumber('0312'), false);
  assert.equal(isValidMobileNumber('+92300123'), false);
});

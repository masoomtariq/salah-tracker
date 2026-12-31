import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  clearSessionCookie,
  createSelectionToken,
  createSession,
  extractToken,
  getEnvAdminConfig,
  hashToken,
  hashWithSalt,
  requireSession,
  setSessionCookie,
  timingSafeStringEqual,
  verifySaltedHash,
  verifySelectionToken,
  type AuthedRequest,
} from './src/server/auth.ts';
import {
  BACKUPS_DIR,
  checkDatabaseConnection,
  createDatabaseBackup,
  DB_PATH,
  getDb,
} from './src/server/db.ts';
import { createRateLimiter } from './src/server/rateLimit.ts';
import {
  addDays,
  ATTENDANCE_STATUSES,
  calculateDayStats,
  calculateMonthlyReport,
  calculateRangeStats,
  canStudentEditDate,
  getKarachiDateString,
  isValidMobileNumber,
  maskMobileNumber,
  normalizeMobileNumber,
  PRAYER_KEYS,
  toWhatsAppDigits,
  type AttendanceByDate,
  type AttendanceStatus,
  type PrayerKey,
} from './src/utils/salahLogic.ts';

dotenv.config();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err && typeof err === 'object' && 'type' in err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Malformed JSON request body.' });
  }
  return next(err);
});

// Security headers (never set X-Frame-Options because AI Studio runs in an iframe)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const otpRequestLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 8,
  keyPrefix: 'otp_req',
});

const authVerifyLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 25,
  keyPrefix: 'auth_verify',
});

function isValidPrayer(p: unknown): p is PrayerKey {
  return typeof p === 'string' && (PRAYER_KEYS as string[]).includes(p);
}

function isValidStatus(s: unknown): s is AttendanceStatus {
  return typeof s === 'string' &&
    ['performed', 'missed', 'not_recorded', 'not_applicable'].includes(s);
}

function getActiveProgram(db: ReturnType<typeof getDb>) {
  return db
    .prepare(
      `SELECT id, title_en, title_ur, start_date, end_date, is_active,
              allow_past_student_edits, past_edit_window_days, created_at
       FROM salah_programs WHERE is_active = 1 ORDER BY created_at DESC LIMIT 1`
    )
    .get() as
    | {
        id: string;
        title_en: string;
        title_ur: string;
        start_date: string;
        end_date: string;
        is_active: number;
        allow_past_student_edits: number;
        past_edit_window_days: number;
        created_at: string;
      }
    | undefined;
}

function getAttendanceMapForStudent(
  db: ReturnType<typeof getDb>,
  studentId: string,
  programId: string
): AttendanceByDate {
  const rows = db
    .prepare(
      `SELECT date, prayer_name, status FROM prayer_attendance
       WHERE student_id = ? AND program_id = ?`
    )
    .all(studentId, programId) as Array<{
    date: string;
    prayer_name: PrayerKey;
    status: AttendanceStatus;
  }>;

  const map: AttendanceByDate = {};
  for (const r of rows) {
    if (!map[r.date]) map[r.date] = {};
    map[r.date][r.prayer_name] = r.status;
  }
  return map;
}

function getAcademySettings(db: ReturnType<typeof getDb>) {
  return db
    .prepare(
      `SELECT academy_name_en, academy_name_ur, logo_url,
              tagline_en, tagline_ur, subtitle_en, subtitle_ur,
              phone_1, phone_2, whatsapp_primary, whatsapp_secondary, address,
              daily_reminder_default, weekly_report_notify, retention_days,
              last_backup_at, updated_at
       FROM academy_settings WHERE id = 1`
    )
    .get() as {
    academy_name_en: string;
    academy_name_ur: string;
    logo_url: string;
    tagline_en: string;
    tagline_ur: string;
    subtitle_en: string;
    subtitle_ur: string;
    phone_1: string;
    phone_2: string;
    whatsapp_primary: string;
    whatsapp_secondary: string;
    address: string;
    daily_reminder_default: number;
    weekly_report_notify: number;
    retention_days: number;
    last_backup_at: string;
    updated_at: string;
  };
}

function serializeAcademySettings(s: ReturnType<typeof getAcademySettings>) {
  return {
    academyNameEn: s.academy_name_en,
    academyNameUr: s.academy_name_ur,
    logoUrl: s.logo_url,
    taglineEn: s.tagline_en || 'We Build Confidence',
    taglineUr: s.tagline_ur || 'ہم اعتماد کی تعمیر کرتے ہیں',
    subtitleEn: s.subtitle_en || 'Salah Attendance & Student Monitoring System',
    subtitleUr: s.subtitle_ur || 'نظامِ پابندیِ نماز و نگرانیِ طلبہ',
    phone1: s.phone_1 || '0349-4977739',
    phone2: s.phone_2 || '0316-4018523',
    whatsappPrimary: s.whatsapp_primary || '923494977739',
    whatsappSecondary: s.whatsapp_secondary || '923164018523',
    address:
      s.address ||
      'R-Block Main Market, Plaza No. R-222, Lahore Motorway City, Lahore, Pakistan.',
  };
}

function generateUniqueStudentCode(db: ReturnType<typeof getDb>): string {
  const countRow = db
    .prepare('SELECT COUNT(*) as cnt FROM students')
    .get() as { cnt: number };
  let num = 1001 + countRow.cnt;
  for (let i = 0; i < 50; i++) {
    const code = `ST-${num + i}`;
    const exists = db
      .prepare('SELECT id FROM students WHERE student_code = ?')
      .get(code);
    if (!exists) return code;
  }
  return `ST-${crypto.randomInt(10000, 99999)}`;
}

// ---------- PUBLIC ENDPOINTS ----------

app.get('/api/health', (_req, res) => {
  try {
    const db = getDb();
    const dbConnected = checkDatabaseConnection(db);
    if (!dbConnected) {
      return res.status(503).json({ ok: false, dbConnected: false });
    }
    return res.json({
      ok: true,
      dbConnected: true,
      todayKarachi: getKarachiDateString(),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Health check error:', err);
    return res.status(503).json({ ok: false, dbConnected: false });
  }
});

app.get('/api/public/context', (_req, res) => {
  try {
    const db = getDb();
    const dbConnected = checkDatabaseConnection(db);
    const settings = getAcademySettings(db);
    const activeProgram = getActiveProgram(db);
    const todayKarachi = getKarachiDateString();
    res.json({
      todayKarachi,
      timezone: 'Asia/Karachi',
      dbConnected,
      settings: serializeAcademySettings(settings),
      activeProgram: activeProgram
        ? {
            id: activeProgram.id,
            titleEn: activeProgram.title_en,
            titleUr: activeProgram.title_ur,
            startDate: activeProgram.start_date,
            endDate: activeProgram.end_date,
          }
        : null,
    });
  } catch (err) {
    console.error('Failed to load public context:', err);
    res.status(500).json({ error: 'Unable to load academy settings' });
  }
});

app.get('/api/auth/session', (req: AuthedRequest, res) => {
  const { token } = extractToken(req);
  if (!token) {
    return res.json({ authenticated: false });
  }
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, subject_type, subject_id, subject_slot, expires_at
       FROM sessions WHERE token_hash = ?`
    )
    .get(hashToken(token)) as
    | {
        id: string;
        subject_type: 'student' | 'head_admin';
        subject_id: string;
        subject_slot: string;
        expires_at: number;
      }
    | undefined;

  if (!row || row.expires_at < Date.now()) {
    return res.json({ authenticated: false });
  }

  if (row.subject_type === 'student') {
    const stu = db
      .prepare(
        `SELECT id, student_code, full_name, mobile_number, preferred_language, status
         FROM students WHERE id = ?`
      )
      .get(row.subject_id) as
      | {
          id: string;
          student_code: string;
          full_name: string;
          mobile_number: string;
          preferred_language: 'en' | 'ur';
          status: string;
        }
      | undefined;
    if (!stu || stu.status === 'inactive') {
      return res.json({ authenticated: false });
    }
    return res.json({
      authenticated: true,
      role: 'student',
      token,
      user: {
        id: stu.id,
        studentCode: stu.student_code,
        fullName: stu.full_name,
        maskedMobile: maskMobileNumber(stu.mobile_number),
        preferredLanguage: stu.preferred_language,
        status: stu.status,
      },
    });
  }

  const admin = db
    .prepare(
      `SELECT id, slot, display_name, email, mobile_number, status, preferred_language
       FROM administrators WHERE id = ?`
    )
    .get(row.subject_id) as
    | {
        id: string;
        slot: string;
        display_name: string;
        email: string;
        mobile_number: string;
        status: string;
        preferred_language: 'en' | 'ur';
      }
    | undefined;
  if (!admin || admin.status === 'inactive') {
    return res.json({ authenticated: false });
  }
  return res.json({
    authenticated: true,
    role: 'head_admin',
    token,
    user: {
      id: admin.id,
      slot: admin.slot,
      displayName: admin.display_name,
      email: admin.email,
      maskedMobile: admin.mobile_number ? maskMobileNumber(admin.mobile_number) : '',
      preferredLanguage: admin.preferred_language,
    },
  });
});

app.post('/api/auth/logout', (req: AuthedRequest, res) => {
  const { token } = extractToken(req);
  if (token) {
    const db = getDb();
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

// ---------- STUDENT OTP & REGISTRATION ----------

app.post('/api/auth/request-otp', otpRequestLimiter, (req, res) => {
  try {
    const rawMobile = typeof req.body?.mobileNumber === 'string' ? req.body.mobileNumber : '';
    const purpose = req.body?.purpose as 'register' | 'login' | 'recovery';
    const mobileNumber = normalizeMobileNumber(rawMobile);

    if (!isValidMobileNumber(mobileNumber)) {
      return res.status(400).json({
        error: 'Please enter a valid mobile number (e.g. 03XX-XXXXXXX or +923XXXXXXXXX).',
      });
    }
    if (!['register', 'login', 'recovery'].includes(purpose)) {
      return res.status(400).json({ error: 'Invalid verification purpose.' });
    }

    const db = getDb();
    const existingWithMobile = db
      .prepare('SELECT id, full_name, status FROM students WHERE mobile_number = ?')
      .all(mobileNumber) as Array<{ id: string; full_name: string; status: string }>;

    if (purpose === 'login' || purpose === 'recovery') {
      if (existingWithMobile.length === 0) {
        return res.status(404).json({
          error: 'No registered student account was found for this mobile number.',
        });
      }
    }

    const otpCode = String(crypto.randomInt(100000, 999999));
    const { hash, salt } = hashWithSalt(otpCode);
    const challengeId = crypto.randomUUID();
    const expiresAt = Date.now() + 10 * 60 * 1000;

    db.prepare(
      `INSERT INTO otp_challenges (id, mobile_number, purpose, code_hash, salt, attempts, expires_at, consumed, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, 0, ?)`
    ).run(
      challengeId,
      mobileNumber,
      purpose,
      hash,
      salt,
      expiresAt,
      new Date().toISOString()
    );

    const isPreviewMode = (process.env.OTP_DELIVERY_MODE || 'preview') === 'preview';
    res.json({
      challengeId,
      expiresInSeconds: 600,
      hasExistingAccountOnMobile: existingWithMobile.length > 0,
      existingCount: existingWithMobile.length,
      ...(isPreviewMode ? { previewOtp: otpCode } : {}),
    });
  } catch (err) {
    console.error('OTP request error:', err);
    res.status(500).json({ error: 'Failed to send verification code.' });
  }
});

function verifyAndConsumeOtp(
  db: ReturnType<typeof getDb>,
  params: { challengeId: string; mobileNumber: string; otpCode: string; purpose: string }
): { ok: boolean; error?: string } {
  const row = db
    .prepare(
      `SELECT id, mobile_number, purpose, code_hash, salt, attempts, expires_at, consumed
       FROM otp_challenges WHERE id = ?`
    )
    .get(params.challengeId) as
    | {
        id: string;
        mobile_number: string;
        purpose: string;
        code_hash: string;
        salt: string;
        attempts: number;
        expires_at: number;
        consumed: number;
      }
    | undefined;

  if (!row || row.consumed === 1 || row.purpose !== params.purpose) {
    return { ok: false, error: 'Verification code is invalid or already used.' };
  }
  if (row.mobile_number !== params.mobileNumber) {
    return { ok: false, error: 'Mobile number does not match verification request.' };
  }
  if (row.expires_at < Date.now()) {
    return { ok: false, error: 'Verification code has expired. Please request a new code.' };
  }
  if (row.attempts >= 5) {
    return { ok: false, error: 'Too many failed attempts. Please request a new code.' };
  }

  const valid = verifySaltedHash(params.otpCode.trim(), row.code_hash, row.salt);
  if (!valid) {
    db.prepare('UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ?').run(row.id);
    return { ok: false, error: 'Incorrect verification code.' };
  }

  db.prepare('UPDATE otp_challenges SET consumed = 1 WHERE id = ?').run(row.id);
  return { ok: true };
}

app.post('/api/auth/register', authVerifyLimiter, (req, res) => {
  try {
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const mobileNumber = normalizeMobileNumber(
      typeof req.body?.mobileNumber === 'string' ? req.body.mobileNumber : ''
    );
    const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId : '';
    const otpCode = typeof req.body?.otpCode === 'string' ? req.body.otpCode : '';
    const preferredLanguage = req.body?.preferredLanguage === 'ur' ? 'ur' : 'en';
    const isMinor = Boolean(req.body?.isMinor);
    const guardianName = typeof req.body?.guardianName === 'string' ? req.body.guardianName.trim() : '';
    const guardianConsent = Boolean(req.body?.guardianConsent);
    const isSiblingUnderGuardian = Boolean(req.body?.isSiblingUnderGuardian);
    const rememberMe = Boolean(req.body?.rememberMe);
    const recoveryPin = typeof req.body?.recoveryPin === 'string' ? req.body.recoveryPin.trim() : '';

    if (fullName.length < 2 || fullName.length > 100) {
      return res.status(400).json({ error: 'Full name must be between 2 and 100 characters.' });
    }
    if (!isValidMobileNumber(mobileNumber)) {
      return res.status(400).json({
        error: 'Valid mobile number is required (e.g. 03XX-XXXXXXX or +923XXXXXXXXX).',
      });
    }
    if (isMinor && (!guardianName || !guardianConsent)) {
      return res.status(400).json({
        error: 'Parent or guardian name and consent are required for younger students.',
      });
    }
    if (recoveryPin && !/^[0-9]{4,6}$/.test(recoveryPin)) {
      return res.status(400).json({ error: 'Recovery PIN must be 4 to 6 digits.' });
    }

    const db = getDb();
    const otpCheck = verifyAndConsumeOtp(db, {
      challengeId,
      mobileNumber,
      otpCode,
      purpose: 'register',
    });
    if (!otpCheck.ok) {
      return res.status(400).json({ error: otpCheck.error });
    }

    // Duplicate & sibling check
    const existingMobileRows = db
      .prepare('SELECT id, full_name FROM students WHERE mobile_number = ?')
      .all(mobileNumber) as Array<{ id: string; full_name: string }>;

    const exactDuplicate = existingMobileRows.find(
      (r) => r.full_name.trim().toLowerCase() === fullName.toLowerCase()
    );
    if (exactDuplicate) {
      return res.status(409).json({
        error:
          'A student account with this exact name and mobile number already exists. Please log in instead.',
      });
    }

    if (existingMobileRows.length > 0 && !isSiblingUnderGuardian && !isMinor) {
      return res.status(409).json({
        error:
          'This mobile number is already registered. If registering a sibling under a guardian mobile, please enable the sibling/guardian option.',
        code: 'SIBLING_CONFIRM_REQUIRED',
      });
    }

    const studentId = `stu_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const studentCode = generateUniqueStudentCode(db);
    const nowIso = new Date().toISOString();

    let pinHash = '';
    let pinSalt = '';
    if (recoveryPin) {
      const hashed = hashWithSalt(recoveryPin);
      pinHash = hashed.hash;
      pinSalt = hashed.salt;
    }

    db.prepare(
      'INSERT INTO users (id, role, preferred_language, created_at) VALUES (?, ?, ?, ?)'
    ).run(studentId, 'student', preferredLanguage, nowIso);

    db.prepare(
      `INSERT INTO students (
        id, student_code, full_name, mobile_number, preferred_language,
        is_minor, guardian_name, guardian_consent, status, reminders_enabled,
        reminder_time, recovery_pin_hash, recovery_pin_salt, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 1, '20:30', ?, ?, ?, ?)`
    ).run(
      studentId,
      studentCode,
      fullName,
      mobileNumber,
      preferredLanguage,
      isMinor ? 1 : 0,
      guardianName,
      guardianConsent ? 1 : 0,
      pinHash,
      pinSalt,
      nowIso,
      nowIso
    );

    const activeProgram = getActiveProgram(db);
    if (activeProgram) {
      db.prepare(
        'INSERT INTO program_enrollments (id, student_id, program_id, enrolled_at) VALUES (?, ?, ?, ?)'
      ).run(`enr_${crypto.randomUUID().slice(0, 12)}`, studentId, activeProgram.id, nowIso);
    }

    db.prepare(
      `INSERT INTO notifications (id, student_id, type, message_en, message_ur, is_read, created_at)
       VALUES (?, ?, 'daily_reminder', ?, ?, 0, ?)`
    ).run(
      crypto.randomUUID(),
      studentId,
      `Assalamu Alaikum ${fullName}! Welcome to MIR ACADEMY's 30-Day Salah Program. Your Student ID is ${studentCode}.`,
      `السلام علیکم ${fullName}! میر اکیڈمی کے 30 روزہ پابندیِ نماز پروگرام میں خوش آمدید۔ آپ کی اسٹوڈنٹ آئی ڈی ${studentCode} ہے۔`,
      nowIso
    );

    const { token, expiresAt } = createSession(db, {
      subjectType: 'student',
      subjectId: studentId,
      rememberMe,
    });
    if (rememberMe) {
      setSessionCookie(res, token, expiresAt);
    }

    res.status(201).json({
      token,
      user: {
        id: studentId,
        studentCode,
        fullName,
        maskedMobile: maskMobileNumber(mobileNumber),
        preferredLanguage,
        status: 'active',
      },
    });
  } catch (err) {
    console.error('Registration error:', err);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

app.post('/api/auth/login-otp', authVerifyLimiter, (req, res) => {
  try {
    const mobileNumber = normalizeMobileNumber(
      typeof req.body?.mobileNumber === 'string' ? req.body.mobileNumber : ''
    );
    const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId : '';
    const otpCode = typeof req.body?.otpCode === 'string' ? req.body.otpCode : '';
    const selectionToken = typeof req.body?.selectionToken === 'string' ? req.body.selectionToken : '';
    const studentCode = typeof req.body?.studentCode === 'string' ? req.body.studentCode.trim() : '';
    const rememberMe = Boolean(req.body?.rememberMe);

    const db = getDb();
    let verifiedMobile: string | null = null;

    if (selectionToken && studentCode) {
      verifiedMobile = verifySelectionToken(selectionToken);
      if (!verifiedMobile) {
        return res.status(401).json({ error: 'Profile selection expired. Please verify OTP again.' });
      }
    } else {
      const otpCheck = verifyAndConsumeOtp(db, {
        challengeId,
        mobileNumber,
        otpCode,
        purpose: 'login',
      });
      if (!otpCheck.ok) {
        return res.status(400).json({ error: otpCheck.error });
      }
      verifiedMobile = mobileNumber;
    }

    const matches = db
      .prepare(
        `SELECT id, student_code, full_name, mobile_number, preferred_language, status
         FROM students WHERE mobile_number = ? ORDER BY created_at ASC`
      )
      .all(verifiedMobile) as Array<{
      id: string;
      student_code: string;
      full_name: string;
      mobile_number: string;
      preferred_language: 'en' | 'ur';
      status: string;
    }>;

    const activeMatches = matches.filter((m) => m.status !== 'inactive');
    if (activeMatches.length === 0) {
      return res.status(403).json({
        error: 'No active student profile is associated with this mobile number.',
      });
    }

    let chosen = activeMatches[0];
    if (activeMatches.length > 1) {
      if (!studentCode) {
        const selToken = createSelectionToken(verifiedMobile);
        return res.json({
          requiresProfileSelection: true,
          selectionToken: selToken,
          profiles: activeMatches.map((m) => ({
            studentCode: m.student_code,
            fullName: m.full_name,
          })),
        });
      }
      const found = activeMatches.find((m) => m.student_code === studentCode);
      if (!found) {
        return res.status(404).json({ error: 'Selected student profile not found.' });
      }
      chosen = found;
    }

    const { token, expiresAt } = createSession(db, {
      subjectType: 'student',
      subjectId: chosen.id,
      rememberMe,
    });
    if (rememberMe) {
      setSessionCookie(res, token, expiresAt);
    }

    res.json({
      token,
      user: {
        id: chosen.id,
        studentCode: chosen.student_code,
        fullName: chosen.full_name,
        maskedMobile: maskMobileNumber(chosen.mobile_number),
        preferredLanguage: chosen.preferred_language,
        status: chosen.status,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

app.post('/api/auth/recover', authVerifyLimiter, (req, res) => {
  try {
    const mobileNumber = normalizeMobileNumber(
      typeof req.body?.mobileNumber === 'string' ? req.body.mobileNumber : ''
    );
    const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId : '';
    const otpCode = typeof req.body?.otpCode === 'string' ? req.body.otpCode : '';
    const studentCode = typeof req.body?.studentCode === 'string' ? req.body.studentCode.trim() : '';
    const newRecoveryPin = typeof req.body?.newRecoveryPin === 'string' ? req.body.newRecoveryPin.trim() : '';

    const db = getDb();
    const otpCheck = verifyAndConsumeOtp(db, {
      challengeId,
      mobileNumber,
      otpCode,
      purpose: 'recovery',
    });
    if (!otpCheck.ok) {
      return res.status(400).json({ error: otpCheck.error });
    }

    const rows = db
      .prepare(
        `SELECT id, student_code, full_name, mobile_number, preferred_language, status
         FROM students WHERE mobile_number = ?`
      )
      .all(mobileNumber) as Array<{
      id: string;
      student_code: string;
      full_name: string;
      mobile_number: string;
      preferred_language: 'en' | 'ur';
      status: string;
    }>;

    const target = studentCode
      ? rows.find((r) => r.student_code === studentCode)
      : rows[0];
    if (!target) {
      return res.status(404).json({ error: 'Student account not found.' });
    }

    if (newRecoveryPin && /^[0-9]{4,6}$/.test(newRecoveryPin)) {
      const hashed = hashWithSalt(newRecoveryPin);
      db.prepare(
        'UPDATE students SET recovery_pin_hash = ?, recovery_pin_salt = ?, updated_at = ? WHERE id = ?'
      ).run(hashed.hash, hashed.salt, new Date().toISOString(), target.id);
    }

    const { token } = createSession(db, {
      subjectType: 'student',
      subjectId: target.id,
      rememberMe: false,
    });

    res.json({
      token,
      recoveredStudentCode: target.student_code,
      profilesOnMobile: rows.map((r) => ({ studentCode: r.student_code, fullName: r.full_name })),
      user: {
        id: target.id,
        studentCode: target.student_code,
        fullName: target.full_name,
        maskedMobile: maskMobileNumber(target.mobile_number),
        preferredLanguage: target.preferred_language,
        status: target.status,
      },
    });
  } catch (err) {
    console.error('Recovery error:', err);
    res.status(500).json({ error: 'Account recovery failed.' });
  }
});

// ---------- STUDENT PROTECTED ENDPOINTS ----------

app.get('/api/student/dashboard', requireSession('student'), (req: AuthedRequest, res) => {
  try {
    const db = getDb();
    const studentId = req.session!.subjectId;
    const student = db
      .prepare(
        `SELECT id, student_code, full_name, mobile_number, preferred_language,
                is_minor, guardian_name, guardian_consent, status, reminders_enabled,
                reminder_time, created_at
         FROM students WHERE id = ?`
      )
      .get(studentId) as {
      id: string;
      student_code: string;
      full_name: string;
      mobile_number: string;
      preferred_language: 'en' | 'ur';
      is_minor: number;
      guardian_name: string;
      guardian_consent: number;
      status: string;
      reminders_enabled: number;
      reminder_time: string;
      created_at: string;
    };

    const activeProgram = getActiveProgram(db);
    const allPrograms = db
      .prepare(
        `SELECT sp.id, sp.title_en, sp.title_ur, sp.start_date, sp.end_date, sp.is_active,
                sp.allow_past_student_edits, sp.past_edit_window_days
         FROM salah_programs sp
         INNER JOIN program_enrollments pe ON pe.program_id = sp.id
         WHERE pe.student_id = ?
         ORDER BY sp.start_date DESC`
      )
      .all(studentId) as Array<{
      id: string;
      title_en: string;
      title_ur: string;
      start_date: string;
      end_date: string;
      is_active: number;
      allow_past_student_edits: number;
      past_edit_window_days: number;
    }>;

    // Ensure student is enrolled in active program
    if (activeProgram && !allPrograms.some((p) => p.id === activeProgram.id)) {
      db.prepare(
        'INSERT OR IGNORE INTO program_enrollments (id, student_id, program_id, enrolled_at) VALUES (?, ?, ?, ?)'
      ).run(
        `enr_${crypto.randomUUID().slice(0, 12)}`,
        studentId,
        activeProgram.id,
        new Date().toISOString()
      );
      allPrograms.unshift(activeProgram);
    }

    const requestedProgramId =
      typeof req.query.programId === 'string' && req.query.programId
        ? req.query.programId
        : activeProgram?.id;

    const selectedProgram =
      allPrograms.find((p) => p.id === requestedProgramId) || activeProgram || allPrograms[0];

    const attendanceByDate = selectedProgram
      ? getAttendanceMapForStudent(db, studentId, selectedProgram.id)
      : {};

    const notifications = db
      .prepare(
        `SELECT id, type, message_en, message_ur, is_read, created_at
         FROM notifications WHERE student_id = ? ORDER BY created_at DESC LIMIT 20`
      )
      .all(studentId) as Array<{
      id: string;
      type: string;
      message_en: string;
      message_ur: string;
      is_read: number;
      created_at: string;
    }>;

    const settings = getAcademySettings(db);
    const lastSavedRow = selectedProgram
      ? (db
          .prepare(
            `SELECT MAX(updated_at) as last_saved_at
             FROM prayer_attendance WHERE student_id = ? AND program_id = ?`
          )
          .get(studentId, selectedProgram.id) as { last_saved_at: string | null } | undefined)
      : undefined;

    res.json({
      todayKarachi: getKarachiDateString(),
      dbConnected: checkDatabaseConnection(db),
      lastSavedAt: lastSavedRow?.last_saved_at || null,
      student: {
        id: student.id,
        studentCode: student.student_code,
        fullName: student.full_name,
        mobileNumber: student.mobile_number,
        maskedMobile: maskMobileNumber(student.mobile_number),
        preferredLanguage: student.preferred_language,
        isMinor: student.is_minor === 1,
        guardianName: student.guardian_name,
        guardianConsent: student.guardian_consent === 1,
        status: student.status,
        remindersEnabled: student.reminders_enabled === 1,
        reminderTime: student.reminder_time,
        createdAt: student.created_at,
      },
      selectedProgram: selectedProgram
        ? {
            id: selectedProgram.id,
            titleEn: selectedProgram.title_en,
            titleUr: selectedProgram.title_ur,
            startDate: selectedProgram.start_date,
            endDate: selectedProgram.end_date,
            isActive: selectedProgram.is_active === 1,
            allowPastStudentEdits: selectedProgram.allow_past_student_edits === 1,
            pastEditWindowDays: selectedProgram.past_edit_window_days,
          }
        : null,
      programs: allPrograms.map((p) => ({
        id: p.id,
        titleEn: p.title_en,
        titleUr: p.title_ur,
        startDate: p.start_date,
        endDate: p.end_date,
        isActive: p.is_active === 1,
      })),
      attendanceByDate,
      notifications: notifications.map((n) => ({
        id: n.id,
        type: n.type,
        messageEn: n.message_en,
        messageUr: n.message_ur,
        isRead: n.is_read === 1,
        createdAt: n.created_at,
      })),
      academySettings: serializeAcademySettings(settings),
    });
  } catch (err) {
    console.error('Student dashboard fetch error:', err);
    res.status(500).json({ error: 'Failed to load student dashboard.' });
  }
});

app.put('/api/student/attendance', requireSession('student'), (req: AuthedRequest, res) => {
  try {
    const studentId = req.session!.subjectId;
    const programId = typeof req.body?.programId === 'string' ? req.body.programId : '';
    const dateStr = typeof req.body?.date === 'string' ? req.body.date : '';
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dateStr)) {
      return res.status(400).json({ error: 'Invalid attendance date format.' });
    }
    if (entries.length === 0 || entries.length > 5) {
      return res.status(400).json({ error: 'Provide between 1 and 5 prayer entries.' });
    }

    const db = getDb();
    const program = db
      .prepare(
        `SELECT sp.id, sp.start_date, sp.allow_past_student_edits, sp.past_edit_window_days
         FROM salah_programs sp
         INNER JOIN program_enrollments pe ON pe.program_id = sp.id
         WHERE sp.id = ? AND pe.student_id = ?`
      )
      .get(programId, studentId) as
      | {
          id: string;
          start_date: string;
          allow_past_student_edits: number;
          past_edit_window_days: number;
        }
      | undefined;

    if (!program) {
      return res.status(404).json({ error: 'Enrolled program not found.' });
    }

    const todayStr = getKarachiDateString();
    const permission = canStudentEditDate(
      dateStr,
      todayStr,
      program.start_date,
      program.allow_past_student_edits === 1,
      program.past_edit_window_days
    );

    if (!permission.allowed) {
      const msg =
        permission.reason === 'future_date'
          ? 'Attendance cannot be recorded for future dates.'
          : permission.reason === 'outside_program'
          ? 'Date is outside the 30-day program schedule.'
          : 'Past attendance editing is currently locked by academy policy.';
      return res.status(403).json({ error: msg, reason: permission.reason });
    }

    const nowIso = new Date().toISOString();
    const upsertStmt = db.prepare(
      `INSERT INTO prayer_attendance (id, student_id, program_id, date, prayer_name, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(student_id, program_id, date, prayer_name)
       DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`
    );

    for (const item of entries) {
      if (!isValidPrayer(item?.prayerName) || !isValidStatus(item?.status)) {
        return res.status(400).json({ error: 'Invalid prayer name or status.' });
      }
      upsertStmt.run(
        crypto.randomUUID(),
        studentId,
        programId,
        dateStr,
        item.prayerName,
        item.status,
        nowIso,
        nowIso
      );
    }

    const attendanceByDate = getAttendanceMapForStudent(db, studentId, programId);
    res.json({
      ok: true,
      dbConnected: true,
      savedAt: nowIso,
      date: dateStr,
      attendanceByDate,
    });
  } catch (err) {
    console.error('Attendance save error:', err);
    res.status(500).json({ error: 'Failed to save attendance.' });
  }
});

app.put('/api/student/profile', requireSession('student'), (req: AuthedRequest, res) => {
  try {
    const studentId = req.session!.subjectId;
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const preferredLanguage = req.body?.preferredLanguage === 'ur' ? 'ur' : 'en';
    const guardianName = typeof req.body?.guardianName === 'string' ? req.body.guardianName.trim() : '';
    const remindersEnabled = req.body?.remindersEnabled === false ? 0 : 1;
    const reminderTime =
      typeof req.body?.reminderTime === 'string' && /^[0-2][0-9]:[0-5][0-9]$/.test(req.body.reminderTime)
        ? req.body.reminderTime
        : '20:30';

    if (fullName.length < 2 || fullName.length > 100) {
      return res.status(400).json({ error: 'Full name must be 2–100 characters.' });
    }

    const db = getDb();
    const nowIso = new Date().toISOString();
    db.prepare(
      `UPDATE students
       SET full_name = ?, preferred_language = ?, guardian_name = ?,
           reminders_enabled = ?, reminder_time = ?, updated_at = ?
       WHERE id = ?`
    ).run(fullName, preferredLanguage, guardianName, remindersEnabled, reminderTime, nowIso, studentId);

    db.prepare('UPDATE users SET preferred_language = ? WHERE id = ?').run(
      preferredLanguage,
      studentId
    );

    res.json({ ok: true });
  } catch (err) {
    console.error('Student profile update error:', err);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

app.post('/api/student/notifications/read', requireSession('student'), (req: AuthedRequest, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE student_id = ?').run(
    req.session!.subjectId
  );
  res.json({ ok: true });
});

app.delete('/api/student/account', requireSession('student'), (req: AuthedRequest, res) => {
  const db = getDb();
  const studentId = req.session!.subjectId;
  db.prepare('DELETE FROM sessions WHERE subject_id = ?').run(studentId);
  db.prepare('DELETE FROM students WHERE id = ?').run(studentId);
  db.prepare('DELETE FROM users WHERE id = ?').run(studentId);
  clearSessionCookie(res);
  res.json({ ok: true });
});

// ---------- HEAD ADMINISTRATOR AUTH (2 INDEPENDENT HEADS) ----------

app.get('/api/admin/bootstrap-status', (_req, res) => {
  const db = getDb();
  const admins = db
    .prepare('SELECT slot, email, mobile_number, status, display_name FROM administrators')
    .all() as Array<{
    slot: 'head_admin_1' | 'head_admin_2';
    email: string;
    mobile_number: string;
    status: string;
    display_name: string;
  }>;

  const buildStatus = (slot: 'head_admin_1' | 'head_admin_2') => {
    const envCfg = getEnvAdminConfig(slot);
    const dbRow = admins.find((a) => a.slot === slot);
    const effectiveMobile = dbRow?.mobile_number || envCfg?.mobileNumber || '';
    return {
      configuredViaEnv: Boolean(envCfg),
      claimed: Boolean(dbRow) || Boolean(envCfg),
      hasMobile: Boolean(effectiveMobile),
      maskedMobile: effectiveMobile ? maskMobileNumber(effectiveMobile) : '',
      status: dbRow?.status || 'active',
      displayName:
        dbRow?.display_name ||
        (slot === 'head_admin_1' ? 'Head Administrator 1' : 'Head Administrator 2'),
    };
  };

  res.json({
    head_admin_1: buildStatus('head_admin_1'),
    head_admin_2: buildStatus('head_admin_2'),
  });
});

app.post('/api/admin/claim', authVerifyLimiter, (req, res) => {
  try {
    const slot = req.body?.slot;
    const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
    const rawMobile = typeof req.body?.mobileNumber === 'string' ? req.body.mobileNumber : '';
    const mobileNumber = normalizeMobileNumber(rawMobile);
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const email = rawEmail || `${slot}@admin.miracademy.local`;
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const recoveryCode =
      typeof req.body?.recoveryCode === 'string' ? req.body.recoveryCode.trim() : '';

    if (slot !== 'head_admin_1' && slot !== 'head_admin_2') {
      return res.status(400).json({ error: 'Invalid Head Administrator slot.' });
    }
    if (getEnvAdminConfig(slot)) {
      return res.status(403).json({
        error: 'This Head Administrator slot is managed via server environment variables.',
      });
    }
    if (displayName.length < 2 || displayName.length > 100) {
      return res.status(400).json({ error: 'Display name must be 2–100 characters.' });
    }
    if (!isValidMobileNumber(mobileNumber)) {
      return res.status(400).json({
        error: 'Please enter a valid Pakistani or international mobile number (e.g. 03XX-XXXXXXX or +923XXXXXXXXX).',
      });
    }
    if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      return res.status(400).json({ error: 'Please enter a valid administrator email address.' });
    }
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    if (recoveryCode && recoveryCode.length < 6) {
      return res.status(400).json({ error: 'Recovery backup key must be at least 6 characters.' });
    }

    const db = getDb();
    const existingSlot = db
      .prepare('SELECT id FROM administrators WHERE slot = ?')
      .get(slot);
    if (existingSlot) {
      return res.status(409).json({
        error: 'This Head Administrator account has already been initialized. Please sign in.',
      });
    }

    const existingMobile = db
      .prepare('SELECT id FROM administrators WHERE mobile_number = ?')
      .get(mobileNumber);
    if (existingMobile) {
      return res.status(409).json({
        error: 'This mobile number is already assigned to the other Head Administrator account.',
      });
    }

    const existingEmail = db
      .prepare('SELECT id FROM administrators WHERE LOWER(email) = ?')
      .get(email);
    if (existingEmail) {
      return res.status(409).json({
        error: 'This email is already assigned to the other Head Administrator account.',
      });
    }

    const adminId = `adm_${slot}`;
    const { hash, salt } = hashWithSalt(password);
    const rec = recoveryCode ? hashWithSalt(recoveryCode) : { hash: '', salt: '' };
    const nowIso = new Date().toISOString();

    db.prepare(
      'INSERT OR IGNORE INTO users (id, role, preferred_language, created_at) VALUES (?, ?, ?, ?)'
    ).run(adminId, 'head_admin', 'en', nowIso);

    db.prepare(
      `INSERT INTO administrators (
        id, slot, display_name, email, mobile_number, status,
        password_hash, salt, recovery_code_hash, recovery_code_salt,
        preferred_language, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, 'en', ?, ?)`
    ).run(
      adminId,
      slot,
      displayName,
      email,
      mobileNumber,
      hash,
      salt,
      rec.hash,
      rec.salt,
      nowIso,
      nowIso
    );

    db.prepare(
      `INSERT INTO audit_logs (id, admin_id, admin_slot, action, target_type, target_id, reason, details_json, created_at)
       VALUES (?, ?, ?, 'ADMIN_ACCOUNT_INITIALIZED', 'administrator', ?, 'Initial secure Head Administrator setup', ?, ?)`
    ).run(
      crypto.randomUUID(),
      adminId,
      slot,
      adminId,
      JSON.stringify({ maskedMobile: maskMobileNumber(mobileNumber) }),
      nowIso
    );

    const rememberMe = Boolean(req.body?.rememberMe);
    const { token, expiresAt } = createSession(db, {
      subjectType: 'head_admin',
      subjectId: adminId,
      subjectSlot: slot,
      rememberMe,
    });
    if (rememberMe) setSessionCookie(res, token, expiresAt);

    res.status(201).json({
      token,
      user: {
        id: adminId,
        slot,
        displayName,
        email,
        maskedMobile: maskMobileNumber(mobileNumber),
        preferredLanguage: 'en',
      },
    });
  } catch (err) {
    console.error('Admin claim error:', err);
    res.status(500).json({ error: 'Failed to initialize Head Administrator account.' });
  }
});

app.post('/api/admin/login', authVerifyLimiter, (req, res) => {
  try {
    const rawInput =
      typeof req.body?.mobileNumber === 'string' && req.body.mobileNumber.trim()
        ? req.body.mobileNumber.trim()
        : typeof req.body?.identifier === 'string' && req.body.identifier.trim()
        ? req.body.identifier.trim()
        : typeof req.body?.phone === 'string' && req.body.phone.trim()
        ? req.body.phone.trim()
        : typeof req.body?.email === 'string'
        ? req.body.email.trim()
        : '';

    const passwordInput = typeof req.body?.password === 'string' ? req.body.password : '';
    const rememberMe = Boolean(req.body?.rememberMe);

    if (!rawInput || !passwordInput) {
      return res.status(400).json({ error: 'Mobile number and password are required.' });
    }

    const isEmailInput = rawInput.includes('@');
    const emailInput = isEmailInput ? rawInput.toLowerCase() : '';
    const mobileNormalized = !isEmailInput ? normalizeMobileNumber(rawInput) : '';

    if (!isEmailInput && !isValidMobileNumber(mobileNormalized)) {
      return res.status(400).json({
        error: 'Invalid mobile number format. Use 03XXXXXXXXX, 923XXXXXXXXX, or +923XXXXXXXXX.',
      });
    }

    const db = getDb();
    const slots: Array<'head_admin_1' | 'head_admin_2'> = ['head_admin_1', 'head_admin_2'];

    for (const slot of slots) {
      const envCfg = getEnvAdminConfig(slot);
      if (envCfg) {
        const mobileMatches =
          Boolean(envCfg.mobileNumber) &&
          Boolean(mobileNormalized) &&
          timingSafeStringEqual(mobileNormalized, envCfg.mobileNumber);
        const emailMatches =
          Boolean(envCfg.email) &&
          Boolean(emailInput) &&
          timingSafeStringEqual(emailInput, envCfg.email);

        if ((mobileMatches || emailMatches) && timingSafeStringEqual(passwordInput, envCfg.password)) {
          const adminId = `adm_${slot}`;
          const nowIso = new Date().toISOString();
          const defaultName =
            slot === 'head_admin_1' ? 'Head Administrator 1' : 'Head Administrator 2';
          db.prepare(
            'INSERT OR IGNORE INTO users (id, role, preferred_language, created_at) VALUES (?, ?, ?, ?)'
          ).run(adminId, 'head_admin', 'en', nowIso);
          const { hash, salt } = hashWithSalt(passwordInput);
          const syncedEmail = envCfg.email || `${slot}@admin.miracademy.local`;
          const syncedMobile = envCfg.mobileNumber || '';
          db.prepare(
            `INSERT INTO administrators (
              id, slot, display_name, email, mobile_number, status,
              password_hash, salt, preferred_language, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, 'en', ?, ?)
            ON CONFLICT(slot) DO UPDATE SET
              email = excluded.email,
              mobile_number = CASE WHEN excluded.mobile_number <> '' THEN excluded.mobile_number ELSE administrators.mobile_number END,
              password_hash = excluded.password_hash,
              salt = excluded.salt,
              status = 'active',
              updated_at = excluded.updated_at`
          ).run(adminId, slot, defaultName, syncedEmail, syncedMobile, hash, salt, nowIso, nowIso);

          const adminRow = db
            .prepare(
              'SELECT id, slot, display_name, email, mobile_number, status, preferred_language FROM administrators WHERE id = ?'
            )
            .get(adminId) as {
            id: string;
            slot: string;
            display_name: string;
            email: string;
            mobile_number: string;
            status: string;
            preferred_language: 'en' | 'ur';
          };

          const { token, expiresAt } = createSession(db, {
            subjectType: 'head_admin',
            subjectId: adminRow.id,
            subjectSlot: adminRow.slot,
            rememberMe,
          });
          if (rememberMe) setSessionCookie(res, token, expiresAt);

          return res.json({
            token,
            user: {
              id: adminRow.id,
              slot: adminRow.slot,
              displayName: adminRow.display_name,
              email: adminRow.email,
              maskedMobile: adminRow.mobile_number ? maskMobileNumber(adminRow.mobile_number) : '',
              preferredLanguage: adminRow.preferred_language,
            },
          });
        }
      }
    }

    // Lookup database-claimed administrator by normalized mobile number OR email
    const dbAdmin = (
      mobileNormalized
        ? db
            .prepare(
              `SELECT id, slot, display_name, email, mobile_number, status, password_hash, salt, preferred_language
               FROM administrators WHERE mobile_number = ?`
            )
            .get(mobileNormalized)
        : db
            .prepare(
              `SELECT id, slot, display_name, email, mobile_number, status, password_hash, salt, preferred_language
               FROM administrators WHERE LOWER(email) = ?`
            )
            .get(emailInput)
    ) as
      | {
          id: string;
          slot: 'head_admin_1' | 'head_admin_2';
          display_name: string;
          email: string;
          mobile_number: string;
          status: string;
          password_hash: string;
          salt: string;
          preferred_language: 'en' | 'ur';
        }
      | undefined;

    if (!dbAdmin) {
      const anyDbAdmin = db.prepare('SELECT id, mobile_number FROM administrators LIMIT 1').get() as
        | { id: string; mobile_number: string }
        | undefined;
      if (!anyDbAdmin) {
        return res.status(401).json({
          error:
            'No Head Administrator account has been initialized yet. Use First-Time Setup to register your mobile number and password.',
        });
      }
      if (mobileNormalized && anyDbAdmin && !anyDbAdmin.mobile_number) {
        return res.status(401).json({
          error:
            'This administrator slot was previously created with email only. Sign in once with email or use Forgot Password to bind your mobile number.',
        });
      }
      return res.status(401).json({
        error: 'No Head Administrator account matches this mobile number or email.',
      });
    }

    if (dbAdmin.status === 'inactive') {
      return res.status(403).json({
        error: 'This Head Administrator account is currently inactive.',
      });
    }

    // If this slot is locked to env-var credentials, don't allow stale DB password fallback
    const slotEnvCfg = getEnvAdminConfig(dbAdmin.slot);
    if (slotEnvCfg) {
      return res.status(401).json({ error: 'Incorrect administrator mobile number or password.' });
    }

    if (!verifySaltedHash(passwordInput, dbAdmin.password_hash, dbAdmin.salt)) {
      return res.status(401).json({ error: 'Incorrect administrator password.' });
    }

    const { token, expiresAt } = createSession(db, {
      subjectType: 'head_admin',
      subjectId: dbAdmin.id,
      subjectSlot: dbAdmin.slot,
      rememberMe,
    });
    if (rememberMe) setSessionCookie(res, token, expiresAt);

    return res.json({
      token,
      user: {
        id: dbAdmin.id,
        slot: dbAdmin.slot,
        displayName: dbAdmin.display_name,
        email: dbAdmin.email,
        maskedMobile: dbAdmin.mobile_number ? maskMobileNumber(dbAdmin.mobile_number) : '',
        preferredLanguage: dbAdmin.preferred_language,
      },
    });
  } catch (err) {
    console.error('Admin login error:', err);
    res.status(500).json({ error: 'Administrator login failed.' });
  }
});

app.post('/api/admin/recover-password', authVerifyLimiter, (req, res) => {
  try {
    const slot = req.body?.slot as 'head_admin_1' | 'head_admin_2';
    const rawIdentifier =
      typeof req.body?.mobileNumber === 'string' && req.body.mobileNumber.trim()
        ? req.body.mobileNumber.trim()
        : typeof req.body?.identifier === 'string'
        ? req.body.identifier.trim()
        : '';
    const recoveryKey = typeof req.body?.recoveryKey === 'string' ? req.body.recoveryKey.trim() : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const newMobileRaw = typeof req.body?.newMobileNumber === 'string' ? req.body.newMobileNumber.trim() : '';

    if (slot !== 'head_admin_1' && slot !== 'head_admin_2') {
      return res.status(400).json({ error: 'Invalid Head Administrator slot.' });
    }
    if (getEnvAdminConfig(slot)) {
      return res.status(403).json({
        error:
          'This administrator slot is managed via server environment variables. Update the password in your server environment configuration.',
      });
    }
    if (!rawIdentifier || !recoveryKey || newPassword.length < 8) {
      return res.status(400).json({
        error: 'Registered mobile/email, recovery backup key, and new password (8+ chars) are required.',
      });
    }

    const db = getDb();
    const isEmail = rawIdentifier.includes('@');
    const normalizedMobile = !isEmail ? normalizeMobileNumber(rawIdentifier) : '';
    const dbAdmin = db
      .prepare(
        `SELECT id, slot, email, mobile_number, recovery_code_hash, recovery_code_salt, status
         FROM administrators WHERE slot = ?`
      )
      .get(slot) as
      | {
          id: string;
          slot: string;
          email: string;
          mobile_number: string;
          recovery_code_hash: string;
          recovery_code_salt: string;
          status: string;
        }
      | undefined;

    if (!dbAdmin) {
      return res.status(404).json({
        error: 'This Head Administrator slot has not been initialized yet.',
      });
    }

    const identifierMatches = isEmail
      ? dbAdmin.email.toLowerCase() === rawIdentifier.toLowerCase()
      : dbAdmin.mobile_number === normalizedMobile;
    if (!identifierMatches) {
      return res.status(401).json({
        error: 'Entered mobile number or email does not match this administrator account.',
      });
    }

    const serverRecoveryKey = (process.env.HEAD_ADMIN_RECOVERY_KEY || '').trim();
    const matchesPersonalKey =
      Boolean(dbAdmin.recovery_code_hash) &&
      verifySaltedHash(recoveryKey, dbAdmin.recovery_code_hash, dbAdmin.recovery_code_salt);
    const matchesServerKey =
      Boolean(serverRecoveryKey) && timingSafeStringEqual(recoveryKey, serverRecoveryKey);

    if (!matchesPersonalKey && !matchesServerKey) {
      return res.status(401).json({
        error:
          'Invalid recovery backup key. Contact your academy owner or set HEAD_ADMIN_RECOVERY_KEY in server configuration.',
      });
    }

    const updatedMobile =
      newMobileRaw && isValidMobileNumber(newMobileRaw)
        ? normalizeMobileNumber(newMobileRaw)
        : dbAdmin.mobile_number;
    const { hash, salt } = hashWithSalt(newPassword);
    const nowIso = new Date().toISOString();

    db.prepare(
      `UPDATE administrators
       SET password_hash = ?, salt = ?, mobile_number = ?, updated_at = ?
       WHERE id = ?`
    ).run(hash, salt, updatedMobile, nowIso, dbAdmin.id);

    db.prepare(
      `INSERT INTO audit_logs (id, admin_id, admin_slot, action, target_type, target_id, reason, details_json, created_at)
       VALUES (?, ?, ?, 'ADMIN_PASSWORD_RECOVERED', 'administrator', ?, 'Administrator password reset via verified recovery key', '{}', ?)`
    ).run(crypto.randomUUID(), dbAdmin.id, slot, dbAdmin.id, nowIso);

    return res.json({ ok: true });
  } catch (err) {
    console.error('Admin password recovery error:', err);
    res.status(500).json({ error: 'Password recovery failed.' });
  }
});

// ---------- HEAD ADMINISTRATOR PROTECTED ENDPOINTS ----------

app.get('/api/admin/overview', requireSession('head_admin'), (req, res) => {
  try {
    const db = getDb();
    const todayStr = getKarachiDateString();
    const requestedProgramId =
      typeof req.query.programId === 'string' && req.query.programId ? req.query.programId : null;

    const program = requestedProgramId
      ? (db
          .prepare(
            `SELECT id, title_en, title_ur, start_date, end_date, is_active,
                    allow_past_student_edits, past_edit_window_days
             FROM salah_programs WHERE id = ?`
          )
          .get(requestedProgramId) as ReturnType<typeof getActiveProgram>)
      : getActiveProgram(db);

    const students = db
      .prepare(
        `SELECT id, student_code, full_name, preferred_language, status, created_at
         FROM students ORDER BY created_at DESC`
      )
      .all() as Array<{
      id: string;
      student_code: string;
      full_name: string;
      preferred_language: 'en' | 'ur';
      status: string;
      created_at: string;
    }>;

    const totalStudents = students.length;
    const activeStudents = students.filter((s) => s.status === 'active').length;
    const pendingStudents = students.filter((s) => s.status === 'pending').length;

    if (!program) {
      return res.json({
        todayKarachi: todayStr,
        program: null,
        kpis: {
          totalStudents,
          activeStudents,
          pendingStudents,
          todaySubmissions: 0,
          pendingSubmissions: activeStudents,
          totalPerformedPrayers: 0,
          overallDailyPercentage: null,
          overallWeeklyPercentage: null,
          overallMonthlyPercentage: null,
          elapsedDays: 0,
          remainingDays: 30,
        },
        prayerBreakdown: {},
        dailyTrend: [],
      });
    }

    const activeStudentIds = new Set(
      students.filter((s) => s.status === 'active').map((s) => s.id)
    );

    const attRows = db
      .prepare(
        `SELECT student_id, date, prayer_name, status
         FROM prayer_attendance WHERE program_id = ?`
      )
      .all(program.id) as Array<{
      student_id: string;
      date: string;
      prayer_name: PrayerKey;
      status: AttendanceStatus;
    }>;

    const byStudent: Record<string, AttendanceByDate> = {};
    for (const r of attRows) {
      if (!byStudent[r.student_id]) byStudent[r.student_id] = {};
      if (!byStudent[r.student_id][r.date]) byStudent[r.student_id][r.date] = {};
      byStudent[r.student_id][r.date][r.prayer_name] = r.status;
    }

    let todaySubmissions = 0;
    let totalPerformedAll = 0;
    let dailyPerfSum = 0;
    let dailyAppSum = 0;
    let weeklyPerfSum = 0;
    let weeklyAppSum = 0;
    let monthlyPerfSum = 0;
    let monthlyAppSum = 0;

    // Determine current week range inside active program
    const programDates: string[] = [];
    for (let i = 0; i < 30; i++) {
      programDates.push(addDays(program.start_date, i));
    }
    const todayIdx = programDates.indexOf(todayStr);
    const weekIdx = todayIdx >= 0 ? (todayIdx < 28 ? Math.floor(todayIdx / 7) : 4) : 0;
    const weekStartIdx = weekIdx < 4 ? weekIdx * 7 : 28;
    const weekLen = weekIdx < 4 ? 7 : 2;
    const currentWeekDates = programDates.slice(weekStartIdx, weekStartIdx + weekLen);

    for (const sid of activeStudentIds) {
      const map = byStudent[sid] || {};
      const todayMap = map[todayStr] || {};
      const hasAnyRecordedToday = PRAYER_KEYS.some(
        (k) => todayMap[k] && todayMap[k] !== 'not_recorded'
      );
      if (hasAnyRecordedToday) todaySubmissions += 1;

      const dStats = calculateDayStats(todayStr, todayStr, todayMap);
      dailyPerfSum += dStats.performed;
      dailyAppSum += dStats.applicableSlots;

      const wStats = calculateRangeStats(currentWeekDates, todayStr, map);
      weeklyPerfSum += wStats.performed;
      weeklyAppSum += wStats.applicableSlots;

      const mStats = calculateRangeStats(programDates, todayStr, map);
      monthlyPerfSum += mStats.performed;
      monthlyAppSum += mStats.applicableSlots;
      totalPerformedAll += mStats.performed;
    }

    // Aggregate daily trend & prayer breakdown across active students
    const elapsedDates = programDates.filter((d) => d <= todayStr);
    const dailyTrend = elapsedDates.map((dateStr, idx) => {
      let perf = 0;
      let appSlots = 0;
      let missed = 0;
      for (const sid of activeStudentIds) {
        const dStats = calculateDayStats(dateStr, todayStr, byStudent[sid]?.[dateStr]);
        perf += dStats.performed;
        appSlots += dStats.applicableSlots;
        missed += dStats.missed;
      }
      return {
        dayNumber: idx + 1,
        date: dateStr,
        performed: perf,
        missed,
        percentage: appSlots > 0 ? Math.round((perf / appSlots) * 1000) / 10 : 0,
      };
    });

    const prayerBreakdown: Record<PrayerKey, { performed: number; applicable: number; percentage: number | null }> = {
      fajr: { performed: 0, applicable: 0, percentage: null },
      dhuhr: { performed: 0, applicable: 0, percentage: null },
      asr: { performed: 0, applicable: 0, percentage: null },
      maghrib: { performed: 0, applicable: 0, percentage: null },
      isha: { performed: 0, applicable: 0, percentage: null },
    };

    for (const sid of activeStudentIds) {
      const mStats = calculateRangeStats(programDates, todayStr, byStudent[sid] || {});
      for (const k of PRAYER_KEYS) {
        prayerBreakdown[k].performed += mStats.prayerBreakdown[k].performed;
        prayerBreakdown[k].applicable += mStats.prayerBreakdown[k].applicableSlots;
      }
    }
    for (const k of PRAYER_KEYS) {
      prayerBreakdown[k].percentage =
        prayerBreakdown[k].applicable > 0
          ? Math.round((prayerBreakdown[k].performed / prayerBreakdown[k].applicable) * 1000) / 10
          : null;
    }

    res.json({
      todayKarachi: todayStr,
      program: {
        id: program.id,
        titleEn: program.title_en,
        titleUr: program.title_ur,
        startDate: program.start_date,
        endDate: program.end_date,
        isActive: program.is_active === 1,
        allowPastStudentEdits: program.allow_past_student_edits === 1,
        pastEditWindowDays: program.past_edit_window_days,
      },
      kpis: {
        totalStudents,
        activeStudents,
        pendingStudents,
        todaySubmissions,
        pendingSubmissions: Math.max(0, activeStudents - todaySubmissions),
        totalPerformedPrayers: totalPerformedAll,
        overallDailyPercentage:
          dailyAppSum > 0 ? Math.round((dailyPerfSum / dailyAppSum) * 1000) / 10 : null,
        overallWeeklyPercentage:
          weeklyAppSum > 0 ? Math.round((weeklyPerfSum / weeklyAppSum) * 1000) / 10 : null,
        overallMonthlyPercentage:
          monthlyAppSum > 0 ? Math.round((monthlyPerfSum / monthlyAppSum) * 1000) / 10 : null,
        elapsedDays: elapsedDates.length,
        remainingDays: Math.max(0, 30 - elapsedDates.length),
      },
      prayerBreakdown,
      dailyTrend,
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    res.status(500).json({ error: 'Failed to load administrator dashboard.' });
  }
});

app.get('/api/admin/students', requireSession('head_admin'), (req, res) => {
  try {
    const db = getDb();
    const todayStr = getKarachiDateString();
    const targetDate =
      typeof req.query.date === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(req.query.date)
        ? req.query.date
        : todayStr;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
    const submissionFilter = typeof req.query.submission === 'string' ? req.query.submission : 'all';
    const perfFilter = typeof req.query.performance === 'string' ? req.query.performance : 'all';
    const weekFilter = typeof req.query.week === 'string' ? req.query.week : 'current';
    const programIdParam = typeof req.query.programId === 'string' ? req.query.programId : '';
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(50, Math.max(5, Number(req.query.pageSize) || 10));

    const program = programIdParam
      ? (db.prepare('SELECT * FROM salah_programs WHERE id = ?').get(programIdParam) as ReturnType<
          typeof getActiveProgram
        >)
      : getActiveProgram(db);

    const students = db
      .prepare(
        `SELECT id, student_code, full_name, mobile_number, preferred_language,
                is_minor, guardian_name, guardian_consent, status, created_at
         FROM students ORDER BY student_code ASC`
      )
      .all() as Array<{
      id: string;
      student_code: string;
      full_name: string;
      mobile_number: string;
      preferred_language: 'en' | 'ur';
      is_minor: number;
      guardian_name: string;
      guardian_consent: number;
      status: string;
      created_at: string;
    }>;

    const programDates: string[] = [];
    if (program) {
      for (let i = 0; i < 30; i++) {
        programDates.push(addDays(program.start_date, i));
      }
    }

    const attByStudent: Record<string, AttendanceByDate> = {};
    const lastSubByStudent: Record<string, string> = {};
    if (program) {
      const rows = db
        .prepare(
          'SELECT student_id, date, prayer_name, status, updated_at FROM prayer_attendance WHERE program_id = ?'
        )
        .all(program.id) as Array<{
        student_id: string;
        date: string;
        prayer_name: PrayerKey;
        status: AttendanceStatus;
        updated_at: string;
      }>;
      for (const r of rows) {
        if (!attByStudent[r.student_id]) attByStudent[r.student_id] = {};
        if (!attByStudent[r.student_id][r.date]) attByStudent[r.student_id][r.date] = {};
        attByStudent[r.student_id][r.date][r.prayer_name] = r.status;
        if (!lastSubByStudent[r.student_id] || r.updated_at > lastSubByStudent[r.student_id]) {
          lastSubByStudent[r.student_id] = r.updated_at;
        }
      }
    }

    // Determine week dates for weekly percentage column
    let weekDates: string[] = [];
    if (programDates.length === 30) {
      let wIdx = 0;
      if (weekFilter === 'current') {
        const idx = programDates.indexOf(todayStr);
        wIdx = idx >= 0 ? (idx < 28 ? Math.floor(idx / 7) : 4) : 0;
      } else {
        wIdx = Math.min(4, Math.max(0, Number(weekFilter) - 1));
      }
      const startI = wIdx < 4 ? wIdx * 7 : 28;
      const len = wIdx < 4 ? 7 : 2;
      weekDates = programDates.slice(startI, startI + len);
    }

    let enriched = students.map((s) => {
      const map = attByStudent[s.id] || {};
      const dayStats = calculateDayStats(targetDate, todayStr, map[targetDate]);
      const weekStats =
        weekDates.length > 0 ? calculateRangeStats(weekDates, todayStr, map) : null;
      const monthStats =
        programDates.length > 0 ? calculateRangeStats(programDates, todayStr, map) : null;
      const hasSubmittedDay = PRAYER_KEYS.some(
        (k) => dayStats.prayers[k] !== 'not_recorded'
      );

      return {
        id: s.id,
        studentCode: s.student_code,
        fullName: s.full_name,
        maskedMobile: maskMobileNumber(s.mobile_number),
        preferredLanguage: s.preferred_language,
        isMinor: s.is_minor === 1,
        guardianName: s.guardian_name,
        status: s.status,
        registrationDate: s.created_at.slice(0, 10),
        lastSubmissionAt: lastSubByStudent[s.id] || null,
        todaySummary: dayStats,
        hasSubmittedDay,
        dailyPercentage: dayStats.percentage,
        weeklyPercentage: weekStats?.percentage ?? null,
        monthlyPercentage: monthStats?.percentage ?? null,
      };
    });

    if (search) {
      enriched = enriched.filter(
        (s) =>
          s.fullName.toLowerCase().includes(search) ||
          s.studentCode.toLowerCase().includes(search)
      );
    }
    if (statusFilter !== 'all') {
      enriched = enriched.filter((s) => s.status === statusFilter);
    }
    if (submissionFilter === 'submitted') {
      enriched = enriched.filter((s) => s.hasSubmittedDay);
    } else if (submissionFilter === 'pending') {
      enriched = enriched.filter((s) => !s.hasSubmittedDay);
    }
    if (perfFilter === 'high') {
      enriched = enriched.filter((s) => (s.monthlyPercentage ?? 0) >= 80);
    } else if (perfFilter === 'medium') {
      enriched = enriched.filter(
        (s) => (s.monthlyPercentage ?? 0) >= 50 && (s.monthlyPercentage ?? 0) < 80
      );
    } else if (perfFilter === 'needs_support') {
      enriched = enriched.filter((s) => (s.monthlyPercentage ?? 0) < 50);
    }

    const total = enriched.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const items = enriched.slice((safePage - 1) * pageSize, safePage * pageSize);

    res.json({
      items,
      total,
      page: safePage,
      pageSize,
      totalPages,
      targetDate,
    });
  } catch (err) {
    console.error('Admin students list error:', err);
    res.status(500).json({ error: 'Failed to load students.' });
  }
});

app.post('/api/admin/students', requireSession('head_admin'), (req: AuthedRequest, res) => {
  try {
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const mobileNumber = normalizeMobileNumber(
      typeof req.body?.mobileNumber === 'string' ? req.body.mobileNumber : ''
    );
    const preferredLanguage = req.body?.preferredLanguage === 'ur' ? 'ur' : 'en';
    const isMinor = Boolean(req.body?.isMinor);
    const guardianName = typeof req.body?.guardianName === 'string' ? req.body.guardianName.trim() : '';
    const guardianConsent = Boolean(req.body?.guardianConsent);
    const status = req.body?.status === 'pending' ? 'pending' : 'active';

    if (fullName.length < 2 || fullName.length > 100) {
      return res.status(400).json({ error: 'Student full name must be 2–100 characters.' });
    }
    if (!isValidMobileNumber(mobileNumber)) {
      return res.status(400).json({
        error: 'Valid mobile number is required (e.g. 03XX-XXXXXXX or +923XXXXXXXXX).',
      });
    }

    const db = getDb();
    const existing = db
      .prepare('SELECT id FROM students WHERE mobile_number = ? AND LOWER(full_name) = ?')
      .get(mobileNumber, fullName.toLowerCase());
    if (existing) {
      return res.status(409).json({ error: 'Duplicate student with same name and mobile number.' });
    }

    const studentId = `stu_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const studentCode = generateUniqueStudentCode(db);
    const nowIso = new Date().toISOString();

    db.prepare('INSERT INTO users (id, role, preferred_language, created_at) VALUES (?, ?, ?, ?)').run(
      studentId,
      'student',
      preferredLanguage,
      nowIso
    );
    db.prepare(
      `INSERT INTO students (
        id, student_code, full_name, mobile_number, preferred_language,
        is_minor, guardian_name, guardian_consent, status, reminders_enabled,
        reminder_time, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, '20:30', ?, ?)`
    ).run(
      studentId,
      studentCode,
      fullName,
      mobileNumber,
      preferredLanguage,
      isMinor ? 1 : 0,
      guardianName,
      guardianConsent ? 1 : 0,
      status,
      nowIso,
      nowIso
    );

    const activeProgram = getActiveProgram(db);
    if (activeProgram) {
      db.prepare(
        'INSERT INTO program_enrollments (id, student_id, program_id, enrolled_at) VALUES (?, ?, ?, ?)'
      ).run(`enr_${crypto.randomUUID().slice(0, 12)}`, studentId, activeProgram.id, nowIso);
    }

    db.prepare(
      `INSERT INTO audit_logs (id, admin_id, admin_slot, action, target_type, target_id, reason, details_json, created_at)
       VALUES (?, ?, ?, 'ADMIN_ADD_STUDENT', 'student', ?, 'Added by Head Administrator', ?, ?)`
    ).run(
      crypto.randomUUID(),
      req.session!.subjectId,
      req.session!.subjectSlot,
      studentId,
      JSON.stringify({ studentCode, fullName }),
      nowIso
    );

    res.status(201).json({
      id: studentId,
      studentCode,
      fullName,
      status,
    });
  } catch (err) {
    console.error('Admin add student error:', err);
    res.status(500).json({ error: 'Failed to create student.' });
  }
});

app.patch('/api/admin/students/:id', requireSession('head_admin'), (req: AuthedRequest, res) => {
  try {
    const studentId = req.params.id;
    const db = getDb();
    const existing = db
      .prepare('SELECT id, full_name, preferred_language, is_minor, guardian_name, guardian_consent, status FROM students WHERE id = ?')
      .get(studentId) as
      | {
          id: string;
          full_name: string;
          preferred_language: 'en' | 'ur';
          is_minor: number;
          guardian_name: string;
          guardian_consent: number;
          status: string;
        }
      | undefined;

    if (!existing) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    const fullName =
      typeof req.body?.fullName === 'string' && req.body.fullName.trim().length >= 2
        ? req.body.fullName.trim()
        : existing.full_name;
    const preferredLanguage =
      req.body?.preferredLanguage === 'en' || req.body?.preferredLanguage === 'ur'
        ? req.body.preferredLanguage
        : existing.preferred_language;
    const isMinor =
      typeof req.body?.isMinor === 'boolean' ? (req.body.isMinor ? 1 : 0) : existing.is_minor;
    const guardianName =
      typeof req.body?.guardianName === 'string' ? req.body.guardianName.trim() : existing.guardian_name;
    const guardianConsent =
      typeof req.body?.guardianConsent === 'boolean'
        ? req.body.guardianConsent
          ? 1
          : 0
        : existing.guardian_consent;
    const status =
      req.body?.status === 'active' || req.body?.status === 'pending' || req.body?.status === 'inactive'
        ? req.body.status
        : existing.status;

    const nowIso = new Date().toISOString();
    db.prepare(
      `UPDATE students
       SET full_name = ?, preferred_language = ?, is_minor = ?, guardian_name = ?,
           guardian_consent = ?, status = ?, updated_at = ?
       WHERE id = ?`
    ).run(fullName, preferredLanguage, isMinor, guardianName, guardianConsent, status, nowIso, studentId);

    db.prepare(
      `INSERT INTO audit_logs (id, admin_id, admin_slot, action, target_type, target_id, reason, details_json, created_at)
       VALUES (?, ?, ?, 'ADMIN_UPDATE_STUDENT', 'student', ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      req.session!.subjectId,
      req.session!.subjectSlot,
      studentId,
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim()
        : 'Profile or status updated by Head Administrator',
      JSON.stringify({ status, fullName, preferredLanguage }),
      nowIso
    );

    res.json({ ok: true });
  } catch (err) {
    console.error('Admin update student error:', err);
    res.status(500).json({ error: 'Failed to update student.' });
  }
});

app.delete('/api/admin/students/:id', requireSession('head_admin'), (req: AuthedRequest, res) => {
  try {
    const studentId = req.params.id;
    const db = getDb();
    const student = db
      .prepare('SELECT id, student_code, full_name FROM students WHERE id = ?')
      .get(studentId) as
      | { id: string; student_code: string; full_name: string }
      | undefined;

    if (!student) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    const nowIso = new Date().toISOString();
    db.prepare(
      `INSERT INTO audit_logs (id, admin_id, admin_slot, action, target_type, target_id, reason, details_json, created_at)
       VALUES (?, ?, ?, 'ADMIN_DELETE_STUDENT', 'student', ?, 'Permanently deleted student and related data', ?, ?)`
    ).run(
      crypto.randomUUID(),
      req.session!.subjectId,
      req.session!.subjectSlot,
      studentId,
      JSON.stringify({ studentCode: student.student_code, fullName: student.full_name }),
      nowIso
    );

    db.prepare('DELETE FROM sessions WHERE subject_type = ? AND subject_id = ?')
      .run('student', studentId);
    db.prepare('DELETE FROM users WHERE id = ?').run(studentId);
    db.prepare('DELETE FROM students WHERE id = ?').run(studentId);

    res.json({ ok: true, deletedStudentId: studentId });
  } catch (err) {
    console.error('Admin delete student error:', err);
    res.status(500).json({ error: 'Failed to delete student.' });
  }
});

app.get('/api/admin/students/:id/report', requireSession('head_admin'), (req, res) => {
  try {
    const db = getDb();
    const studentId = req.params.id;
    const student = db
      .prepare(
        `SELECT id, student_code, full_name, mobile_number, preferred_language,
                is_minor, guardian_name, guardian_consent, status, reminders_enabled,
                reminder_time, created_at
         FROM students WHERE id = ?`
      )
      .get(studentId) as
      | {
          id: string;
          student_code: string;
          full_name: string;
          mobile_number: string;
          preferred_language: 'en' | 'ur';
          is_minor: number;
          guardian_name: string;
          guardian_consent: number;
          status: string;
          reminders_enabled: number;
          reminder_time: string;
          created_at: string;
        }
      | undefined;

    if (!student) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    const activeProgram = getActiveProgram(db);
    const requestedProgramId =
      typeof req.query.programId === 'string' && req.query.programId
        ? req.query.programId
        : activeProgram?.id;

    const programs = db
      .prepare('SELECT id, title_en, title_ur, start_date, end_date, is_active FROM salah_programs ORDER BY start_date DESC')
      .all() as Array<{
      id: string;
      title_en: string;
      title_ur: string;
      start_date: string;
      end_date: string;
      is_active: number;
    }>;

    const selectedProgram = programs.find((p) => p.id === requestedProgramId) || programs[0];
    const todayStr = getKarachiDateString();
    const attendanceByDate = selectedProgram
      ? getAttendanceMapForStudent(db, studentId, selectedProgram.id)
      : {};

    const monthlyReport = selectedProgram
      ? calculateMonthlyReport(selectedProgram.start_date, todayStr, attendanceByDate)
      : null;

    const auditHistory = db
      .prepare(
        `SELECT id, admin_slot, action, reason, details_json, created_at
         FROM audit_logs WHERE target_id = ? ORDER BY created_at DESC LIMIT 30`
      )
      .all(studentId);

    res.json({
      todayKarachi: todayStr,
      student: {
        id: student.id,
        studentCode: student.student_code,
        fullName: student.full_name,
        maskedMobile: maskMobileNumber(student.mobile_number),
        preferredLanguage: student.preferred_language,
        isMinor: student.is_minor === 1,
        guardianName: student.guardian_name,
        guardianConsent: student.guardian_consent === 1,
        status: student.status,
        enrollmentDate: student.created_at.slice(0, 10),
      },
      selectedProgram: selectedProgram
        ? {
            id: selectedProgram.id,
            titleEn: selectedProgram.title_en,
            titleUr: selectedProgram.title_ur,
            startDate: selectedProgram.start_date,
            endDate: selectedProgram.end_date,
            isActive: selectedProgram.is_active === 1,
          }
        : null,
      programs: programs.map((p) => ({
        id: p.id,
        titleEn: p.title_en,
        titleUr: p.title_ur,
        startDate: p.start_date,
        endDate: p.end_date,
        isActive: p.is_active === 1,
      })),
      attendanceByDate,
      monthlyReport,
      auditHistory,
    });
  } catch (err) {
    console.error('Admin individual report error:', err);
    res.status(500).json({ error: 'Failed to load student report.' });
  }
});

app.put(
  '/api/admin/students/:id/attendance',
  requireSession('head_admin'),
  (req: AuthedRequest, res) => {
    try {
      const studentId = req.params.id;
      const programId = typeof req.body?.programId === 'string' ? req.body.programId : '';
      const dateStr = typeof req.body?.date === 'string' ? req.body.date : '';
      const prayerName = req.body?.prayerName;
      const status = req.body?.status;
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

      if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dateStr)) {
        return res.status(400).json({ error: 'Invalid date.' });
      }
      if (!isValidPrayer(prayerName) || !isValidStatus(status)) {
        return res.status(400).json({ error: 'Invalid prayer or status.' });
      }
      if (reason.length < 3) {
        return res.status(400).json({
          error: 'A clear reason (at least 3 characters) is mandatory for administrator attendance corrections.',
        });
      }

      const todayStr = getKarachiDateString();
      if (dateStr > todayStr) {
        return res.status(400).json({ error: 'Cannot record attendance for a future date.' });
      }

      const db = getDb();
      const nowIso = new Date().toISOString();

      const prevRow = db
        .prepare(
          `SELECT status FROM prayer_attendance
           WHERE student_id = ? AND program_id = ? AND date = ? AND prayer_name = ?`
        )
        .get(studentId, programId, dateStr, prayerName) as { status: string } | undefined;

      db.prepare(
        `INSERT INTO prayer_attendance (id, student_id, program_id, date, prayer_name, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(student_id, program_id, date, prayer_name)
         DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`
      ).run(crypto.randomUUID(), studentId, programId, dateStr, prayerName, status, nowIso, nowIso);

      db.prepare(
        `INSERT INTO audit_logs (id, admin_id, admin_slot, action, target_type, target_id, reason, details_json, created_at)
         VALUES (?, ?, ?, 'ADMIN_ATTENDANCE_CORRECTION', 'student', ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        req.session!.subjectId,
        req.session!.subjectSlot,
        studentId,
        reason,
        JSON.stringify({
          programId,
          date: dateStr,
          prayerName,
          previousStatus: prevRow?.status ?? 'not_recorded',
          newStatus: status,
        }),
        nowIso
      );

      res.json({ ok: true });
    } catch (err) {
      console.error('Admin attendance correction error:', err);
      res.status(500).json({ error: 'Failed to save attendance correction.' });
    }
  }
);

// ---------- PROGRAM MANAGEMENT & SETTINGS ----------

app.get('/api/admin/programs', requireSession('head_admin'), (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT sp.*, (SELECT COUNT(*) FROM program_enrollments pe WHERE pe.program_id = sp.id) as enrolled_count
       FROM salah_programs sp ORDER BY sp.start_date DESC`
    )
    .all() as Array<{
    id: string;
    title_en: string;
    title_ur: string;
    start_date: string;
    end_date: string;
    is_active: number;
    allow_past_student_edits: number;
    past_edit_window_days: number;
    created_at: string;
    enrolled_count: number;
  }>;

  res.json(
    rows.map((r) => ({
      id: r.id,
      titleEn: r.title_en,
      titleUr: r.title_ur,
      startDate: r.start_date,
      endDate: r.end_date,
      isActive: r.is_active === 1,
      allowPastStudentEdits: r.allow_past_student_edits === 1,
      pastEditWindowDays: r.past_edit_window_days,
      enrolledCount: r.enrolled_count,
      createdAt: r.created_at,
    }))
  );
});

app.post('/api/admin/programs', requireSession('head_admin'), (req: AuthedRequest, res) => {
  try {
    const titleEn = typeof req.body?.titleEn === 'string' ? req.body.titleEn.trim() : '';
    const titleUr = typeof req.body?.titleUr === 'string' ? req.body.titleUr.trim() : '';
    const startDate = typeof req.body?.startDate === 'string' ? req.body.startDate : '';
    const endDate = typeof req.body?.endDate === 'string' ? req.body.endDate : '';
    const allowPastStudentEdits = req.body?.allowPastStudentEdits !== false;
    const pastEditWindowDays = Math.min(30, Math.max(0, Number(req.body?.pastEditWindowDays ?? 2)));

    if (titleEn.length < 2 || titleUr.length < 2) {
      return res.status(400).json({ error: 'Both English and Urdu program titles are required.' });
    }
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(startDate)) {
      return res.status(400).json({ error: 'Valid start date (YYYY-MM-DD) is required.' });
    }
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(endDate)) {
      return res.status(400).json({ error: 'Valid end date (YYYY-MM-DD) is required.' });
    }
    if (endDate < startDate) {
      return res.status(400).json({ error: 'End date must be on or after the start date.' });
    }

    const db = getDb();
    const programId = `prog_${crypto.randomUUID().slice(0, 10)}`;
    const nowIso = new Date().toISOString();

    // Deactivate previous active program while preserving all its historical data
    db.prepare('UPDATE salah_programs SET is_active = 0').run();
    db.prepare(
      `INSERT INTO salah_programs (
        id, title_en, title_ur, start_date, end_date, is_active,
        allow_past_student_edits, past_edit_window_days, created_at
      ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`
    ).run(
      programId,
      titleEn,
      titleUr,
      startDate,
      endDate,
      allowPastStudentEdits ? 1 : 0,
      pastEditWindowDays,
      nowIso
    );

    // Enroll all active students into the new 30-day program
    const activeStudents = db
      .prepare("SELECT id FROM students WHERE status = 'active'")
      .all() as Array<{ id: string }>;
    const enrollStmt = db.prepare(
      'INSERT OR IGNORE INTO program_enrollments (id, student_id, program_id, enrolled_at) VALUES (?, ?, ?, ?)'
    );
    for (const s of activeStudents) {
      enrollStmt.run(`enr_${crypto.randomUUID().slice(0, 12)}`, s.id, programId, nowIso);
    }

    db.prepare(
      `INSERT INTO audit_logs (id, admin_id, admin_slot, action, target_type, target_id, reason, details_json, created_at)
       VALUES (?, ?, ?, 'ADMIN_START_NEW_PROGRAM', 'program', ?, 'Started new 30-day Salah program', ?, ?)`
    ).run(
      crypto.randomUUID(),
      req.session!.subjectId,
      req.session!.subjectSlot,
      programId,
      JSON.stringify({ titleEn, startDate, endDate }),
      nowIso
    );

    res.status(201).json({ id: programId, startDate, endDate });
  } catch (err) {
    console.error('Create program error:', err);
    res.status(500).json({ error: 'Failed to start new program.' });
  }
});

app.patch('/api/admin/programs/:id', requireSession('head_admin'), (req: AuthedRequest, res) => {
  try {
    const programId = req.params.id;
    const db = getDb();
    const existing = db
      .prepare('SELECT * FROM salah_programs WHERE id = ?')
      .get(programId) as ReturnType<typeof getActiveProgram>;
    if (!existing) {
      return res.status(404).json({ error: 'Program not found.' });
    }

    const titleEn =
      typeof req.body?.titleEn === 'string' && req.body.titleEn.trim()
        ? req.body.titleEn.trim()
        : existing.title_en;
    const titleUr =
      typeof req.body?.titleUr === 'string' && req.body.titleUr.trim()
        ? req.body.titleUr.trim()
        : existing.title_ur;
    const startDate =
      typeof req.body?.startDate === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(req.body.startDate)
        ? req.body.startDate
        : existing.start_date;
    const endDate =
      typeof req.body?.endDate === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(req.body.endDate)
        ? req.body.endDate
        : existing.end_date;
    const allowPastStudentEdits =
      typeof req.body?.allowPastStudentEdits === 'boolean'
        ? req.body.allowPastStudentEdits
          ? 1
          : 0
        : existing.allow_past_student_edits;
    const pastEditWindowDays =
      typeof req.body?.pastEditWindowDays === 'number'
        ? Math.min(30, Math.max(0, req.body.pastEditWindowDays))
        : existing.past_edit_window_days;
    if (endDate < startDate) {
      return res.status(400).json({ error: 'End date must be on or after the start date.' });
    }

    db.prepare(
      `UPDATE salah_programs
       SET title_en = ?, title_ur = ?, start_date = ?, end_date = ?,
           allow_past_student_edits = ?, past_edit_window_days = ?
       WHERE id = ?`
    ).run(
      titleEn,
      titleUr,
      startDate,
      endDate,
      allowPastStudentEdits,
      pastEditWindowDays,
      programId
    );

    db.prepare(
      `INSERT INTO audit_logs (id, admin_id, admin_slot, action, target_type, target_id, reason, details_json, created_at)
       VALUES (?, ?, ?, 'ADMIN_UPDATE_PROGRAM_POLICY', 'program', ?, 'Updated program dates or editing policy', ?, ?)`
    ).run(
      crypto.randomUUID(),
      req.session!.subjectId,
      req.session!.subjectSlot,
      programId,
      JSON.stringify({ startDate, endDate, allowPastStudentEdits, pastEditWindowDays }),
      new Date().toISOString()
    );

    res.json({ ok: true });
  } catch (err) {
    console.error('Update program error:', err);
    res.status(500).json({ error: 'Failed to update program.' });
  }
});

app.delete('/api/admin/programs/:id', requireSession('head_admin'), (req: AuthedRequest, res) => {
  try {
    const programId = req.params.id;
    const db = getDb();
    const program = db
      .prepare('SELECT id, title_en, title_ur FROM salah_programs WHERE id = ?')
      .get(programId) as
      | { id: string; title_en: string; title_ur: string }
      | undefined;

    if (!program) {
      return res.status(404).json({ error: 'Program not found.' });
    }

    db.prepare(
      `INSERT INTO audit_logs (id, admin_id, admin_slot, action, target_type, target_id, reason, details_json, created_at)
       VALUES (?, ?, ?, 'ADMIN_DELETE_PROGRAM', 'program', ?, 'Permanently deleted program and related attendance data', ?, ?)`
    ).run(
      crypto.randomUUID(),
      req.session!.subjectId,
      req.session!.subjectSlot,
      programId,
      JSON.stringify({ titleEn: program.title_en, titleUr: program.title_ur }),
      new Date().toISOString()
    );

    db.prepare('DELETE FROM salah_programs WHERE id = ?').run(programId);
    res.json({ ok: true, deletedProgramId: programId });
  } catch (err) {
    console.error('Delete program error:', err);
    res.status(500).json({ error: 'Failed to delete program.' });
  }
});

app.get('/api/admin/settings', requireSession('head_admin'), (_req, res) => {
  const db = getDb();
  const s = getAcademySettings(db);
  res.json({
    ...serializeAcademySettings(s),
    dailyReminderDefault: s.daily_reminder_default === 1,
    weeklyReportNotify: s.weekly_report_notify === 1,
    retentionDays: s.retention_days,
    lastBackupAt: s.last_backup_at || null,
    updatedAt: s.updated_at,
  });
});

app.put('/api/admin/settings', requireSession('head_admin'), (req: AuthedRequest, res) => {
  try {
    const db = getDb();
    const cur = getAcademySettings(db);
    const academyNameEn =
      typeof req.body?.academyNameEn === 'string' && req.body.academyNameEn.trim().length >= 2
        ? req.body.academyNameEn.trim()
        : cur.academy_name_en;
    const academyNameUr =
      typeof req.body?.academyNameUr === 'string' && req.body.academyNameUr.trim().length >= 2
        ? req.body.academyNameUr.trim()
        : cur.academy_name_ur;
    const logoUrlRaw = typeof req.body?.logoUrl === 'string' ? req.body.logoUrl.trim() : cur.logo_url;
    const logoUrl =
      logoUrlRaw.startsWith('/') ||
      logoUrlRaw.startsWith('https://') ||
      logoUrlRaw.startsWith('http://')
        ? logoUrlRaw
        : cur.logo_url;
    const taglineEn =
      typeof req.body?.taglineEn === 'string' && req.body.taglineEn.trim()
        ? req.body.taglineEn.trim()
        : cur.tagline_en;
    const taglineUr =
      typeof req.body?.taglineUr === 'string' && req.body.taglineUr.trim()
        ? req.body.taglineUr.trim()
        : cur.tagline_ur;
    const subtitleEn =
      typeof req.body?.subtitleEn === 'string' && req.body.subtitleEn.trim()
        ? req.body.subtitleEn.trim()
        : cur.subtitle_en;
    const subtitleUr =
      typeof req.body?.subtitleUr === 'string' && req.body.subtitleUr.trim()
        ? req.body.subtitleUr.trim()
        : cur.subtitle_ur;
    const phone1 =
      typeof req.body?.phone1 === 'string' && req.body.phone1.trim()
        ? req.body.phone1.trim()
        : cur.phone_1;
    const phone2 =
      typeof req.body?.phone2 === 'string' && req.body.phone2.trim()
        ? req.body.phone2.trim()
        : cur.phone_2;
    const whatsappPrimaryRaw =
      typeof req.body?.whatsappPrimary === 'string' && req.body.whatsappPrimary.trim()
        ? toWhatsAppDigits(req.body.whatsappPrimary.trim())
        : cur.whatsapp_primary;
    const whatsappPrimary = /^[0-9]{9,15}$/.test(whatsappPrimaryRaw)
      ? whatsappPrimaryRaw
      : cur.whatsapp_primary;
    const whatsappSecondaryRaw =
      typeof req.body?.whatsappSecondary === 'string' && req.body.whatsappSecondary.trim()
        ? toWhatsAppDigits(req.body.whatsappSecondary.trim())
        : cur.whatsapp_secondary;
    const whatsappSecondary = /^[0-9]{9,15}$/.test(whatsappSecondaryRaw)
      ? whatsappSecondaryRaw
      : cur.whatsapp_secondary;
    const address =
      typeof req.body?.address === 'string' && req.body.address.trim()
        ? req.body.address.trim()
        : cur.address;
    const dailyReminderDefault =
      typeof req.body?.dailyReminderDefault === 'boolean'
        ? req.body.dailyReminderDefault
          ? 1
          : 0
        : cur.daily_reminder_default;
    const weeklyReportNotify =
      typeof req.body?.weeklyReportNotify === 'boolean'
        ? req.body.weeklyReportNotify
          ? 1
          : 0
        : cur.weekly_report_notify;
    const retentionDays =
      typeof req.body?.retentionDays === 'number'
        ? Math.min(3650, Math.max(30, req.body.retentionDays))
        : cur.retention_days;

    const nowIso = new Date().toISOString();
    db.prepare(
      `UPDATE academy_settings
       SET academy_name_en = ?, academy_name_ur = ?, logo_url = ?,
           tagline_en = ?, tagline_ur = ?, subtitle_en = ?, subtitle_ur = ?,
           phone_1 = ?, phone_2 = ?, whatsapp_primary = ?, whatsapp_secondary = ?, address = ?,
           daily_reminder_default = ?, weekly_report_notify = ?,
           retention_days = ?, updated_at = ?
       WHERE id = 1`
    ).run(
      academyNameEn,
      academyNameUr,
      logoUrl,
      taglineEn,
      taglineUr,
      subtitleEn,
      subtitleUr,
      phone1,
      phone2,
      whatsappPrimary,
      whatsappSecondary,
      address,
      dailyReminderDefault,
      weeklyReportNotify,
      retentionDays,
      nowIso
    );

    db.prepare(
      `INSERT INTO audit_logs (id, admin_id, admin_slot, action, target_type, target_id, reason, details_json, created_at)
       VALUES (?, ?, ?, 'ADMIN_UPDATE_SETTINGS', 'academy_settings', '1', 'Updated academy settings & contact info', ?, ?)`
    ).run(
      crypto.randomUUID(),
      req.session!.subjectId,
      req.session!.subjectSlot,
      JSON.stringify({ academyNameEn, whatsappPrimary, retentionDays }),
      nowIso
    );

    res.json({ ok: true });
  } catch (err) {
    console.error('Update academy settings error:', err);
    res.status(500).json({ error: 'Failed to save academy settings.' });
  }
});

app.patch('/api/admin/account', requireSession('head_admin'), (req: AuthedRequest, res) => {
  try {
    const adminId = req.session!.subjectId;
    const db = getDb();
    const displayName =
      typeof req.body?.displayName === 'string' && req.body.displayName.trim().length >= 2
        ? req.body.displayName.trim()
        : null;
    const rawMobile =
      typeof req.body?.mobileNumber === 'string' ? req.body.mobileNumber.trim() : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : null;
    const recoveryCode =
      typeof req.body?.recoveryCode === 'string' ? req.body.recoveryCode.trim() : '';

    const nowIso = new Date().toISOString();

    if (rawMobile) {
      const normalized = normalizeMobileNumber(rawMobile);
      if (!isValidMobileNumber(normalized)) {
        return res.status(400).json({
          error: 'Invalid mobile number format. Use 03XX-XXXXXXX or +923XXXXXXXXX.',
        });
      }
      const conflict = db
        .prepare('SELECT id FROM administrators WHERE mobile_number = ? AND id <> ?')
        .get(normalized, adminId);
      if (conflict) {
        return res.status(409).json({
          error: 'This mobile number is already assigned to the other Head Administrator.',
        });
      }
      db.prepare('UPDATE administrators SET mobile_number = ?, updated_at = ? WHERE id = ?').run(
        normalized,
        nowIso,
        adminId
      );
    }

    if (displayName) {
      db.prepare('UPDATE administrators SET display_name = ?, updated_at = ? WHERE id = ?').run(
        displayName,
        nowIso,
        adminId
      );
    }
    if (newPassword) {
      if (newPassword.length < 8) {
        return res.status(400).json({ error: 'New password must be at least 8 characters.' });
      }
      const { hash, salt } = hashWithSalt(newPassword);
      db.prepare('UPDATE administrators SET password_hash = ?, salt = ?, updated_at = ? WHERE id = ?').run(
        hash,
        salt,
        nowIso,
        adminId
      );
    }
    if (recoveryCode) {
      if (recoveryCode.length < 6) {
        return res.status(400).json({ error: 'Recovery backup key must be at least 6 characters.' });
      }
      const rec = hashWithSalt(recoveryCode);
      db.prepare(
        'UPDATE administrators SET recovery_code_hash = ?, recovery_code_salt = ?, updated_at = ? WHERE id = ?'
      ).run(rec.hash, rec.salt, nowIso, adminId);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin account update error:', err);
    res.status(500).json({ error: 'Failed to update administrator account.' });
  }
});

app.get('/api/admin/audit-logs', requireSession('head_admin'), (_req, res) => {
  const db = getDb();
  const logs = db
    .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100')
    .all();
  res.json(logs);
});

// ---------- ADMIN DATA MANAGEMENT & REAL BACKUP ENDPOINTS ----------

app.get('/api/admin/database/status', requireSession('head_admin'), (_req, res) => {
  try {
    const db = getDb();
    const dbConnected = checkDatabaseConnection(db);
    const settings = getAcademySettings(db);
    const dbFileSizeBytes = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0;

    const counts = {
      students: (db.prepare('SELECT COUNT(*) as cnt FROM students').get() as { cnt: number }).cnt,
      programs: (db.prepare('SELECT COUNT(*) as cnt FROM salah_programs').get() as { cnt: number }).cnt,
      attendanceRecords: (
        db.prepare('SELECT COUNT(*) as cnt FROM prayer_attendance').get() as { cnt: number }
      ).cnt,
      enrollments: (
        db.prepare('SELECT COUNT(*) as cnt FROM program_enrollments').get() as { cnt: number }
      ).cnt,
      auditLogs: (db.prepare('SELECT COUNT(*) as cnt FROM audit_logs').get() as { cnt: number }).cnt,
    };

    const backups = db
      .prepare(
        `SELECT id, filename, size_bytes, created_by_slot, created_at
         FROM database_backups ORDER BY created_at DESC LIMIT 20`
      )
      .all() as Array<{
      id: string;
      filename: string;
      size_bytes: number;
      created_by_slot: string;
      created_at: string;
    }>;

    res.json({
      dbConnected,
      engine: 'SQLite (WAL Mode)',
      dbFileSizeBytes,
      lastBackupAt: settings.last_backup_at || backups[0]?.created_at || null,
      counts,
      backups: backups.map((b) => ({
        id: b.id,
        filename: b.filename,
        sizeBytes: b.size_bytes,
        createdBySlot: b.created_by_slot,
        createdAt: b.created_at,
      })),
    });
  } catch (err) {
    console.error('Database status error:', err);
    res.status(500).json({ error: 'Failed to inspect database status.' });
  }
});

app.post('/api/admin/database/backup', requireSession('head_admin'), (req: AuthedRequest, res) => {
  try {
    const db = getDb();
    const backup = createDatabaseBackup(db, req.session!.subjectSlot);
    db.prepare(
      `INSERT INTO audit_logs (id, admin_id, admin_slot, action, target_type, target_id, reason, details_json, created_at)
       VALUES (?, ?, ?, 'ADMIN_CREATE_DATABASE_BACKUP', 'database', ?, 'Manual SQLite snapshot backup created', ?, ?)`
    ).run(
      crypto.randomUUID(),
      req.session!.subjectId,
      req.session!.subjectSlot,
      backup.id,
      JSON.stringify({ filename: backup.filename, sizeBytes: backup.sizeBytes }),
      backup.createdAt
    );
    res.status(201).json({ ok: true, backup });
  } catch (err) {
    console.error('Database backup error:', err);
    res.status(500).json({ error: 'Failed to create database backup.' });
  }
});

app.get('/api/admin/database/backups/:id/download', requireSession('head_admin'), (req, res) => {
  try {
    const db = getDb();
    const row = db
      .prepare('SELECT filename FROM database_backups WHERE id = ?')
      .get(req.params.id) as { filename: string } | undefined;
    if (!row) {
      return res.status(404).json({ error: 'Backup record not found.' });
    }
    const safeName = path.basename(row.filename);
    const fullPath = path.join(BACKUPS_DIR, safeName);
    if (!fullPath.startsWith(BACKUPS_DIR) || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Backup file not found on disk.' });
    }
    res.download(fullPath, safeName);
  } catch (err) {
    console.error('Download backup error:', err);
    res.status(500).json({ error: 'Failed to download backup file.' });
  }
});

app.get('/api/admin/reports/data', requireSession('head_admin'), (req, res) => {
  try {
    const db = getDb();
    const reportType = (req.query.type as string) || 'academy';
    const programId =
      typeof req.query.programId === 'string' && req.query.programId
        ? req.query.programId
        : getActiveProgram(db)?.id || '';
    const fromDate = typeof req.query.fromDate === 'string' ? req.query.fromDate : '';
    const toDate = typeof req.query.toDate === 'string' ? req.query.toDate : '';
    const studentId = typeof req.query.studentId === 'string' ? req.query.studentId : '';
    const weekNumber = Number(req.query.weekNumber) || 1;

    const program = db
      .prepare('SELECT * FROM salah_programs WHERE id = ?')
      .get(programId) as ReturnType<typeof getActiveProgram>;
    if (!program) {
      return res.status(404).json({ error: 'Program not found.' });
    }

    const todayStr = getKarachiDateString();
    const settings = getAcademySettings(db);
    const students = db
      .prepare(
        studentId
          ? 'SELECT id, student_code, full_name, preferred_language, status, created_at FROM students WHERE id = ?'
          : 'SELECT id, student_code, full_name, preferred_language, status, created_at FROM students ORDER BY student_code ASC'
      )
      .all(...(studentId ? [studentId] : [])) as Array<{
      id: string;
      student_code: string;
      full_name: string;
      preferred_language: 'en' | 'ur';
      status: string;
      created_at: string;
    }>;

    const allDates: string[] = [];
    for (let i = 0; i < 30; i++) {
      allDates.push(addDays(program.start_date, i));
    }

    let targetDates = allDates;
    if (reportType === 'daily') {
      const target = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(fromDate) ? fromDate : todayStr;
      targetDates = [target];
    } else if (reportType === 'weekly') {
      const wIdx = Math.min(5, Math.max(1, weekNumber)) - 1;
      const startI = wIdx < 4 ? wIdx * 7 : 28;
      const len = wIdx < 4 ? 7 : 2;
      targetDates = allDates.slice(startI, startI + len);
    } else if (reportType === 'custom' && fromDate && toDate) {
      targetDates = allDates.filter((d) => d >= fromDate && d <= toDate);
      if (targetDates.length === 0) {
        // Allow arbitrary custom date range inside or across dates up to 60 days
        const custom: string[] = [];
        let cursor = fromDate;
        for (let i = 0; i < 60 && cursor <= toDate; i++) {
          custom.push(cursor);
          cursor = addDays(cursor, 1);
        }
        targetDates = custom;
      }
    }

    const attRows = db
      .prepare('SELECT student_id, date, prayer_name, status FROM prayer_attendance WHERE program_id = ?')
      .all(program.id) as Array<{
      student_id: string;
      date: string;
      prayer_name: PrayerKey;
      status: AttendanceStatus;
    }>;
    const byStudent: Record<string, AttendanceByDate> = {};
    for (const r of attRows) {
      if (!byStudent[r.student_id]) byStudent[r.student_id] = {};
      if (!byStudent[r.student_id][r.date]) byStudent[r.student_id][r.date] = {};
      byStudent[r.student_id][r.date][r.prayer_name] = r.status;
    }

    const rows = students.map((s) => {
      const stats = calculateRangeStats(targetDates, todayStr, byStudent[s.id] || {});
      return {
        studentId: s.id,
        studentCode: s.student_code,
        fullName: s.full_name,
        status: s.status,
        performed: stats.performed,
        missed: stats.missed,
        notRecorded: stats.notRecorded,
        notApplicable: stats.notApplicable,
        applicableSlots: stats.applicableSlots,
        percentage: stats.percentage,
        prayerBreakdown: stats.prayerBreakdown,
      };
    });

    res.json({
      generatedAt: new Date().toISOString(),
      todayKarachi: todayStr,
      reportType,
      periodStart: targetDates[0] || program.start_date,
      periodEnd: targetDates[targetDates.length - 1] || program.end_date,
      academy: {
        nameEn: settings.academy_name_en,
        nameUr: settings.academy_name_ur,
        logoUrl: settings.logo_url,
        taglineEn: settings.tagline_en,
        taglineUr: settings.tagline_ur,
        phone1: settings.phone_1,
        phone2: settings.phone_2,
        address: settings.address,
      },
      program: {
        id: program.id,
        titleEn: program.title_en,
        titleUr: program.title_ur,
        startDate: program.start_date,
        endDate: program.end_date,
      },
      rows,
    });
  } catch (err) {
    console.error('Report export data error:', err);
    res.status(500).json({ error: 'Failed to compile report data.' });
  }
});

// ---------- SERVER STARTUP (DEV VITE MIDDLEWARE / PROD STATIC) ----------

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  const PORT = Number(process.env.PORT || 3000);
  getDb();
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(hmrDisabled
          ? { hmr: false, ws: false }
          : { hmr: { server: httpServer } }),
      },
      appType: 'spa',
    });

    if (hmrDisabled) {
      app.use(async (req, res, next) => {
        if (req.url && req.url.split('?')[0] === '/@vite/client') {
          try {
            const result = await vite.transformRequest('/@vite/client');
            if (result?.code) {
              const patched = result.code.replace(
                /createConnection:\s*\(\)\s*=>\s*new WebSocket\([^)]*\)/g,
                'createConnection: () => ({ readyState: 1, OPEN: 1, addEventListener() {}, send() {}, close() {} })'
              );
              res.setHeader('Content-Type', 'application/javascript');
              return res.status(200).send(patched);
            }
          } catch {
            // Fall through to Vite middleware if transform fails
          }
        }
        next();
      });
    }

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Salah Tracker server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

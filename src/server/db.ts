import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  addDays,
  getKarachiDateString,
  normalizeMobileNumber,
  PRAYER_KEYS,
  type AttendanceStatus,
  type PrayerKey,
} from '../utils/salahLogic.ts';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const DB_PATH = path.join(DATA_DIR, 'salah_tracker.sqlite');
export const BACKUPS_DIR = path.join(DATA_DIR, 'backups');

export const MIR_LOGO_PATH = '/src/assets/images/mir_academy_crest_1796441273046.jpg';

declare global {
  var _salahDb: DatabaseSync | undefined;
}

export function getDb(): DatabaseSync {
  if (!global._salahDb) {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(BACKUPS_DIR)) {
      fs.mkdirSync(BACKUPS_DIR, { recursive: true });
    }
    const db = new DatabaseSync(DB_PATH);
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA foreign_keys = ON;');
    runMigrations(db);
    seedInitialData(db);
    global._salahDb = db;
  }
  return global._salahDb;
}

export function checkDatabaseConnection(db: DatabaseSync): boolean {
  try {
    const row = db.prepare('SELECT 1 as ok').get() as { ok: number } | undefined;
    return row?.ok === 1;
  } catch {
    return false;
  }
}

export function createDatabaseBackup(
  db: DatabaseSync,
  createdBySlot = 'system',
  prefix = 'mir-academy-backup'
): { id: string; filename: string; sizeBytes: number; createdAt: string } {
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `${prefix}-${stamp}.sqlite`;
  const targetPath = path.join(BACKUPS_DIR, filename);

  // SQLite VACUUM INTO writes a consistent transactional snapshot even in WAL mode
  const escaped = targetPath.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}';`);

  const stats = fs.statSync(targetPath);
  const nowIso = new Date().toISOString();
  const backupId = `bak_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

  const hasBackupsTable = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='database_backups'")
    .get();
  if (hasBackupsTable) {
    db.prepare(
      `INSERT INTO database_backups (id, filename, size_bytes, created_by_slot, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(backupId, filename, stats.size, createdBySlot, nowIso);
  }

  const hasLastBackupCol = (
    db.prepare('PRAGMA table_info(academy_settings)').all() as Array<{ name: string }>
  ).some((c) => c.name === 'last_backup_at');
  if (hasLastBackupCol) {
    db.prepare('UPDATE academy_settings SET last_backup_at = ? WHERE id = 1').run(nowIso);
  }

  return {
    id: backupId,
    filename,
    sizeBytes: stats.size,
    createdAt: nowIso,
  };
}

function getColumnNames(db: DatabaseSync, tableName: string): Set<string> {
  const rows = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  return new Set(rows.map((r) => r.name));
}

export function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      applied_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL CHECK (role IN ('student', 'head_admin')),
      preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'ur')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      student_code TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      mobile_number TEXT NOT NULL,
      preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'ur')),
      is_minor INTEGER NOT NULL DEFAULT 0,
      guardian_name TEXT NOT NULL DEFAULT '',
      guardian_consent INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'inactive')),
      reminders_enabled INTEGER NOT NULL DEFAULT 1,
      reminder_time TEXT NOT NULL DEFAULT '20:30',
      recovery_pin_hash TEXT NOT NULL DEFAULT '',
      recovery_pin_salt TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_students_mobile ON students(mobile_number);

    CREATE TABLE IF NOT EXISTS administrators (
      id TEXT PRIMARY KEY,
      slot TEXT NOT NULL UNIQUE CHECK (slot IN ('head_admin_1', 'head_admin_2')),
      display_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      mobile_number TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      recovery_code_hash TEXT NOT NULL DEFAULT '',
      recovery_code_salt TEXT NOT NULL DEFAULT '',
      preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'ur')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS salah_programs (
      id TEXT PRIMARY KEY,
      title_en TEXT NOT NULL,
      title_ur TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      allow_past_student_edits INTEGER NOT NULL DEFAULT 1,
      past_edit_window_days INTEGER NOT NULL DEFAULT 2,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS program_enrollments (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      program_id TEXT NOT NULL REFERENCES salah_programs(id) ON DELETE CASCADE,
      enrolled_at TEXT NOT NULL,
      UNIQUE(student_id, program_id)
    );

    CREATE TABLE IF NOT EXISTS prayer_attendance (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      program_id TEXT NOT NULL REFERENCES salah_programs(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      prayer_name TEXT NOT NULL CHECK (prayer_name IN ('fajr', 'dhuhr', 'asr', 'maghrib', 'isha')),
      status TEXT NOT NULL CHECK (status IN ('performed', 'missed', 'not_recorded', 'not_applicable')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(student_id, program_id, date, prayer_name)
    );

    CREATE INDEX IF NOT EXISTS idx_attendance_student_program ON prayer_attendance(student_id, program_id);
    CREATE INDEX IF NOT EXISTS idx_attendance_program_date ON prayer_attendance(program_id, date);

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK (type IN ('daily_reminder', 'unrecorded_reminder', 'weekly_report', 'monthly_report', 'program_completion')),
      message_en TEXT NOT NULL,
      message_ur TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      admin_id TEXT NOT NULL,
      admin_slot TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS academy_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      academy_name_en TEXT NOT NULL,
      academy_name_ur TEXT NOT NULL,
      logo_url TEXT NOT NULL,
      daily_reminder_default INTEGER NOT NULL DEFAULT 1,
      weekly_report_notify INTEGER NOT NULL DEFAULT 1,
      retention_days INTEGER NOT NULL DEFAULT 365,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS otp_challenges (
      id TEXT PRIMARY KEY,
      mobile_number TEXT NOT NULL,
      purpose TEXT NOT NULL CHECK (purpose IN ('register', 'login', 'recovery')),
      code_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL,
      consumed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      subject_type TEXT NOT NULL CHECK (subject_type IN ('student', 'head_admin')),
      subject_id TEXT NOT NULL,
      subject_slot TEXT NOT NULL DEFAULT '',
      token_hash TEXT NOT NULL UNIQUE,
      remember_me INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS database_backups (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      created_by_slot TEXT NOT NULL DEFAULT 'system',
      created_at TEXT NOT NULL
    );
  `);

  const existingMig1 = db
    .prepare('SELECT id FROM migrations WHERE name = ?')
    .get('001_initial_schema');
  if (!existingMig1) {
    db.prepare('INSERT INTO migrations (name, applied_at) VALUES (?, ?)').run(
      '001_initial_schema',
      new Date().toISOString()
    );
  }

  // Migration 002: Non-destructive MIR ACADEMY upgrade (preserves all existing students, attendance, and admins)
  const existingMig2 = db
    .prepare('SELECT id FROM migrations WHERE name = ?')
    .get('002_mir_academy_upgrade');
  if (!existingMig2) {
    const stuCount = (db.prepare('SELECT COUNT(*) as cnt FROM students').get() as { cnt: number })
      .cnt;
    if (stuCount > 0 && fs.existsSync(DB_PATH)) {
      try {
        createDatabaseBackup(db, 'migration_002', 'pre-upgrade-mir-academy');
      } catch (err) {
        console.warn('Pre-migration backup warning:', err);
      }
    }

    const adminCols = getColumnNames(db, 'administrators');
    if (!adminCols.has('mobile_number')) {
      db.exec("ALTER TABLE administrators ADD COLUMN mobile_number TEXT NOT NULL DEFAULT '';");
    }
    if (!adminCols.has('status')) {
      db.exec("ALTER TABLE administrators ADD COLUMN status TEXT NOT NULL DEFAULT 'active';");
    }
    if (!adminCols.has('recovery_code_hash')) {
      db.exec("ALTER TABLE administrators ADD COLUMN recovery_code_hash TEXT NOT NULL DEFAULT '';");
    }
    if (!adminCols.has('recovery_code_salt')) {
      db.exec("ALTER TABLE administrators ADD COLUMN recovery_code_salt TEXT NOT NULL DEFAULT '';");
    }
    db.exec(
      "CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_mobile ON administrators(mobile_number) WHERE mobile_number <> '';"
    );

    const settingsCols = getColumnNames(db, 'academy_settings');
    if (!settingsCols.has('tagline_en')) {
      db.exec(
        "ALTER TABLE academy_settings ADD COLUMN tagline_en TEXT NOT NULL DEFAULT 'We Build Confidence';"
      );
    }
    if (!settingsCols.has('tagline_ur')) {
      db.exec(
        "ALTER TABLE academy_settings ADD COLUMN tagline_ur TEXT NOT NULL DEFAULT 'نظامِ پابندیِ نماز و نگرانیِ طلبہ';"
      );
    }
    if (!settingsCols.has('subtitle_en')) {
      db.exec(
        "ALTER TABLE academy_settings ADD COLUMN subtitle_en TEXT NOT NULL DEFAULT 'Salah Attendance & Student Monitoring System';"
      );
    }
    if (!settingsCols.has('subtitle_ur')) {
      db.exec(
        "ALTER TABLE academy_settings ADD COLUMN subtitle_ur TEXT NOT NULL DEFAULT 'نظامِ پابندیِ نماز و نگرانیِ طلبہ';"
      );
    }
    if (!settingsCols.has('phone_1')) {
      db.exec(
        "ALTER TABLE academy_settings ADD COLUMN phone_1 TEXT NOT NULL DEFAULT '0349-4977739';"
      );
    }
    if (!settingsCols.has('phone_2')) {
      db.exec(
        "ALTER TABLE academy_settings ADD COLUMN phone_2 TEXT NOT NULL DEFAULT '0316-4018523';"
      );
    }
    if (!settingsCols.has('whatsapp_primary')) {
      db.exec(
        "ALTER TABLE academy_settings ADD COLUMN whatsapp_primary TEXT NOT NULL DEFAULT '923494977739';"
      );
    }
    if (!settingsCols.has('whatsapp_secondary')) {
      db.exec(
        "ALTER TABLE academy_settings ADD COLUMN whatsapp_secondary TEXT NOT NULL DEFAULT '923164018523';"
      );
    }
    if (!settingsCols.has('address')) {
      db.exec(
        "ALTER TABLE academy_settings ADD COLUMN address TEXT NOT NULL DEFAULT 'R-Block Main Market, Plaza No. R-222, Lahore Motorway City, Lahore, Pakistan.';"
      );
    }
    if (!settingsCols.has('last_backup_at')) {
      db.exec("ALTER TABLE academy_settings ADD COLUMN last_backup_at TEXT NOT NULL DEFAULT '';");
    }

    // Upgrade existing seeded academy branding from Al-Noor to MIR ACADEMY while preserving all students/attendance
    const existingSettings = db
      .prepare('SELECT academy_name_en, logo_url FROM academy_settings WHERE id = 1')
      .get() as { academy_name_en: string; logo_url: string } | undefined;
    if (existingSettings) {
      const shouldReplaceName =
        existingSettings.academy_name_en === 'Al-Noor Online Quran Academy' ||
        !existingSettings.academy_name_en.trim();
      const shouldReplaceLogo =
        existingSettings.logo_url.includes('academy_emblem_1796376666117') ||
        !existingSettings.logo_url.trim();
      db.prepare(
        `UPDATE academy_settings
         SET academy_name_en = ?,
             academy_name_ur = ?,
             logo_url = ?,
             tagline_en = 'We Build Confidence',
             tagline_ur = 'ہم اعتماد کی تعمیر کرتے ہیں',
             subtitle_en = 'Salah Attendance & Student Monitoring System',
             subtitle_ur = 'نظامِ پابندیِ نماز و نگرانیِ طلبہ',
             phone_1 = '0349-4977739',
             phone_2 = '0316-4018523',
             whatsapp_primary = '923494977739',
             whatsapp_secondary = '923164018523',
             address = 'R-Block Main Market, Plaza No. R-222, Lahore Motorway City, Lahore, Pakistan.',
             updated_at = ?
         WHERE id = 1`
      ).run(
        shouldReplaceName ? 'MIR ACADEMY' : existingSettings.academy_name_en,
        shouldReplaceName ? 'میر اکیڈمی' : 'میر اکیڈمی',
        shouldReplaceLogo ? MIR_LOGO_PATH : existingSettings.logo_url,
        new Date().toISOString()
      );
    }

    // Normalize existing student mobile numbers cleanly to canonical E.164 (+923XXXXXXXXX)
    const allStudents = db.prepare('SELECT id, mobile_number FROM students').all() as Array<{
      id: string;
      mobile_number: string;
    }>;
    const updMobile = db.prepare('UPDATE students SET mobile_number = ? WHERE id = ?');
    for (const st of allStudents) {
      const normalized = normalizeMobileNumber(st.mobile_number);
      if (normalized && normalized !== st.mobile_number) {
        updMobile.run(normalized, st.id);
      }
    }

    db.prepare('INSERT INTO migrations (name, applied_at) VALUES (?, ?)').run(
      '002_mir_academy_upgrade',
      new Date().toISOString()
    );
  }
}

function seedInitialData(db: DatabaseSync): void {
  const settingsRow = db.prepare('SELECT id FROM academy_settings WHERE id = 1').get();
  const nowIso = new Date().toISOString();

  if (!settingsRow) {
    db.prepare(
      `INSERT INTO academy_settings (
        id, academy_name_en, academy_name_ur, logo_url,
        tagline_en, tagline_ur, subtitle_en, subtitle_ur,
        phone_1, phone_2, whatsapp_primary, whatsapp_secondary, address,
        daily_reminder_default, weekly_report_notify, retention_days, last_backup_at, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 365, '', ?)`
    ).run(
      'MIR ACADEMY',
      'میر اکیڈمی',
      MIR_LOGO_PATH,
      'We Build Confidence',
      'ہم اعتماد کی تعمیر کرتے ہیں',
      'Salah Attendance & Student Monitoring System',
      'نظامِ پابندیِ نماز و نگرانیِ طلبہ',
      '0349-4977739',
      '0316-4018523',
      '923494977739',
      '923164018523',
      'R-Block Main Market, Plaza No. R-222, Lahore Motorway City, Lahore, Pakistan.',
      nowIso
    );
  }

  const programCount = db
    .prepare('SELECT COUNT(*) as cnt FROM salah_programs')
    .get() as { cnt: number };

  if (programCount.cnt === 0) {
    const today = getKarachiDateString();
    const startDate = addDays(today, -3);
    const endDate = addDays(startDate, 29);
    const programId = 'prog_active_001';

    db.prepare(
      `INSERT INTO salah_programs (
        id, title_en, title_ur, start_date, end_date, is_active,
        allow_past_student_edits, past_edit_window_days, created_at
      ) VALUES (?, ?, ?, ?, ?, 1, 1, 2, ?)`
    ).run(
      programId,
      '30-Day Salah Consistency Program — Cohort I',
      '30 روزہ پابندیِ نماز پروگرام — بیچ اول',
      startDate,
      endDate,
      nowIso
    );

    const demoStudents: Array<{
      id: string;
      code: string;
      name: string;
      mobile: string;
      lang: 'en' | 'ur';
      isMinor: number;
      guardian: string;
      consent: number;
      status: 'active' | 'pending';
      patterns: AttendanceStatus[][];
    }> = [
      {
        id: 'stu_demo_1001',
        code: 'ST-1001',
        name: 'Amina Tariq',
        mobile: '+923001112233',
        lang: 'en',
        isMinor: 1,
        guardian: 'Tariq Mahmood',
        consent: 1,
        status: 'active',
        patterns: [
          ['performed', 'performed', 'performed', 'performed', 'performed'],
          ['performed', 'performed', 'performed', 'performed', 'performed'],
          ['performed', 'performed', 'performed', 'performed', 'missed'],
          ['performed', 'performed', 'not_recorded', 'not_recorded', 'not_recorded'],
        ],
      },
      {
        id: 'stu_demo_1002',
        code: 'ST-1002',
        name: 'Hamza Tariq',
        mobile: '+923001112233',
        lang: 'ur',
        isMinor: 1,
        guardian: 'Tariq Mahmood',
        consent: 1,
        status: 'active',
        patterns: [
          ['performed', 'performed', 'performed', 'missed', 'performed'],
          ['performed', 'performed', 'performed', 'performed', 'performed'],
          ['missed', 'performed', 'performed', 'performed', 'performed'],
          ['performed', 'not_recorded', 'not_recorded', 'not_recorded', 'not_recorded'],
        ],
      },
      {
        id: 'stu_demo_1003',
        code: 'ST-1003',
        name: 'Zainab Siddiqui',
        mobile: '+923214455667',
        lang: 'en',
        isMinor: 0,
        guardian: '',
        consent: 0,
        status: 'active',
        patterns: [
          ['performed', 'performed', 'not_applicable', 'not_applicable', 'performed'],
          ['performed', 'performed', 'performed', 'performed', 'performed'],
          ['performed', 'performed', 'performed', 'performed', 'performed'],
          ['performed', 'performed', 'performed', 'not_recorded', 'not_recorded'],
        ],
      },
      {
        id: 'stu_demo_1004',
        code: 'ST-1004',
        name: 'Bilal Ahmed Khan',
        mobile: '+923337788990',
        lang: 'ur',
        isMinor: 0,
        guardian: '',
        consent: 0,
        status: 'active',
        patterns: [
          ['performed', 'performed', 'missed', 'performed', 'missed'],
          ['missed', 'performed', 'performed', 'performed', 'performed'],
          ['performed', 'missed', 'performed', 'performed', 'missed'],
          ['not_recorded', 'not_recorded', 'not_recorded', 'not_recorded', 'not_recorded'],
        ],
      },
      {
        id: 'stu_demo_1005',
        code: 'ST-1005',
        name: 'Fatima Zahra',
        mobile: '+923451239876',
        lang: 'en',
        isMinor: 1,
        guardian: 'Ayesha Zahra',
        consent: 1,
        status: 'active',
        patterns: [
          ['performed', 'performed', 'performed', 'performed', 'performed'],
          ['performed', 'performed', 'performed', 'performed', 'performed'],
          ['performed', 'performed', 'performed', 'performed', 'performed'],
          ['performed', 'performed', 'performed', 'performed', 'not_recorded'],
        ],
      },
      {
        id: 'stu_demo_1006',
        code: 'ST-1006',
        name: 'Usman Farooq',
        mobile: '+923129876543',
        lang: 'ur',
        isMinor: 0,
        guardian: '',
        consent: 0,
        status: 'pending',
        patterns: [
          ['not_recorded', 'not_recorded', 'not_recorded', 'not_recorded', 'not_recorded'],
          ['not_recorded', 'not_recorded', 'not_recorded', 'not_recorded', 'not_recorded'],
          ['not_recorded', 'not_recorded', 'not_recorded', 'not_recorded', 'not_recorded'],
          ['not_recorded', 'not_recorded', 'not_recorded', 'not_recorded', 'not_recorded'],
        ],
      },
    ];

    const insertUser = db.prepare(
      'INSERT INTO users (id, role, preferred_language, created_at) VALUES (?, ?, ?, ?)'
    );
    const insertStudent = db.prepare(
      `INSERT INTO students (
        id, student_code, full_name, mobile_number, preferred_language,
        is_minor, guardian_name, guardian_consent, status, reminders_enabled,
        reminder_time, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, '20:30', ?, ?)`
    );
    const insertEnroll = db.prepare(
      'INSERT INTO program_enrollments (id, student_id, program_id, enrolled_at) VALUES (?, ?, ?, ?)'
    );
    const insertAtt = db.prepare(
      `INSERT INTO prayer_attendance (
        id, student_id, program_id, date, prayer_name, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertNotif = db.prepare(
      `INSERT INTO notifications (
        id, student_id, type, message_en, message_ur, is_read, created_at
      ) VALUES (?, ?, ?, ?, ?, 0, ?)`
    );

    for (const s of demoStudents) {
      insertUser.run(s.id, 'student', s.lang, nowIso);
      insertStudent.run(
        s.id,
        s.code,
        s.name,
        s.mobile,
        s.lang,
        s.isMinor,
        s.guardian,
        s.consent,
        s.status,
        nowIso,
        nowIso
      );
      insertEnroll.run(`enr_${s.id}`, s.id, programId, nowIso);

      s.patterns.forEach((dayRow, dayIdx) => {
        const dateStr = addDays(startDate, dayIdx);
        dayRow.forEach((status, pIdx) => {
          if (status !== 'not_recorded') {
            const prayer: PrayerKey = PRAYER_KEYS[pIdx];
            insertAtt.run(
              crypto.randomUUID(),
              s.id,
              programId,
              dateStr,
              prayer,
              status,
              nowIso,
              nowIso
            );
          }
        });
      });

      insertNotif.run(
        crypto.randomUUID(),
        s.id,
        'daily_reminder',
        "Assalamu Alaikum! Don't forget to record today's five prayers at MIR ACADEMY.",
        'السلام علیکم! میر اکیڈمی پورٹل میں آج کی پانچوں نمازوں کا اندراج کرنا نہ بھولیں۔',
        nowIso
      );
    }
  }
}

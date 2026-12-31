import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from './db.ts';
import { normalizeMobileNumber } from '../utils/salahLogic.ts';

const FALLBACK_SESSION_KEY = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || FALLBACK_SESSION_KEY;
}

export function hashWithSalt(value: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(value, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifySaltedHash(value: string, expectedHash: string, salt: string): boolean {
  if (!expectedHash || !salt) return false;
  const candidate = crypto.scryptSync(value, salt, 64);
  const target = Buffer.from(expectedHash, 'hex');
  if (candidate.length !== target.length) return false;
  return crypto.timingSafeEqual(candidate, target);
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function hashToken(rawToken: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(rawToken)
    .digest('hex');
}

export interface SessionInfo {
  sessionId: string;
  subjectType: 'student' | 'head_admin';
  subjectId: string;
  subjectSlot: string;
  rememberMe: boolean;
}

export interface AuthedRequest extends Request {
  session?: SessionInfo;
  usedCookieAuth?: boolean;
}

export function createSession(
  db: DatabaseSync,
  params: {
    subjectType: 'student' | 'head_admin';
    subjectId: string;
    subjectSlot?: string;
    rememberMe?: boolean;
  }
): { token: string; expiresAt: number } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const ttlMs = params.rememberMe ? 30 * 24 * 60 * 60 * 1000 : 12 * 60 * 60 * 1000;
  const expiresAt = Date.now() + ttlMs;
  const sessionId = crypto.randomUUID();

  db.prepare(
    `INSERT INTO sessions (id, subject_type, subject_id, subject_slot, token_hash, remember_me, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    sessionId,
    params.subjectType,
    params.subjectId,
    params.subjectSlot || '',
    tokenHash,
    params.rememberMe ? 1 : 0,
    expiresAt,
    new Date().toISOString()
  );

  return { token: rawToken, expiresAt };
}

export function setSessionCookie(res: Response, token: string, expiresAt: number): void {
  const maxAgeSec = Math.max(60, Math.floor((expiresAt - Date.now()) / 1000));
  res.setHeader(
    'Set-Cookie',
    `salah_session=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    'salah_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned'
  );
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const map: Record<string, string> = {};
  if (!cookieHeader) return map;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) map[key] = decodeURIComponent(val);
  }
  return map;
}

export function extractToken(req: Request): { token: string | null; fromCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice(7).trim();
    if (t) return { token: t, fromCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies.salah_session) {
    return { token: cookies.salah_session, fromCookie: true };
  }
  return { token: null, fromCookie: false };
}

function checkCsrfForCookieMutation(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return true;
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (!origin || !host) return false;
  try {
    const originHost = new URL(origin).host;
    return originHost === host.split(',')[0].trim();
  } catch {
    return false;
  }
}

export function requireSession(requiredRole?: 'student' | 'head_admin') {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const { token, fromCookie } = extractToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (fromCookie && !checkCsrfForCookieMutation(req)) {
      return res.status(403).json({ error: 'Invalid request origin' });
    }

    const db = getDb();
    const tokenHash = hashToken(token);
    const row = db
      .prepare(
        `SELECT id, subject_type, subject_id, subject_slot, remember_me, expires_at
         FROM sessions WHERE token_hash = ?`
      )
      .get(tokenHash) as
      | {
          id: string;
          subject_type: 'student' | 'head_admin';
          subject_id: string;
          subject_slot: string;
          remember_me: number;
          expires_at: number;
        }
      | undefined;

    if (!row || row.expires_at < Date.now()) {
      if (row) {
        db.prepare('DELETE FROM sessions WHERE id = ?').run(row.id);
      }
      return res.status(401).json({ error: 'Session expired or invalid' });
    }

    if (requiredRole && row.subject_type !== requiredRole) {
      return res.status(403).json({ error: 'Forbidden: insufficient permissions' });
    }

    // Ensure student account is not inactive
    if (row.subject_type === 'student') {
      const stu = db
        .prepare('SELECT status FROM students WHERE id = ?')
        .get(row.subject_id) as { status: string } | undefined;
      if (!stu || stu.status === 'inactive') {
        return res.status(403).json({ error: 'Student account is inactive' });
      }
    } else if (row.subject_type === 'head_admin') {
      const adm = db
        .prepare('SELECT status FROM administrators WHERE id = ?')
        .get(row.subject_id) as { status?: string } | undefined;
      if (!adm || adm.status === 'inactive') {
        return res.status(403).json({ error: 'Administrator account is inactive' });
      }
    }

    req.session = {
      sessionId: row.id,
      subjectType: row.subject_type,
      subjectId: row.subject_id,
      subjectSlot: row.subject_slot,
      rememberMe: row.remember_me === 1,
    };
    req.usedCookieAuth = fromCookie;
    return next();
  };
}

export function getEnvAdminConfig(slot: 'head_admin_1' | 'head_admin_2'): {
  mobileNumber: string;
  email: string;
  password: string;
} | null {
  const rawMobile =
    slot === 'head_admin_1'
      ? (process.env.HEAD_ADMIN_1_MOBILE || '').trim()
      : (process.env.HEAD_ADMIN_2_MOBILE || '').trim();
  const mobileNumber = rawMobile ? normalizeMobileNumber(rawMobile) : '';
  const email =
    slot === 'head_admin_1'
      ? (process.env.HEAD_ADMIN_1_EMAIL || '').trim().toLowerCase()
      : (process.env.HEAD_ADMIN_2_EMAIL || '').trim().toLowerCase();
  const password =
    slot === 'head_admin_1'
      ? (process.env.HEAD_ADMIN_1_PASSWORD || '').trim()
      : (process.env.HEAD_ADMIN_2_PASSWORD || '').trim();
  if ((mobileNumber || email) && password) {
    return { mobileNumber, email, password };
  }
  return null;
}

export function createSelectionToken(mobileNumber: string): string {
  const payload = `${mobileNumber}|${Date.now() + 5 * 60 * 1000}`;
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  return Buffer.from(`${payload}|${sig}`).toString('base64url');
}

export function verifySelectionToken(token: string): string | null {
  try {
    const decoded = Buffer.from(token, 'base64url').toString('utf8');
    const parts = decoded.split('|');
    if (parts.length !== 3) return null;
    const [mobileNumber, expStr, sig] = parts;
    const exp = Number(expStr);
    if (!Number.isFinite(exp) || exp < Date.now()) return null;
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(`${mobileNumber}|${expStr}`)
      .digest('base64url');
    if (!timingSafeStringEqual(sig, expectedSig)) return null;
    return mobileNumber;
  } catch {
    return null;
  }
}

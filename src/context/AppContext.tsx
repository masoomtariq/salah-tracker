import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { DICTIONARY } from '../lib/i18n';
import type { Language } from '../utils/salahLogic';

export interface AuthUser {
  id: string;
  role: 'student' | 'head_admin';
  studentCode?: string;
  slot?: string;
  fullName?: string;
  displayName?: string;
  email?: string;
  maskedMobile?: string;
  preferredLanguage?: Language;
  status?: string;
}

export interface AcademyContextInfo {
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
}

export interface ActiveProgramSummary {
  id: string;
  titleEn: string;
  titleUr: string;
  startDate: string;
  endDate: string;
}

interface AppContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (typeof DICTIONARY)['en'] | (typeof DICTIONARY)['ur'];
  user: AuthUser | null;
  token: string | null;
  authLoading: boolean;
  todayKarachi: string;
  dbConnected: boolean;
  academy: AcademyContextInfo;
  activeProgram: ActiveProgramSummary | null;
  setSession: (token: string, user: AuthUser) => void;
  logout: () => Promise<void>;
  refreshPublicContext: () => Promise<void>;
  apiFetch: <T = unknown>(url: string, options?: RequestInit) => Promise<T>;
}

const AppContext = createContext<AppContextValue | null>(null);

const LANG_STORAGE_KEY = 'salah_tracker_lang';

function getInitialLanguage(): Language {
  if (typeof window !== 'undefined') {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'ur' || saved === 'en') return saved;
  }
  return 'en';
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(getInitialLanguage);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [todayKarachi, setTodayKarachi] = useState<string>('2026-12-04');
  const [dbConnected, setDbConnected] = useState<boolean>(true);
  const [academy, setAcademy] = useState<AcademyContextInfo>({
    academyNameEn: 'MIR ACADEMY',
    academyNameUr: 'میر اکیڈمی',
    logoUrl: '/src/assets/images/mir_academy_crest_1796441273046.jpg',
    taglineEn: 'We Build Confidence',
    taglineUr: 'ہم اعتماد کی تعمیر کرتے ہیں',
    subtitleEn: 'Salah Attendance & Student Monitoring System',
    subtitleUr: 'نظامِ پابندیِ نماز و نگرانیِ طلبہ',
    phone1: '0349-4977739',
    phone2: '0316-4018523',
    whatsappPrimary: '923494977739',
    whatsappSecondary: '923164018523',
    address: 'R-Block Main Market, Plaza No. R-222, Lahore Motorway City, Lahore, Pakistan.',
  });
  const [activeProgram, setActiveProgram] = useState<ActiveProgramSummary | null>(null);

  const setLang = useCallback((nextLang: Language) => {
    setLangState(nextLang);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LANG_STORAGE_KEY, nextLang);
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
  }, [lang]);

  const refreshPublicContext = useCallback(async () => {
    try {
      const res = await fetch('/api/public/context');
      if (res.ok) {
        const data = await res.json();
        if (data.todayKarachi) setTodayKarachi(data.todayKarachi);
        if (data.settings) setAcademy(data.settings);
        if (data.activeProgram) setActiveProgram(data.activeProgram);
        if (typeof data.dbConnected === 'boolean') setDbConnected(data.dbConnected);
      } else {
        setDbConnected(false);
      }
    } catch (err) {
      console.error('Public context error:', err);
      setDbConnected(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      await refreshPublicContext();
      try {
        const res = await fetch('/api/auth/session');
        if (res.ok && mounted) {
          const data = await res.json();
          if (data.authenticated && data.user) {
            setToken(data.token || null);
            setUser({ ...data.user, role: data.role });
          }
        }
      } catch (err) {
        console.error('Session restore error:', err);
      } finally {
        if (mounted) setAuthLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [refreshPublicContext]);

  const setSession = useCallback((newToken: string, newUser: AuthUser) => {
    setToken(newToken);
    setUser(newUser);
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
    } catch {
      // Ignore network errors on logout
    }
    setToken(null);
    setUser(null);
  }, [token]);

  const apiFetch = useCallback(
    async <T = unknown,>(url: string, options: RequestInit = {}): Promise<T> => {
      const headers = new Headers(options.headers);
      if (!headers.has('Content-Type') && options.body) {
        headers.set('Content-Type', 'application/json');
      }
      headers.set('X-Requested-With', 'XMLHttpRequest');
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      const res = await fetch(url, { ...options, headers });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || `Request failed (${res.status})`);
      }
      return json as T;
    },
    [token]
  );

  const t = DICTIONARY[lang];

  return (
    <AppContext.Provider
      value={{
        lang,
        setLang,
        t,
        user,
        token,
        authLoading,
        todayKarachi,
        dbConnected,
        academy,
        activeProgram,
        setSession,
        logout,
        refreshPublicContext,
        apiFetch,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

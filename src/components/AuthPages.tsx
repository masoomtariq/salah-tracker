import React, { useEffect, useState } from 'react';
import { ArrowLeft, KeyRound, RotateCcw, ShieldCheck, Smartphone, UserPlus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandLogo, LanguageSwitcher } from './SharedUI';
import type { PublicRoute } from './HomePage';

interface AuthPagesProps {
  mode: 'student-register' | 'student-login' | 'admin-login';
  onNavigate: (route: PublicRoute) => void;
  onSuccess: (role: 'student' | 'head_admin') => void;
}

async function readAuthJson(res: Response): Promise<{ ok: boolean; status: number; data: any }> {
  const text = await res.text();
  if (!text) {
    return {
      ok: false,
      status: res.status,
      data: { error: `Server returned an empty response (${res.status}).` },
    };
  }
  try {
    return { ok: res.ok, status: res.status, data: JSON.parse(text) };
  } catch {
    return {
      ok: false,
      status: res.status,
      data: { error: `Server returned a non-JSON response (${res.status}).` },
    };
  }
}

export const AuthPages: React.FC<AuthPagesProps> = ({ mode, onNavigate, onSuccess }) => {
  const { lang, setLang, t, academy, setSession } = useApp();
  const academyName = academy.academyNameEn || t.brandName;
  const portalSubtitle = lang === 'ur' ? academy.subtitleUr || t.urduSubtitle : academy.subtitleEn || t.portalSubtitle;

  // Student Register & Login state
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [prefLang, setPrefLang] = useState<'en' | 'ur'>(lang);
  const [isMinor, setIsMinor] = useState(false);
  const [guardianName, setGuardianName] = useState('');
  const [guardianConsent, setGuardianConsent] = useState(false);
  const [isSibling, setIsSibling] = useState(false);
  const [recoveryPin, setRecoveryPin] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  const [challengeId, setChallengeId] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [previewOtp, setPreviewOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);

  // Sibling profile selection after OTP
  const [selectionToken, setSelectionToken] = useState('');
  const [siblingProfiles, setSiblingProfiles] = useState<
    Array<{ studentCode: string; fullName: string }>
  >([]);

  // Admin auth state
  const [adminSlot, setAdminSlot] = useState<'head_admin_1' | 'head_admin_2'>('head_admin_1');
  const [adminStatus, setAdminStatus] = useState<{
    head_admin_1: {
      configuredViaEnv: boolean;
      claimed: boolean;
      hasMobile: boolean;
      maskedMobile: string;
      status: string;
      displayName: string;
    };
    head_admin_2: {
      configuredViaEnv: boolean;
      claimed: boolean;
      hasMobile: boolean;
      maskedMobile: string;
      status: string;
      displayName: string;
    };
  } | null>(null);
  const [adminDisplayName, setAdminDisplayName] = useState('');
  const [adminMobile, setAdminMobile] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminRecoveryKey, setAdminRecoveryKey] = useState('');
  const [adminAuthView, setAdminAuthView] = useState<'login' | 'claim' | 'recover'>('login');
  const [adminStatusLoaded, setAdminStatusLoaded] = useState(false);
  const [adminNewPassword, setAdminNewPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  useEffect(() => {
    setError('');
    setInfoMsg('');
    setOtpSent(false);
    setChallengeId('');
    setOtpCode('');
    setPreviewOtp('');
    setSelectionToken('');
    setSiblingProfiles([]);
    setRecoveryMode(false);
    setAdminAuthView('login');
  }, [mode]);

  const loadBootstrapStatus = (preferredSlot: 'head_admin_1' | 'head_admin_2' = adminSlot) => {
    fetch('/api/admin/bootstrap-status')
      .then(readAuthJson)
      .then(({ data, ok }) => {
        if (!ok) throw new Error(data.error || 'Unable to load administrator status');
        setAdminStatus(data);
        setAdminStatusLoaded(true);
        const slotInfo = data?.[preferredSlot];
        if (slotInfo && !slotInfo.claimed) {
          setAdminAuthView('claim');
        } else {
          setAdminAuthView('login');
        }
      })
      .catch(() => {
        setAdminStatusLoaded(true);
      });
  };

  useEffect(() => {
    if (mode !== 'admin-login') return;
    loadBootstrapStatus(adminSlot);
  }, [mode]);

  const handleRequestOtp = async (purpose: 'register' | 'login' | 'recovery') => {
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobileNumber, purpose }),
      });
      const { ok, data: json } = await readAuthJson(res);
      if (!ok) throw new Error(json.error || 'Failed to send code');
      setChallengeId(json.challengeId);
      setOtpSent(true);
      setPreviewOtp(json.previewOtp || '');
      if (purpose === 'register' && json.hasExistingAccountOnMobile) {
        setIsSibling(true);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          mobileNumber,
          challengeId,
          otpCode,
          preferredLanguage: prefLang,
          isMinor,
          guardianName,
          guardianConsent,
          isSiblingUnderGuardian: isSibling,
          recoveryPin,
          rememberMe,
        }),
      });
      const { ok, data: json } = await readAuthJson(res);
      if (!ok) throw new Error(json.error || 'Registration failed');
      setLang(prefLang);
      setSession(json.token, { ...json.user, role: 'student' });
      onSuccess('student');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = recoveryMode ? '/api/auth/recover' : '/api/auth/login-otp';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobileNumber,
          challengeId,
          otpCode,
          rememberMe,
        }),
      });
      const { ok, data: json } = await readAuthJson(res);
      if (!ok) throw new Error(json.error || 'Verification failed');

      if (json.requiresProfileSelection) {
        setSelectionToken(json.selectionToken);
        setSiblingProfiles(json.profiles || []);
        return;
      }

      if (json.user?.preferredLanguage) {
        setLang(json.user.preferredLanguage);
      }
      setSession(json.token, { ...json.user, role: 'student' });
      onSuccess('student');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectSiblingProfile = async (studentCode: string) => {
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          selectionToken,
          studentCode,
          rememberMe,
        }),
      });
      const { ok, data: json } = await readAuthJson(res);
      if (!ok) throw new Error(json.error || 'Failed to open profile');
      if (json.user?.preferredLanguage) setLang(json.user.preferredLanguage);
      setSession(json.token, { ...json.user, role: 'student' });
      onSuccess('student');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const currentSlotStatus = adminStatus?.[adminSlot];
  const slotClaimed = currentSlotStatus ? currentSlotStatus.claimed : true;
  const isClaimView = adminAuthView === 'claim';
  const isRecoverView = adminAuthView === 'recover';

  const handleSelectAdminSlot = (nextSlot: 'head_admin_1' | 'head_admin_2') => {
    setAdminSlot(nextSlot);
    setError('');
    setInfoMsg('');
    const nextStatus = adminStatus?.[nextSlot];
    if (nextStatus && !nextStatus.claimed) {
      setAdminAuthView('claim');
    } else {
      setAdminAuthView('login');
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      if (isRecoverView) {
        const res = await fetch('/api/admin/recover-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            slot: adminSlot,
            mobileNumber: adminMobile,
            identifier: adminMobile,
            recoveryKey: adminRecoveryKey,
            newPassword: adminNewPassword,
          }),
        });
        const { ok, data: json } = await readAuthJson(res);
        if (!ok) throw new Error(json.error || 'Password recovery failed');
        setAdminAuthView('login');
        setAdminNewPassword('');
        setAdminRecoveryKey('');
        setAdminPassword('');
        setInfoMsg(t.auth.adminRecoverSuccess);
        return;
      }

      const endpoint = isClaimView ? '/api/admin/claim' : '/api/admin/login';
      const payload = isClaimView
        ? {
            slot: adminSlot,
            displayName: adminDisplayName.trim() || (adminSlot === 'head_admin_1' ? 'Head Administrator 1' : 'Head Administrator 2'),
            mobileNumber: adminMobile,
            email: adminEmail,
            password: adminPassword,
            recoveryCode: adminRecoveryKey,
            rememberMe,
          }
        : {
            slot: adminSlot,
            mobileNumber: adminMobile,
            identifier: adminMobile,
            password: adminPassword,
            rememberMe,
          };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const { ok, data: json } = await readAuthJson(res);
      if (!ok) throw new Error(json.error || 'Administrator authentication failed');
      setSession(json.token, { ...json.user, role: 'head_admin' });
      onSuccess('head_admin');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#172033] pb-16">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#142D60] hover:underline"
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
            <span>{t.nav.home}</span>
          </button>
          <div className="flex items-center gap-3">
            <LanguageSwitcher compact />
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-10">
        <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 p-5 sm:p-8 shadow-sm">
          <div className="flex items-center gap-3 pb-5 border-b border-slate-200">
            <BrandLogo src={academy.logoUrl} alt={academyName} sizeClass="w-11 h-11" />
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#B48C1D]">
                {academyName} · {academy.taglineEn || t.brandTagline}
              </p>
              <h1 className="text-lg sm:text-xl font-bold text-[#142D60]">
                {mode === 'student-register'
                  ? t.auth.registerTitle
                  : mode === 'admin-login'
                  ? isRecoverView
                    ? t.auth.adminRecoveryTitle
                    : t.auth.adminTitle
                  : recoveryMode
                  ? t.auth.recoveryTitle
                  : t.auth.loginTitle}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                {mode === 'student-register'
                  ? `${t.auth.registerSubtitle} · ${portalSubtitle}`
                  : mode === 'admin-login'
                  ? t.auth.adminSubtitle
                  : recoveryMode
                  ? t.auth.recoverySubtitle
                  : t.auth.loginSubtitle}
              </p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-700"
            >
              {error}
            </div>
          )}
          {infoMsg && (
            <div
              role="status"
              className="mt-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs sm:text-sm text-[#142D60]"
            >
              {infoMsg}
            </div>
          )}

          {/* STUDENT REGISTRATION */}
          {mode === 'student-register' && (
            <form onSubmit={handleRegisterSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="reg-fullname" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t.auth.fullName}
                </label>
                <input
                  id="reg-fullname"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#142D60] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="reg-mobile" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t.auth.mobileNumber}
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="reg-mobile"
                    type="tel"
                    required
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="03XX-XXXXXXX or +923XXXXXXXXX"
                    className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono-num focus:border-[#142D60] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={loading || !mobileNumber.trim()}
                    onClick={() => handleRequestOtp('register')}
                    className="rounded-lg border border-[#142D60] bg-blue-50 px-3.5 py-2.5 text-xs font-semibold text-[#142D60] hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {otpSent ? t.auth.resendOtp : t.auth.sendOtp}
                  </button>
                </div>
              </div>

              {previewOtp && (
                <div className="rounded-lg border border-[#D4AF37]/60 bg-amber-50/70 px-3.5 py-2.5 text-xs text-[#172033]">
                  <span>{t.auth.previewOtpNotice} </span>
                  <strong className="font-mono-num text-sm text-[#142D60]" data-testid="preview-otp">
                    {previewOtp}
                  </strong>
                </div>
              )}

              {otpSent && (
                <div>
                  <label htmlFor="reg-otp" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t.auth.otpLabel}
                  </label>
                  <input
                    id="reg-otp"
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono-num tracking-widest focus:border-[#142D60] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label htmlFor="reg-lang" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t.auth.preferredLanguage}
                </label>
                <select
                  id="reg-lang"
                  value={prefLang}
                  onChange={(e) => setPrefLang(e.target.value === 'ur' ? 'ur' : 'en')}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm bg-white focus:border-[#142D60] focus:outline-none"
                >
                  <option value="en">English</option>
                  <option value="ur">اردو (Urdu)</option>
                </select>
              </div>

              <div className="pt-1 space-y-2.5 border-t border-slate-100">
                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isMinor}
                    onChange={(e) => setIsMinor(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-[#142D60]"
                  />
                  <span>{t.auth.isMinorLabel}</span>
                </label>

                {isMinor && (
                  <div className="space-y-3 rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                    <div>
                      <label htmlFor="reg-guardian" className="block text-xs font-semibold text-slate-700 mb-1">
                        {t.auth.guardianName}
                      </label>
                      <input
                        id="reg-guardian"
                        type="text"
                        required={isMinor}
                        value={guardianName}
                        onChange={(e) => setGuardianName(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#142D60] focus:outline-none"
                      />
                    </div>
                    <label className="flex items-start gap-2 text-xs text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        required={isMinor}
                        checked={guardianConsent}
                        onChange={(e) => setGuardianConsent(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-[#142D60]"
                      />
                      <span>{t.auth.guardianConsentLabel}</span>
                    </label>
                  </div>
                )}

                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isSibling}
                    onChange={(e) => setIsSibling(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-[#142D60]"
                  />
                  <span>{t.auth.siblingLabel}</span>
                </label>
              </div>

              <div>
                <label htmlFor="reg-pin" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t.auth.recoveryPinLabel}
                </label>
                <input
                  id="reg-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={recoveryPin}
                  onChange={(e) => setRecoveryPin(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono-num focus:border-[#142D60] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading || !otpSent}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#142D60] py-3 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50 transition-colors"
              >
                <UserPlus className="w-4 h-4" />
                <span>{loading ? t.common.loading : t.auth.verifyAndRegister}</span>
              </button>

              <div className="pt-2 text-center text-xs text-slate-600">
                <button
                  type="button"
                  onClick={() => onNavigate('student-login')}
                  className="text-[#142D60] font-semibold hover:underline"
                >
                  {t.auth.alreadyRegistered}
                </button>
              </div>
            </form>
          )}

          {/* STUDENT LOGIN & RECOVERY */}
          {mode === 'student-login' && siblingProfiles.length === 0 && (
            <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="login-mobile" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t.auth.mobileNumber}
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="login-mobile"
                    type="tel"
                    required
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="03XX-XXXXXXX or +923XXXXXXXXX"
                    className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono-num focus:border-[#142D60] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={loading || !mobileNumber.trim()}
                    onClick={() => handleRequestOtp(recoveryMode ? 'recovery' : 'login')}
                    className="rounded-lg border border-[#142D60] bg-blue-50 px-3.5 py-2.5 text-xs font-semibold text-[#142D60] hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {otpSent ? t.auth.resendOtp : t.auth.sendOtp}
                  </button>
                </div>
              </div>

              {previewOtp && (
                <div className="rounded-lg border border-[#D4AF37]/60 bg-amber-50/70 px-3.5 py-2.5 text-xs text-[#172033]">
                  <span>{t.auth.previewOtpNotice} </span>
                  <strong className="font-mono-num text-sm text-[#142D60]" data-testid="preview-otp">
                    {previewOtp}
                  </strong>
                </div>
              )}

              {otpSent && (
                <div>
                  <label htmlFor="login-otp" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t.auth.otpLabel}
                  </label>
                  <input
                    id="login-otp"
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono-num tracking-widest focus:border-[#142D60] focus:outline-none"
                  />
                </div>
              )}

              {!recoveryMode && (
                <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded border-slate-300 text-[#142D60]"
                  />
                  <span>{t.auth.rememberMe}</span>
                </label>
              )}

              <button
                type="submit"
                disabled={loading || !otpSent}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#142D60] py-3 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50 transition-colors"
              >
                <Smartphone className="w-4 h-4" />
                <span>
                  {loading
                    ? t.common.loading
                    : recoveryMode
                    ? t.auth.recoverBtn
                    : t.auth.verifyAndLogin}
                </span>
              </button>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryMode((v) => !v);
                    setOtpSent(false);
                    setPreviewOtp('');
                    setError('');
                  }}
                  className="text-slate-600 hover:text-[#142D60] font-medium"
                >
                  {recoveryMode ? t.auth.backToLogin : t.auth.forgotLink}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('student-register')}
                  className="text-[#142D60] font-semibold hover:underline"
                >
                  {t.auth.newStudentLink}
                </button>
              </div>
            </form>
          )}

          {/* SIBLING PROFILE SELECTION AFTER OTP */}
          {mode === 'student-login' && siblingProfiles.length > 0 && (
            <div className="mt-6 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-[#172033]">{t.auth.selectProfileTitle}</h2>
                <p className="text-xs text-slate-500 mt-1">{t.auth.selectProfileSubtitle}</p>
              </div>
              <div className="space-y-2.5">
                {siblingProfiles.map((p) => (
                  <button
                    key={p.studentCode}
                    type="button"
                    onClick={() => handleSelectSiblingProfile(p.studentCode)}
                    className="w-full flex items-center justify-between rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-3 text-start hover:border-[#142D60] hover:bg-blue-50/40 transition-colors"
                  >
                    <span className="text-sm font-semibold text-[#172033]">{p.fullName}</span>
                    <span className="font-mono-num text-xs font-semibold text-[#142D60]">
                      {p.studentCode}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* HEAD ADMINISTRATOR PORTAL LOGIN / CLAIM / PASSWORD RECOVERY */}
          {mode === 'admin-login' && (
            <div className="mt-6 space-y-5">
              {/* Slot Switcher: Head Admin 1 vs Head Admin 2 */}
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 border border-slate-200">
                <button
                  type="button"
                  onClick={() => handleSelectAdminSlot('head_admin_1')}
                  className={`rounded-lg py-2 px-3 text-xs font-semibold transition-colors ${
                    adminSlot === 'head_admin_1'
                      ? 'bg-white text-[#142D60] shadow-sm'
                      : 'text-slate-600 hover:text-[#172033]'
                  }`}
                >
                  {t.auth.adminSlot1}
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectAdminSlot('head_admin_2')}
                  className={`rounded-lg py-2 px-3 text-xs font-semibold transition-colors ${
                    adminSlot === 'head_admin_2'
                      ? 'bg-white text-[#142D60] shadow-sm'
                      : 'text-slate-600 hover:text-[#172033]'
                  }`}
                >
                  {t.auth.adminSlot2}
                </button>
              </div>

              {/* Action Mode Toggle: Sign In vs First-Time Setup (when slot unclaimed) */}
              {!isRecoverView && !slotClaimed && (
                <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 border border-slate-200">
                  <button
                    type="button"
                    data-testid="admin-tab-login"
                    onClick={() => {
                      setAdminAuthView('login');
                      setError('');
                    }}
                    className={`rounded-lg py-2 px-3 text-xs font-semibold ${
                      adminAuthView === 'login'
                        ? 'bg-[#142D60] text-white shadow-sm'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    {t.auth.adminSignInTab}
                  </button>
                  <button
                    type="button"
                    data-testid="admin-tab-claim"
                    onClick={() => {
                      setAdminAuthView('claim');
                      setError('');
                    }}
                    className={`rounded-lg py-2 px-3 text-xs font-semibold ${
                      adminAuthView === 'claim'
                        ? 'bg-[#142D60] text-white shadow-sm'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    {t.auth.adminSetupTab}
                  </button>
                </div>
              )}

              {adminStatusLoaded && isClaimView && (
                <div className="rounded-xl border border-[#D4AF37]/60 bg-amber-50/60 p-4 text-xs text-slate-700 leading-relaxed">
                  <p className="font-semibold text-[#142D60]">{t.auth.adminClaimTitle}</p>
                  <p className="mt-1">{t.auth.adminClaimSubtitle}</p>
                </div>
              )}

              {adminStatusLoaded && adminAuthView === 'login' && !slotClaimed && (
                <div className="rounded-xl border border-[#D4AF37]/60 bg-amber-50/60 p-3.5 text-xs text-slate-700 leading-relaxed flex flex-col gap-2">
                  <p>{t.auth.adminUnclaimedSignInHint}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setAdminAuthView('claim');
                      setError('');
                    }}
                    className="self-start text-xs font-bold text-[#142D60] underline"
                  >
                    {t.auth.adminSetupTab} →
                  </button>
                </div>
              )}

              {slotClaimed && currentSlotStatus && (
                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#142D60]">
                    {currentSlotStatus.displayName}
                  </span>
                  <span className="font-mono-num text-[11px] text-slate-500">
                    {currentSlotStatus.hasMobile
                      ? currentSlotStatus.maskedMobile
                      : lang === 'ur'
                      ? 'ای میل کے ذریعے فعال — اکاؤنٹ ترتیبات میں موبائل نمبر شامل کریں'
                      : 'Email login active — add mobile in Account Settings'}
                  </span>
                </div>
              )}

              <form onSubmit={handleAdminSubmit} className="space-y-4">
                {isClaimView ? (
                  <>
                    <div>
                      <label htmlFor="adm-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {t.auth.adminDisplayName}
                      </label>
                      <input
                        id="adm-name"
                        type="text"
                        required
                        value={adminDisplayName}
                        onChange={(e) => setAdminDisplayName(e.target.value)}
                        placeholder={adminSlot === 'head_admin_1' ? 'Head Administrator 1' : 'Head Administrator 2'}
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#142D60] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label htmlFor="adm-mobile" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {t.auth.adminMobile}
                      </label>
                      <input
                        id="adm-mobile"
                        type="tel"
                        inputMode="tel"
                        required
                        value={adminMobile}
                        onChange={(e) => setAdminMobile(e.target.value)}
                        placeholder="03XX-XXXXXXX or +923XXXXXXXXX"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono-num focus:border-[#142D60] focus:outline-none"
                      />
                      <p className="text-[11px] text-slate-500 mt-1">{t.auth.adminMobileHint}</p>
                    </div>

                    <div>
                      <label htmlFor="adm-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {t.auth.adminPassword}
                      </label>
                      <input
                        id="adm-password"
                        type="password"
                        required
                        minLength={8}
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#142D60] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label htmlFor="adm-recovery" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {t.auth.adminRecoveryKeyLabel}
                      </label>
                      <input
                        id="adm-recovery"
                        type="password"
                        required
                        minLength={6}
                        value={adminRecoveryKey}
                        onChange={(e) => setAdminRecoveryKey(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono-num focus:border-[#142D60] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label htmlFor="adm-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {t.auth.adminEmail}
                      </label>
                      <input
                        id="adm-email"
                        type="email"
                        value={adminEmail}
                        onChange={(e) => setAdminEmail(e.target.value)}
                        placeholder="optional@miracademy.pk"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#142D60] focus:outline-none"
                      />
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="rounded border-slate-300 text-[#142D60]"
                      />
                      <span>{t.auth.rememberMe}</span>
                    </label>
                  </>
                ) : isRecoverView ? (
                  <>
                    <div>
                      <label htmlFor="adm-rec-id" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {t.auth.adminMobileOrEmail}
                      </label>
                      <input
                        id="adm-rec-id"
                        type="tel"
                        inputMode="tel"
                        required
                        value={adminMobile}
                        onChange={(e) => setAdminMobile(e.target.value)}
                        placeholder="03XX-XXXXXXX or +923XXXXXXXXX"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono-num focus:border-[#142D60] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="adm-rec-key" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {t.auth.adminRecoveryKey}
                      </label>
                      <input
                        id="adm-rec-key"
                        type="password"
                        required
                        value={adminRecoveryKey}
                        onChange={(e) => setAdminRecoveryKey(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#142D60] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="adm-rec-newpass" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {t.auth.adminNewPassword}
                      </label>
                      <input
                        id="adm-rec-newpass"
                        type="password"
                        required
                        minLength={8}
                        value={adminNewPassword}
                        onChange={(e) => setAdminNewPassword(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#142D60] focus:outline-none"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label htmlFor="adm-identifier" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {t.auth.adminMobileOrEmail}
                      </label>
                      <input
                        id="adm-identifier"
                        type="tel"
                        inputMode="tel"
                        required
                        value={adminMobile}
                        onChange={(e) => setAdminMobile(e.target.value)}
                        placeholder="03XX-XXXXXXX or +923XXXXXXXXX"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-mono-num focus:border-[#142D60] focus:outline-none"
                      />
                      <p className="text-[11px] text-slate-500 mt-1">{t.auth.adminMobileHint}</p>
                    </div>

                    <div>
                      <label htmlFor="adm-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {t.auth.adminPassword}
                      </label>
                      <input
                        id="adm-password"
                        type="password"
                        required
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#142D60] focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={rememberMe}
                          onChange={(e) => setRememberMe(e.target.checked)}
                          className="rounded border-slate-300 text-[#142D60]"
                        />
                        <span>{t.auth.rememberMe}</span>
                      </label>
                      {!currentSlotStatus?.configuredViaEnv && (
                        <button
                          type="button"
                          onClick={() => {
                            setAdminAuthView('recover');
                            setError('');
                            setInfoMsg('');
                          }}
                          className="text-xs font-medium text-[#2563EB] hover:underline"
                        >
                          {t.auth.adminForgotPassword}
                        </button>
                      )}
                    </div>
                  </>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#142D60] py-3 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50 transition-colors"
                >
                  {isClaimView ? (
                    <ShieldCheck className="w-4 h-4" />
                  ) : isRecoverView ? (
                    <RotateCcw className="w-4 h-4" />
                  ) : (
                    <KeyRound className="w-4 h-4" />
                  )}
                  <span>
                    {loading
                      ? t.common.loading
                      : isClaimView
                      ? t.auth.adminClaimBtn
                      : isRecoverView
                      ? t.auth.adminRecoverBtn
                      : t.auth.adminSignInBtn}
                  </span>
                </button>

                {isRecoverView && (
                  <button
                    type="button"
                    onClick={() => {
                      setAdminAuthView(slotClaimed ? 'login' : 'claim');
                      setError('');
                    }}
                    className="w-full text-center text-xs font-medium text-slate-600 hover:text-[#142D60]"
                  >
                    {t.auth.backToLogin}
                  </button>
                )}
              </form>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

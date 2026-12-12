import React, { useState } from 'react';
import { CheckCircle2, Circle, Lock, MessageCircle, Minus, XCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { STATUS_LABELS } from '../lib/i18n';
import { toWhatsAppDigits, type AttendanceStatus } from '../utils/salahLogic';

export const LanguageSwitcher: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { lang, setLang } = useApp();
  return (
    <div
      className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 shrink-0"
      role="group"
      aria-label="Language switcher"
    >
      <button
        type="button"
        onClick={() => setLang('en')}
        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
          lang === 'en'
            ? 'bg-white text-[#142D60] shadow-sm'
            : 'text-slate-600 hover:text-[#172033]'
        }`}
      >
        {compact ? 'EN' : 'English'}
      </button>
      <button
        type="button"
        onClick={() => setLang('ur')}
        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
          lang === 'ur'
            ? 'bg-white text-[#142D60] shadow-sm'
            : 'text-slate-600 hover:text-[#172033]'
        }`}
      >
        اردو
      </button>
    </div>
  );
};

export const BrandLogo: React.FC<{
  src?: string;
  alt?: string;
  sizeClass?: string;
}> = ({
  src = '/src/assets/images/mir_academy_crest_1796441273046.jpg',
  alt = 'MIR ACADEMY emblem',
  sizeClass = 'w-9 h-9',
}) => {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`${sizeClass} rounded-lg bg-[#142D60] flex items-center justify-center shrink-0 border border-[#D4AF37]/60`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 32 32" className="w-5 h-5 text-[#D4AF37]" fill="none">
          <path
            d="M16 4L19 13L28 16L19 19L16 28L13 19L4 16L13 13Z"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} rounded-lg object-cover border border-[#D4AF37]/40 bg-white shrink-0`}
    />
  );
};

export const CircularProgressRing: React.FC<{
  percentage: number | null;
  size?: number;
  strokeWidth?: number;
  label?: string;
  sublabel?: string;
}> = ({ percentage, size = 148, strokeWidth = 11, label, sublabel }) => {
  const { t } = useApp();
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = percentage === null ? 0 : Math.max(0, Math.min(100, percentage));
  const strokeDashoffset = circumference - (pct / 100) * circumference;

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="transparent"
            stroke="#E2E8F0"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="transparent"
            stroke={percentage === null ? '#CBD5E1' : '#142D60'}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            className="transition-all duration-300"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
          <span className="text-2xl font-bold text-[#142D60] tabular-nums">
            {percentage === null ? t.common.na : `${percentage}%`}
          </span>
          {label && <span className="text-xs text-slate-500 mt-0.5">{label}</span>}
        </div>
      </div>
      {sublabel && <span className="mt-2 text-xs font-medium text-slate-600">{sublabel}</span>}
    </div>
  );
};

export const StatusIndicator: React.FC<{
  status: AttendanceStatus | 'future';
  compact?: boolean;
}> = ({ status, compact = false }) => {
  const { lang } = useApp();
  const label = STATUS_LABELS[lang][status];

  const iconMap: Record<AttendanceStatus | 'future', React.ReactNode> = {
    performed: <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" aria-hidden="true" />,
    missed: <XCircle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />,
    not_recorded: <Circle className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />,
    not_applicable: <Minus className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />,
    future: <Lock className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />,
  };

  const textColorMap: Record<AttendanceStatus | 'future', string> = {
    performed: 'text-[#142D60]',
    missed: 'text-amber-700',
    not_recorded: 'text-slate-500',
    not_applicable: 'text-slate-600',
    future: 'text-slate-400',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium ${textColorMap[status]}`}
      title={label}
    >
      {iconMap[status]}
      {!compact && <span className="whitespace-nowrap">{label}</span>}
    </span>
  );
};

export function buildWhatsAppHref(rawNumber: string, prefillText: string): string {
  const digits = toWhatsAppDigits(rawNumber) || '923494977739';
  return `https://wa.me/${digits}?text=${encodeURIComponent(prefillText)}`;
}

export const WhatsAppSupportButton: React.FC<{
  secondary?: boolean;
  className?: string;
}> = ({ secondary = false, className = '' }) => {
  const { t, academy } = useApp();
  const targetNumber = secondary ? academy.whatsappSecondary : academy.whatsappPrimary;
  const href = buildWhatsAppHref(targetNumber, t.homeSections.whatsappPrefill);
  const label = secondary ? t.homeSections.whatsappSecondaryBtn : t.homeSections.whatsappBtn;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-testid={secondary ? 'whatsapp-secondary-btn' : 'whatsapp-primary-btn'}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
        secondary
          ? 'border border-[#16A34A]/40 bg-white text-[#15803D] hover:bg-green-50'
          : 'bg-[#16A34A] text-white hover:bg-[#15803D] shadow-sm'
      } ${className}`}
    >
      <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </a>
  );
};

export const FloatingWhatsAppButton: React.FC<{ hasMobileBottomNav?: boolean }> = ({
  hasMobileBottomNav = false,
}) => {
  const { t, academy } = useApp();
  const href = buildWhatsAppHref(academy.whatsappPrimary, t.homeSections.whatsappPrefill);

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t.homeSections.whatsappBtn}
      title={t.homeSections.whatsappBtn}
      data-testid="floating-whatsapp-btn"
      className={`no-print fixed ${
        hasMobileBottomNav ? 'bottom-[68px] lg:bottom-4' : 'bottom-4'
      } end-4 z-40 inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#16A34A] text-white shadow-lg ring-2 ring-white hover:bg-[#15803D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#142D60] transition-transform hover:scale-105`}
    >
      <MessageCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
      <span className="sr-only">{t.homeSections.whatsappBtn}</span>
    </a>
  );
};

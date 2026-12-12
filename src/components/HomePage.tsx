import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  MapPin,
  Menu,
  Phone,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PWAInstallButton } from './PWAInstallButton';
import { BrandLogo, LanguageSwitcher, WhatsAppSupportButton } from './SharedUI';

export type PublicRoute =
  | 'home'
  | 'student-login'
  | 'student-register'
  | 'admin-login'
  | 'privacy';

interface HomePageProps {
  onNavigate: (route: PublicRoute) => void;
}

function toTelHref(phone: string): string {
  const digits = phone.replace(/[^0-9+]/g, '');
  if (digits.startsWith('03') && digits.length === 11) {
    return `tel:+92${digits.slice(1)}`;
  }
  return `tel:${digits}`;
}

export const HomePage: React.FC<HomePageProps> = ({ onNavigate }) => {
  const { lang, t, academy } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const academyTitle = academy.academyNameEn || t.brandName;
  const tagline = academy.taglineEn || t.brandTagline;
  const portalSubtitle = lang === 'ur' ? academy.subtitleUr || t.urduSubtitle : academy.subtitleEn || t.portalSubtitle;

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#172033]">
      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3 md:gap-6">
          {/* Zone 1: Brand Wordmark + Emblem */}
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center gap-2.5 text-start whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#142D60] rounded-lg"
          >
            <BrandLogo src={academy.logoUrl} alt={academyTitle} sizeClass="w-9 h-9" />
            <div className="leading-tight">
              <span className="block text-sm sm:text-base font-bold tracking-tight text-[#142D60] whitespace-nowrap">
                {academyTitle}
              </span>
              <span className="hidden sm:block text-[11px] font-medium text-[#D4AF37]">
                {tagline}
              </span>
            </div>
          </button>

          {/* Zone 2: Clean single-line nav links */}
          <nav className="hidden lg:flex items-center gap-5 text-sm font-medium text-slate-600">
            <a
              href="#how-it-works"
              className="hover:text-[#142D60] transition-colors whitespace-nowrap shrink-0"
            >
              {t.nav.howItWorks}
            </a>
            <a
              href="#benefits"
              className="hover:text-[#142D60] transition-colors whitespace-nowrap shrink-0"
            >
              {t.nav.benefits}
            </a>
            <a
              href="#contact"
              className="hover:text-[#142D60] transition-colors whitespace-nowrap shrink-0"
            >
              {t.nav.contact}
            </a>
            <button
              type="button"
              onClick={() => onNavigate('privacy')}
              className="hover:text-[#142D60] transition-colors whitespace-nowrap shrink-0"
            >
              {t.nav.privacy}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('student-login')}
              className="hover:text-[#142D60] transition-colors whitespace-nowrap shrink-0"
            >
              {t.nav.studentLogin}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('admin-login')}
              className="hover:text-[#142D60] transition-colors whitespace-nowrap shrink-0"
            >
              {t.nav.adminLogin}
            </button>
          </nav>

          {/* Zone 3: Language Switcher + Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            <LanguageSwitcher compact />
            <button
              type="button"
              onClick={() => onNavigate('student-register')}
              className="hidden sm:inline-flex items-center justify-center rounded-lg bg-[#142D60] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0"
            >
              {t.nav.studentRegister}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-2">
            <a
              href="#how-it-works"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm font-medium text-slate-700"
            >
              {t.nav.howItWorks}
            </a>
            <a
              href="#benefits"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm font-medium text-slate-700"
            >
              {t.nav.benefits}
            </a>
            <a
              href="#contact"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm font-medium text-slate-700"
            >
              {t.nav.contact}
            </a>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigate('privacy');
              }}
              className="block w-full text-start py-2 text-sm font-medium text-slate-700"
            >
              {t.nav.privacy}
            </button>
            <div className="pt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate('student-login');
                }}
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-xs font-semibold text-[#172033]"
              >
                {t.nav.studentLogin}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate('student-register');
                }}
                className="flex-1 rounded-lg bg-[#142D60] px-3 py-2.5 text-xs font-semibold text-white"
              >
                {t.nav.studentRegister}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate('admin-login');
                }}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-[#142D60]"
              >
                {t.nav.adminLogin}
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="islamic-lattice-bg border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20">
            <div className="max-w-3xl">
              <div className="mb-3">
                <p className="text-xs sm:text-sm font-bold uppercase tracking-wider text-[#B48C1D]">
                  {tagline}
                </p>
                <p className="text-xs sm:text-sm font-semibold text-[#2563EB] mt-0.5">
                  {portalSubtitle}
                </p>
              </div>

              <h1
                className="font-bold text-[#142D60] tracking-tight leading-tight"
                style={{ fontSize: 'clamp(2.25rem, 4.8vw, 3.75rem)', textWrap: 'balance' }}
              >
                {academyTitle}
              </h1>

              <p className="mt-3 text-xl sm:text-2xl font-bold text-[#172033]">
                {t.hero.heading}
              </p>
              <p className="mt-2 text-base sm:text-lg font-semibold text-[#1E40AF]">
                {t.hero.subHeading}
              </p>
              <p className="mt-4 text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
                {t.hero.description}
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('student-register')}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#142D60] px-5 sm:px-6 py-3 text-sm font-semibold text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap"
                >
                  <span>{t.hero.ctaPrimary}</span>
                  <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('student-login')}
                  className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-[#172033] hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  {t.hero.ctaSecondary}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('admin-login')}
                  className="inline-flex items-center justify-center rounded-lg border border-[#142D60]/25 bg-white px-4 py-3 text-sm font-semibold text-[#142D60] hover:bg-blue-50 transition-colors whitespace-nowrap"
                >
                  {t.hero.ctaAdmin}
                </button>
                <WhatsAppSupportButton />
                <PWAInstallButton />
              </div>
            </div>

            {/* Full-width 4-column Program Metrics Strip */}
            <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-4 bg-white rounded-xl border border-slate-200 p-5 sm:p-6 shadow-sm">
              <div>
                <p className="text-xs text-slate-500">{t.hero.stat1Label}</p>
                <p className="mt-1 text-xl font-bold text-[#142D60] tabular-nums">{t.hero.stat1Value}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{t.hero.stat2Label}</p>
                <p className="mt-1 text-xl font-bold text-[#142D60] tabular-nums">{t.hero.stat2Value}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{t.hero.stat3Label}</p>
                <p className="mt-1 text-xl font-bold text-[#142D60] tabular-nums">{t.hero.stat3Value}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{t.hero.stat4Label}</p>
                <p className="mt-1 text-xl font-bold text-[#142D60] tabular-nums">{t.hero.stat4Value}</p>
              </div>
            </div>
          </div>
        </section>

        {/* Introduction & How It Works */}
        <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
                <span className="inline-block text-xs font-bold uppercase tracking-wider text-[#B48C1D]">
                  {academyTitle} · {tagline}
                </span>
                <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-[#142D60]">
                  {t.homeSections.introTitle}
                </h2>
                <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
                  {t.homeSections.introText}
                </p>
              </div>
            </div>
            <div className="lg:col-span-7">
              <h3 className="text-lg font-semibold text-[#142D60]">
                {t.homeSections.howTitle}
              </h3>
              <div className="mt-4 divide-y divide-slate-200 border-t border-b border-slate-200">
                {t.homeSections.steps.map((step) => (
                  <div key={step.num} className="py-4 flex items-start gap-4">
                    <span className="font-mono-num text-sm font-bold text-[#D4AF37] pt-0.5 shrink-0">
                      {step.num}
                    </span>
                    <div>
                      <h4 className="text-base font-semibold text-[#172033]">{step.title}</h4>
                      <p className="mt-1 text-sm text-slate-600 leading-relaxed">{step.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Program Benefits */}
        <section id="benefits" className="bg-white border-t border-b border-slate-200 py-14 sm:py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <h2 className="text-2xl sm:text-3xl font-bold text-[#172033]">
                {t.homeSections.benefitsTitle}
              </h2>
            </div>

            <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6">
              {t.homeSections.benefits.map((b, i) => (
                <div key={i} className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-6">
                  <div className="flex items-center gap-2.5 text-[#142D60]">
                    <Check className="w-5 h-5 text-[#2563EB] shrink-0" />
                    <h3 className="text-base font-semibold text-[#172033]">{b.title}</h3>
                  </div>
                  <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">{b.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Official Contact & Student Support Section */}
        <section id="contact" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 lg:p-10 shadow-sm">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8">
              <div className="space-y-4 max-w-2xl">
                <div className="flex items-center gap-3">
                  <BrandLogo src={academy.logoUrl} alt={academyTitle} sizeClass="w-10 h-10" />
                  <div>
                    <h2 className="text-xl sm:text-2xl font-bold text-[#142D60]">
                      {academyTitle} — {t.homeSections.contactTitle}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                      {t.homeSections.contactSubtitle}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#142D60]">
                      <Phone className="w-4 h-4 text-[#2563EB]" />
                      <span>{t.homeSections.phoneLabel}</span>
                    </div>
                    <div className="flex flex-col gap-1.5 text-sm font-semibold font-mono-num">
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
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#142D60]">
                      <MapPin className="w-4 h-4 text-[#D4AF37]" />
                      <span>{t.homeSections.addressLabel}</span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                      {academy.address}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row lg:flex-col gap-3 shrink-0">
                <WhatsAppSupportButton />
                <WhatsAppSupportButton secondary />
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Clean Footer */}
      <footer className="bg-[#142D60] text-white border-t border-[#D4AF37]/30 pb-16 sm:pb-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-start gap-3">
              <BrandLogo src={academy.logoUrl} alt={academyTitle} sizeClass="w-10 h-10" />
              <div>
                <p className="text-base font-bold text-white">
                  {academyTitle} · <span className="text-[#D4AF37]">{tagline}</span>
                </p>
                <p className="text-xs text-blue-100 mt-0.5">{portalSubtitle}</p>
                <p className="text-xs text-slate-300 mt-1.5">{academy.address}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-4 text-xs font-mono-num">
                  <a href={toTelHref(academy.phone1)} className="text-[#D4AF37] hover:underline">
                    {academy.phone1}
                  </a>
                  <a href={toTelHref(academy.phone2)} className="text-[#D4AF37] hover:underline">
                    {academy.phone2}
                  </a>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-blue-100">
              <button
                type="button"
                onClick={() => onNavigate('student-register')}
                className="hover:text-white"
              >
                {t.nav.studentRegister}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('student-login')}
                className="hover:text-white"
              >
                {t.nav.studentLogin}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('admin-login')}
                className="hover:text-white"
              >
                {t.nav.adminLogin}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('privacy')}
                className="hover:text-white inline-flex items-center gap-1"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>{t.nav.privacy}</span>
              </button>
            </div>
          </div>

          <div className="pt-5 border-t border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-blue-200">
            <span>{t.homeSections.footerNote}</span>
            <span>
              © 2026 {academyTitle} · {t.homeSections.copyright}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
};

import React from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandLogo, LanguageSwitcher } from './SharedUI';

export const PrivacyPolicyPage: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { lang, t, academy } = useApp();
  const isUr = lang === 'ur';
  const academyName = academy.academyNameEn || 'MIR ACADEMY';

  const sections = isUr
    ? [
        {
          title: '1. مکمل رازداری اور نجی رسائی',
          body: 'MIR ACADEMY میں طلبہ کی نماز حاضری اور ذاتی معلومات مکمل طور پر خفیہ رکھی جاتی ہیں۔ کوئی عوامی لیڈر بورڈ یا درجہ بندی نہیں بنائی جاتی۔ ہر طالب علم صرف اپنا ریکارڈ دیکھ سکتا ہے، اور صرف دو مجاز ہیڈ ایڈمنسٹریٹرز تعلیمی و تربیتی جائزے کے لیے رپورٹس دیکھ سکتے ہیں۔',
        },
        {
          title: '2. کم عمر طلبہ اور والدین کی اجازت',
          body: 'کم عمر طلبہ کا اندراج والدین یا قانونی سرپرست کی صریح اجازت سے کیا جاتا ہے۔ سرپرست اپنے ایک ہی موبائل نمبر پر ایک سے زائد بچوں (بہن بھائیوں) کو الگ الگ اسٹوڈنٹ آئی ڈی کے ساتھ رجسٹر کر سکتے ہیں۔',
        },
        {
          title: '3. موبائل نمبر اور ذاتی معلومات کا تحفظ',
          body: 'طلبہ کے موبائل نمبرز انتظامی فہرستوں میں خفیہ (ماسک) رکھے جاتے ہیں اور صرف محفوظ OTP تصدیق اور اکاؤنٹ ریکوری کے لیے استعمال ہوتے ہیں۔',
        },
        {
          title: '4. "لاگو نہیں" (Not Applicable) کی پرائیویسی',
          body: 'جب کوئی طالب علم کسی عذر کی بنا پر "لاگو نہیں" منتخب کرتا ہے تو اس سے کسی قسم کی ذاتی وجہ بیان کرنے کا تقاضا نہیں کیا جاتا۔',
        },
        {
          title: '5. ڈیٹا برقرار رکھنے اور حذف کرنے کا اختیار',
          body: 'سابقہ پروگرام ریکارڈ اکیڈمی کی پالیسی کے مطابق محفوظ رکھے جاتے ہیں۔ طلبہ یا والدین اپنی پروفائل ترتیبات سے کسی بھی وقت اپنا اکاؤنٹ اور ذاتی ڈیٹا مستقل طور پر حذف کر سکتے ہیں۔',
        },
      ]
    : [
        {
          title: '1. Strict Privacy & Private Access Only',
          body: 'Student Salah attendance and personal profiles at MIR ACADEMY are strictly private. This platform never publishes public leaderboards or religious rankings. Students can access only their own records, and only the two authorized Head Administrators have academy-wide reporting access.',
        },
        {
          title: '2. Children & Guardian Consent',
          body: 'Younger students enroll with explicit parent or guardian consent. Guardians may register multiple siblings under a single verified mobile number, with each child receiving an independent Student ID.',
        },
        {
          title: '3. Protection of Mobile Numbers & PII',
          body: 'Student mobile numbers are masked across administrative tables and are used exclusively for secure OTP authentication and account recovery.',
        },
        {
          title: '4. Dignity & "Not Applicable" Privacy',
          body: 'Students are never asked to disclose private or personal reasons when marking any prayer slot as Not Applicable. Those slots are fairly excluded from percentage calculations.',
        },
        {
          title: '5. Data Retention & Account Deletion',
          body: 'Historical 30-day program records are preserved according to the academy retention schedule. Students and guardians may permanently delete their student account and records at any time from Profile Settings.',
        },
      ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#172033] pb-16">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#142D60] hover:underline"
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
            <span>{t.nav.home}</span>
          </button>
          <LanguageSwitcher />
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-10">
          <div className="flex items-center gap-3 pb-6 border-b border-slate-200">
            <BrandLogo src={academy.logoUrl} alt={academyName} sizeClass="w-11 h-11" />
            <div>
              <div className="flex items-center gap-2 text-[#142D60]">
                <ShieldCheck className="w-5 h-5 text-[#2563EB]" />
                <h1 className="text-2xl font-bold text-[#172033]">{t.nav.privacy}</h1>
              </div>
              <p className="text-sm text-slate-500 mt-0.5">
                {academyName} · {t.brandTagline} · {isUr ? academy.subtitleUr : academy.subtitleEn}
              </p>
            </div>
          </div>

          <div className="mt-6 space-y-6">
            {sections.map((s) => (
              <section key={s.title}>
                <h2 className="text-lg font-semibold text-[#142D60]">{s.title}</h2>
                <p className="mt-2 text-sm sm:text-base text-slate-600 leading-relaxed">{s.body}</p>
              </section>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
};

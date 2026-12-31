import React, { Component, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { AdminPortal } from './components/AdminPortal';
import { AuthPages } from './components/AuthPages';
import { HomePage, type PublicRoute } from './components/HomePage';
import { PrivacyPolicyPage } from './components/PrivacyPolicyPage';
import { OfflineBanner } from './components/PWAInstallButton';
import { FloatingWhatsAppButton } from './components/SharedUI';
import { StudentPortal } from './components/StudentPortal';

class AppErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-6">
          <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white p-6 text-center space-y-3">
            <h1 className="text-lg font-bold text-[#172033]">Something went wrong</h1>
            <p className="text-xs text-slate-600">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-[#142D60] px-4 py-2 text-xs font-semibold text-white"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const AppRouter: React.FC = () => {
  const { user, authLoading, t } = useApp();
  const [route, setRoute] = useState<PublicRoute>('home');

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-sm text-slate-600">
        {t.common.loading}
      </div>
    );
  }

  if (user?.role === 'student') {
    return (
      <>
        <StudentPortal />
        <FloatingWhatsAppButton hasMobileBottomNav />
      </>
    );
  }

  if (user?.role === 'head_admin') {
    return (
      <>
        <AdminPortal />
        <FloatingWhatsAppButton />
      </>
    );
  }

  if (route === 'privacy') {
    return (
      <>
        <PrivacyPolicyPage onBack={() => setRoute('home')} />
        <FloatingWhatsAppButton />
      </>
    );
  }

  if (route === 'student-login' || route === 'student-register' || route === 'admin-login') {
    return (
      <>
        <AuthPages
          mode={route}
          onNavigate={setRoute}
          onSuccess={() => {
            setRoute('home');
          }}
        />
        <FloatingWhatsAppButton />
      </>
    );
  }

  return (
    <>
      <HomePage onNavigate={setRoute} />
      <FloatingWhatsAppButton />
    </>
  );
};

export default function App() {
  return (
    <AppErrorBoundary>
      <AppProvider>
        <AppRouter />
        <OfflineBanner />
      </AppProvider>
    </AppErrorBoundary>
  );
}

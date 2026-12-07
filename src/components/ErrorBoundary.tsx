import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
  isPermissionError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
    isPermissionError: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    let message = error.message || 'Terjadi kesalahan sistem yang tidak terduga.';
    let isPermission = false;

    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed.error === 'string' && parsed.operationType) {
        isPermission = parsed.error.toLowerCase().includes('permission') || parsed.error.toLowerCase().includes('insufficient');
        message = isPermission
          ? `Akses ditolak pada operasi ${parsed.operationType} (${parsed.path || 'koleksi'}). Pastikan peran akun Anda memiliki izin yang sesuai.`
          : parsed.error;
      }
    } catch {
      isPermission = message.toLowerCase().includes('permission');
    }

    return {
      hasError: true,
      errorMessage: message,
      isPermissionError: isPermission,
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error in ErrorBoundary:', error, errorInfo);
  }

  private handleReset = () => {
    this.setState({
      hasError: false,
      errorMessage: '',
      isPermissionError: false,
    });
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF7F4] text-stone-900 dark:bg-[#0B0909] dark:text-stone-100 flex items-center justify-center p-6">
          <div className="w-full max-w-lg bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden">
            <div className="h-0.5 bg-gradient-to-r from-red-700 via-amber-400 to-red-700" />
            <div className="p-8 flex items-start gap-4">
              <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-200 text-red-700 dark:bg-red-950/70 dark:border-red-800/70 dark:text-red-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="text-lg font-bold text-stone-900 dark:text-stone-100">
                  {this.state.isPermissionError ? 'Akses Dibatasi' : 'Terjadi Gangguan Aplikasi'}
                </h1>
                <p className="mt-2 text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                  {this.state.errorMessage}
                </p>
                <div className="mt-6 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={this.handleReset}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Muat Ulang Halaman
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

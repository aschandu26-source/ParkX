import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('PARKX ErrorBoundary caught error:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let displayMessage = this.state.message;
    try {
      const parsed = JSON.parse(this.state.message) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed && parsed.error) {
        displayMessage = `${parsed.error}${parsed.path ? ` (${parsed.operationType} ${parsed.path})` : ''}`;
      }
    } catch {
      // Plain error message
    }

    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#07080B] p-6 text-white">
        <div className="w-full max-w-md rounded-2xl border border-rose-500/35 bg-[#0D1119] p-6 shadow-2xl">
          <div className="flex items-center gap-2.5 text-rose-400">
            <AlertTriangle className="h-5 w-5" />
            <h1 className="text-sm font-semibold uppercase tracking-wider">
              PARKX Infotainment Notice
            </h1>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-white/75">
            {displayMessage}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2F80FF] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#3B82F6]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reload PARKX Display
          </button>
        </div>
      </div>
    );
  }
}

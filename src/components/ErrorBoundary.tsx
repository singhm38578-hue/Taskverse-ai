import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { recordClientError } from '../lib/monitoring';

interface ErrorBoundaryState {
  hasError: boolean;
  errorRef: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorRef: '' };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    const errorRef = `TV-${Date.now().toString(36).toUpperCase()}`;
    return { hasError: true, errorRef };
  }

  componentDidCatch(error: Error): void {
    recordClientError('react_boundary', error);
  }

  private handleReload = () => {
    window.location.hash = '#landing';
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-slate-900 dark:bg-[#070B16] dark:text-slate-100 px-6">
          <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-[#1E2942] bg-white dark:bg-[#0F1629] p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-xl font-semibold">Something went wrong</h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              TASKVERSE AI encountered an unexpected display error. Your workspace data was not
              deleted. Reference ID:{' '}
              <span className="font-mono text-xs">{this.state.errorRef}</span>
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-violet-500 transition-colors cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

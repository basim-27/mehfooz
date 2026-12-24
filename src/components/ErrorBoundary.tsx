import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Check, Copy, RefreshCw, Trash2 } from 'lucide-react';
import { safeClearAppStorage } from '../lib/storage';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface CapturedError {
  source: 'react' | 'window.error' | 'unhandledrejection';
  message: string;
  stack?: string;
  timestamp: string;
}

interface ErrorBoundaryState {
  error: CapturedError | null;
  copied: boolean;
  resetDone: boolean;
}

function formatErrorDetails(err: CapturedError): string {
  const lines = [
    `Mehfooz Recovery Report`,
    `Source: ${err.source}`,
    `Time: ${err.timestamp}`,
    `Message: ${err.message}`,
  ];
  if (err.stack) {
    lines.push('', 'Stack:', err.stack);
  }
  return lines.join('\n');
}

function shouldIgnoreWindowError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('resizeobserver loop') ||
    lower.includes('script error.') ||
    lower.includes('non-error promise rejection captured')
  );
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    error: null,
    copied: false,
    resetDone: false,
  };

  private handleWindowError = (event: ErrorEvent) => {
    const message = event.error instanceof Error
      ? event.error.message
      : event.message || 'Unknown runtime error';

    if (shouldIgnoreWindowError(message)) {
      return;
    }

    // Ignore resource loading errors (e.g., failed third-party map tiles or favicons)
    if (!event.error && event.target && event.target !== window) {
      return;
    }

    const stack = event.error instanceof Error ? event.error.stack : undefined;
    this.setState({
      error: {
        source: 'window.error',
        message,
        stack,
        timestamp: new Date().toISOString(),
      },
      copied: false,
      resetDone: false,
    });
  };

  private handleUnhandledRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const message =
      reason instanceof Error
        ? reason.message
        : typeof reason === 'string'
          ? reason
          : 'Unhandled promise rejection';

    if (shouldIgnoreWindowError(message)) {
      return;
    }

    const stack = reason instanceof Error ? reason.stack : undefined;
    this.setState({
      error: {
        source: 'unhandledrejection',
        message,
        stack,
        timestamp: new Date().toISOString(),
      },
      copied: false,
      resetDone: false,
    });
  };

  public static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      error: {
        source: 'react',
        message: error?.message || 'Unexpected rendering error',
        stack: error?.stack,
        timestamp: new Date().toISOString(),
      },
      copied: false,
      resetDone: false,
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    this.setState({
      error: {
        source: 'react',
        message: error?.message || 'Unexpected rendering error',
        stack: [error?.stack, info?.componentStack].filter(Boolean).join('\n'),
        timestamp: new Date().toISOString(),
      },
    });
  }

  public componentDidMount(): void {
    if (typeof window !== 'undefined') {
      window.addEventListener('error', this.handleWindowError);
      window.addEventListener('unhandledrejection', this.handleUnhandledRejection);
    }
  }

  public componentWillUnmount(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('error', this.handleWindowError);
      window.removeEventListener('unhandledrejection', this.handleUnhandledRejection);
    }
  }

  private handleCopy = async () => {
    if (!this.state.error) return;
    const text = formatErrorDetails(this.state.error);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        this.setState({ copied: true });
        window.setTimeout(() => this.setState({ copied: false }), 2000);
      }
    } catch {
      // Clipboard API unavailable in restricted iframe; user can still select text from <pre>
    }
  };

  private handleResetStorage = () => {
    safeClearAppStorage();
    this.setState({ resetDone: true });
    window.setTimeout(() => {
      try {
        window.location.reload();
      } catch {
        this.setState({ error: null, resetDone: false });
      }
    }, 350);
  };

  private handleReload = () => {
    try {
      window.location.reload();
    } catch {
      this.setState({ error: null });
    }
  };

  public render(): ReactNode {
    const { error, copied, resetDone } = this.state;
    if (!error) {
      return this.props.children;
    }

    const details = formatErrorDetails(error);

    return (
      <div
        role="alert"
        className="flex min-h-screen items-center justify-center bg-canvas p-4 text-ink"
      >
        <div className="w-full max-w-xl rounded-xl border border-subtle bg-surface p-6 sm:p-8">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-warning" aria-hidden="true" />
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-ink">
                Mehfooz encountered a display error
              </h1>
              <p className="mt-1.5 text-sm text-muted">
                A runtime error was caught safely before crashing the screen. You can copy the diagnostic details below, reset local storage, or reload the app.
              </p>
            </div>
          </div>

          <div className="mt-5 rounded-lg border border-subtle bg-canvas p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-muted">
                Source: {error.source}
              </span>
              <button
                type="button"
                onClick={() => void this.handleCopy()}
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded border border-subtle bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-healthy" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                    Copy Error Details
                  </>
                )}
              </button>
            </div>
            <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words font-mono text-xs text-warning-text select-text">
              {details}
            </pre>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={this.handleResetStorage}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-warning-border bg-warning-soft px-4 py-2 text-sm font-medium text-warning-text hover:bg-warning/25 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {resetDone ? 'LocalStorage Cleared...' : 'Reset LocalStorage'}
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-accent bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Reload App
            </button>
          </div>
        </div>
      </div>
    );
  }
}

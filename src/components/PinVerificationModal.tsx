import { useState } from 'react';
import { Delete, Lock, ShieldCheck, X } from 'lucide-react';

interface PinVerificationModalProps {
  onVerifyPin: (digits: string) => Promise<'CANCEL' | 'DURESS' | 'NONE'>;
  onClose: () => void;
}

const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'BACK'];

export function PinVerificationModal({ onVerifyPin, onClose }: PinVerificationModalProps) {
  const [digits, setDigits] = useState('');
  const [checking, setChecking] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const submitDigits = async (value: string) => {
    if (!/^\d{4}$/.test(value) || checking) return;
    setChecking(true);
    setFeedback(null);
    try {
      const outcome = await onVerifyPin(value);
      if (outcome === 'NONE') {
        setFeedback('PIN did not match your Cancel or Duress PIN.');
        setDigits('');
      }
    } finally {
      setChecking(false);
    }
  };

  const handleDigit = (digit: string) => {
    if (checking) return;
    setFeedback(null);
    if (digits.length >= 4) return;
    const next = `${digits}${digit}`;
    setDigits(next);
    if (next.length === 4) {
      void submitDigits(next);
    }
  };

  const handleBackspace = () => {
    if (checking) return;
    setFeedback(null);
    setDigits((prev) => prev.slice(0, -1));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-sm rounded-2xl border border-subtle bg-surface p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-accent-border bg-accent-soft text-accent">
              <Lock className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="pin-modal-title" className="text-base font-semibold text-ink">
                Enter Safety PIN
              </h2>
              <p className="text-xs text-muted">
                4-digit Cancel PIN or silent Duress PIN
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close PIN dialog"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-subtle bg-canvas text-muted hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div
          data-testid="pin-dots-display"
          aria-label={`Entered ${digits.length} of 4 digits`}
          className="mt-5 flex items-center justify-center gap-3 rounded-xl border border-subtle bg-canvas py-4"
        >
          {[0, 1, 2, 3].map((idx) => {
            const filled = idx < digits.length;
            return (
              <span
                key={idx}
                className={`h-3.5 w-3.5 rounded-full border transition-colors ${
                  filled
                    ? 'border-accent bg-accent'
                    : 'border-strong bg-transparent'
                }`}
              />
            );
          })}
        </div>

        {feedback ? (
          <p role="alert" className="mt-3 text-center text-xs text-warning-text">
            {feedback}
          </p>
        ) : (
          <p className="mt-3 text-center text-xs text-muted">
            Cancel PIN stops SOS safely. Duress PIN appears cancelled while keeping GPS active.
          </p>
        )}

        <div className="mt-4 grid grid-cols-3 gap-2.5">
          {KEYPAD.map((key, idx) => {
            if (!key) {
              return <div key={`empty-${idx}`} aria-hidden="true" />;
            }
            if (key === 'BACK') {
              return (
                <button
                  key="BACK"
                  type="button"
                  onClick={handleBackspace}
                  disabled={checking || digits.length === 0}
                  aria-label="Backspace"
                  className="flex h-12 items-center justify-center rounded-lg border border-subtle bg-canvas text-muted hover:bg-elevated hover:text-ink disabled:opacity-40 cursor-pointer"
                >
                  <Delete className="h-4 w-4" aria-hidden="true" />
                </button>
              );
            }
            return (
              <button
                key={key}
                type="button"
                disabled={checking}
                onClick={() => handleDigit(key)}
                className="flex h-12 items-center justify-center rounded-lg border border-subtle bg-canvas font-mono text-lg font-semibold text-ink hover:bg-elevated hover:border-accent-border active:scale-[0.98] disabled:opacity-50 cursor-pointer tabular-nums"
              >
                {key}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={digits.length !== 4 || checking}
          onClick={() => void submitDigits(digits)}
          className="mt-4 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-accent bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover disabled:opacity-45 cursor-pointer"
        >
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          {checking ? 'Verifying...' : 'Verify PIN'}
        </button>
      </div>
    </div>
  );
}

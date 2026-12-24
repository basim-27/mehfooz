import { ShieldAlert, Lock, WifiOff, X } from 'lucide-react';

export const COACH_DISMISSED_KEY = 'mehfooz_coach_dismissed_v1';

interface FirstTimeCoachBannerProps {
  onDismiss: () => void;
}

export function FirstTimeCoachBanner({ onDismiss }: FirstTimeCoachBannerProps) {
  return (
    <section
      aria-label="Quick start safety guide"
      data-testid="first-time-coach"
      className="rounded-xl border border-accent-border bg-surface p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">
            How Mehfooz protects you in 3 steps
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Quick overview for emergencies — you can dismiss this anytime.
          </p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss quick start guide"
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-subtle bg-canvas px-2.5 text-xs font-medium text-muted hover:text-ink hover:border-strong cursor-pointer"
        >
          <span>Got it</span>
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-lg border border-subtle bg-canvas p-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink">
            <ShieldAlert className="h-4 w-4 text-danger" aria-hidden="true" />
            <span>1. Emergency SOS</span>
          </div>
          <p className="mt-1.5 text-xs text-muted leading-relaxed">
            Tap SOS to log live GPS and alert responders, or tap <strong className="text-ink">1122 / 15</strong> to call rescue or police directly.
          </p>
        </div>

        <div className="rounded-lg border border-subtle bg-canvas p-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink">
            <Lock className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>2. Cancel vs. Duress PIN</span>
          </div>
          <p className="mt-1.5 text-xs text-muted leading-relaxed">
            Your <strong className="text-ink">Cancel PIN</strong> ends SOS safely. Your <strong className="text-ink">Duress PIN</strong> looks cancelled on screen while quietly keeping GPS active.
          </p>
        </div>

        <div className="rounded-lg border border-subtle bg-canvas p-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink">
            <WifiOff className="h-4 w-4 text-warning" aria-hidden="true" />
            <span>3. Offline Queue</span>
          </div>
          <p className="mt-1.5 text-xs text-muted leading-relaxed">
            No mobile internet? Location pings save safely on your device and sync automatically when signal returns.
          </p>
        </div>
      </div>
    </section>
  );
}

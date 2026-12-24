import { useState } from 'react';
import {
  Clock,
  EyeOff,
  Phone,
  Shield,
  Smartphone,
  VolumeX,
  X,
} from 'lucide-react';
import type { SafeWalkSession } from '../types/mehfooz';

interface QuickSafetyDrawerProps {
  open: boolean;
  womenSafetyMode: boolean;
  safeWalk: SafeWalkSession | null;
  hasActiveStolenIncident: boolean;
  onClose: () => void;
  onToggleWomenSafetyMode: () => void;
  onStartCommuteCheckIn: (durationSec: number, label: string) => void;
  onTriggerDeviceSnatched: () => void;
  onOpenSnatchKitModal: () => void;
}

const COMMUTE_QUICK_OPTIONS = [
  { label: '15m Commute', seconds: 15 * 60 },
  { label: '30m Commute', seconds: 30 * 60 },
  { label: '45m Commute', seconds: 45 * 60 },
];

export function QuickSafetyDrawer({
  open,
  womenSafetyMode,
  safeWalk,
  hasActiveStolenIncident,
  onClose,
  onToggleWomenSafetyMode,
  onStartCommuteCheckIn,
  onTriggerDeviceSnatched,
  onOpenSnatchKitModal,
}: QuickSafetyDrawerProps) {
  const [commuteLabel, setCommuteLabel] = useState('');

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick Safety Drawer"
      data-testid="quick-safety-drawer"
      className="fixed inset-0 z-50 flex justify-end bg-black/65"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-subtle bg-surface shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-subtle bg-canvas px-5 py-4">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-accent" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-ink">Quick Safety Drawer</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Quick Safety Drawer"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-subtle bg-surface text-muted hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* 1. Women Safety Mode Toggle */}
          <section className="rounded-xl border border-subtle bg-canvas p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <EyeOff className="h-4 w-4 text-accent" aria-hidden="true" />
                  Women Safety Mode
                </div>
                <p className="mt-1 text-xs text-muted leading-relaxed">
                  Enables dimmed, low-profile UI with muted alerts by default and commute check-in overdue escalation.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={womenSafetyMode}
                data-testid="drawer-women-safety-toggle"
                onClick={onToggleWomenSafetyMode}
                className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  womenSafetyMode
                    ? 'border-accent bg-accent text-accent-fg'
                    : 'border-subtle bg-surface text-ink hover:bg-elevated'
                }`}
              >
                {womenSafetyMode ? 'ON' : 'OFF'}
              </button>
            </div>

            {womenSafetyMode && (
              <div className="flex items-center gap-2 rounded-lg border border-subtle bg-surface px-3 py-2 text-[11px] text-ink-secondary">
                <VolumeX className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                <span>Muted alerts active · Screen brightness &amp; alert flashes dimmed.</span>
              </div>
            )}
          </section>

          {/* 2. Quick Access: 15, 1122, FIA Cyber Crime (1991) */}
          <section className="rounded-xl border border-subtle bg-canvas p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
              Direct Pakistan Helplines
            </h3>
            <div className="grid grid-cols-1 gap-2">
              <a
                href="tel:15"
                data-testid="drawer-dial-15"
                className="flex min-h-[42px] items-center justify-between rounded-lg border border-subtle bg-surface px-3.5 py-2 hover:border-accent-border"
              >
                <div>
                  <div className="text-xs font-semibold text-ink">Police Emergency (Madadgar)</div>
                  <div className="text-[11px] text-muted">Immediate police dispatch</div>
                </div>
                <span className="inline-flex items-center gap-1 font-mono text-sm font-bold text-accent tabular-nums">
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  15
                </span>
              </a>

              <a
                href="tel:1122"
                data-testid="drawer-dial-1122"
                className="flex min-h-[42px] items-center justify-between rounded-lg border border-subtle bg-surface px-3.5 py-2 hover:border-accent-border"
              >
                <div>
                  <div className="text-xs font-semibold text-ink">Rescue 1122</div>
                  <div className="text-[11px] text-muted">Ambulance, fire &amp; rescue</div>
                </div>
                <span className="inline-flex items-center gap-1 font-mono text-sm font-bold text-accent tabular-nums">
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  1122
                </span>
              </a>

              <a
                href="tel:1991"
                data-testid="drawer-dial-1991"
                className="flex min-h-[42px] items-center justify-between rounded-lg border border-accent-border bg-accent-soft px-3.5 py-2 hover:bg-accent/20"
              >
                <div>
                  <div className="text-xs font-semibold text-ink">FIA Cyber Crime Helpline</div>
                  <div className="text-[11px] text-muted">Harassment, extortion &amp; cyber complaints</div>
                </div>
                <span className="inline-flex items-center gap-1 font-mono text-sm font-bold text-accent tabular-nums">
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  1991
                </span>
              </a>
            </div>
          </section>

          {/* 3. Commute Check-In Timer */}
          <section className="rounded-xl border border-subtle bg-canvas p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                <Clock className="h-4 w-4 text-accent" aria-hidden="true" />
                Commute Check-In Timer
              </div>
              <span className="text-[11px] text-muted">
                {safeWalk?.active ? 'Running' : 'Overdue escalation ready'}
              </span>
            </div>

            {safeWalk?.active ? (
              <p className="text-xs text-ink-secondary leading-relaxed">
                Active check-in for <strong className="text-ink">{safeWalk.destinationLabel}</strong>. If overdue, SOS escalates automatically.
              </p>
            ) : (
              <div className="space-y-2.5">
                <input
                  type="text"
                  value={commuteLabel}
                  onChange={(e) => setCommuteLabel(e.target.value)}
                  placeholder="Route / Ride info (e.g. Home via Shahrah-e-Faisal)"
                  aria-label="Commute route label"
                  className="w-full rounded-lg border border-subtle bg-surface px-3 py-2 text-xs text-ink placeholder:text-faint focus:border-accent focus:outline-none"
                />
                <div className="grid grid-cols-3 gap-2">
                  {COMMUTE_QUICK_OPTIONS.map((opt) => (
                    <button
                      key={opt.seconds}
                      type="button"
                      onClick={() => {
                        onStartCommuteCheckIn(
                          opt.seconds,
                          commuteLabel.trim() || 'Commute check-in'
                        );
                        setCommuteLabel('');
                        onClose();
                      }}
                      className="min-h-[36px] rounded-md border border-subtle bg-surface px-2 py-1.5 text-[11px] font-medium text-ink hover:border-accent-border hover:text-accent cursor-pointer"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* 4. Phone Snatching Response Kit */}
          <section className="rounded-xl border border-warning-border bg-warning-soft/30 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <Smartphone className="h-4 w-4 text-warning" aria-hidden="true" />
              Phone Snatching Response Kit
            </div>
            <p className="text-xs text-muted leading-relaxed">
              Freezes your last GPS ping, logs <span className="font-mono">DEVICE_STOLEN</span> to the audit log, and prepares your +92 CPLC (1102) &amp; Police (15) report.
            </p>
            {hasActiveStolenIncident ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSnatchKitModal();
                }}
                className="w-full min-h-[40px] rounded-lg border border-warning-border bg-warning-soft px-3 py-2 text-xs font-semibold text-warning-text hover:bg-warning/25 cursor-pointer"
              >
                Open Active Snatching Report Kit
              </button>
            ) : (
              <button
                type="button"
                data-testid="drawer-device-snatched-btn"
                onClick={() => {
                  onClose();
                  onTriggerDeviceSnatched();
                }}
                className="w-full min-h-[40px] rounded-lg border border-warning bg-warning px-3 py-2 text-xs font-semibold text-[#141002] hover:opacity-90 cursor-pointer"
              >
                Report Device Snatched
              </button>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

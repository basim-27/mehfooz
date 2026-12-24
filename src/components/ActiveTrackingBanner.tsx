import { ShieldAlert, ShieldCheck, WifiOff } from 'lucide-react';
import type { Incident } from '../types/mehfooz';

interface ActiveTrackingBannerProps {
  incident: Incident;
  queuedCount: number;
  offlineSimulated: boolean;
  isBrowserOnline: boolean;
  discreetMode?: boolean;
  onOpenPinModal: () => void;
  onViewTrack: () => void;
}

export function ActiveTrackingBanner({
  incident,
  queuedCount,
  offlineSimulated,
  isBrowserOnline,
  discreetMode = false,
  onOpenPinModal,
  onViewTrack,
}: ActiveTrackingBannerProps) {
  const isOffline = offlineSimulated || !isBrowserOnline;
  const lastPing = incident.pings[incident.pings.length - 1];
  const isFrozen = Boolean(incident.gpsFrozen);

  return (
    <div
      role="status"
      aria-live={discreetMode ? 'polite' : 'assertive'}
      className={
        discreetMode
          ? 'border-b border-subtle bg-surface'
          : 'border-b border-danger-border bg-danger-soft'
      }
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm">
          <span
            className={`inline-flex items-center gap-1.5 font-semibold tracking-wide ${
              discreetMode ? 'text-ink-secondary' : 'text-danger-text'
            }`}
          >
            {discreetMode ? (
              <ShieldCheck className="h-4 w-4 text-muted" aria-hidden="true" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-danger" aria-hidden="true" />
            )}
            {isFrozen
              ? 'GPS FROZEN · DEVICE_STOLEN'
              : discreetMode
                ? 'Check-in Active (Muted)'
                : 'ACTIVE TRACKING'}
          </span>
          <span aria-hidden="true" className="text-muted">
            ·
          </span>
          <span className="font-mono text-xs text-ink tabular-nums">
            {incident.pings.length} GPS {incident.pings.length === 1 ? 'ping' : 'pings'}
          </span>
          {lastPing ? (
            <>
              <span aria-hidden="true" className="hidden sm:inline text-muted">
                ·
              </span>
              <span className="hidden sm:inline font-mono text-xs text-ink-secondary tabular-nums">
                {lastPing.lat.toFixed(5)}, {lastPing.lng.toFixed(5)}
              </span>
            </>
          ) : null}
          {isOffline || queuedCount > 0 ? (
            <>
              <span aria-hidden="true" className="text-muted">
                ·
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-xs font-medium text-warning-text tabular-nums">
                <WifiOff className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
                Queued Offline Pings: {queuedCount}
              </span>
            </>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onViewTrack}
            className="min-h-[32px] rounded border border-subtle bg-surface px-3 py-1 text-xs font-medium text-ink hover:bg-elevated transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            Live Track Link
          </button>
          <button
            type="button"
            onClick={onOpenPinModal}
            className={`min-h-[32px] rounded border px-3 py-1 text-xs font-medium text-ink transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${
              discreetMode
                ? 'border-subtle bg-elevated hover:border-strong focus-visible:ring-accent'
                : 'border-danger-border bg-danger hover:bg-danger-dark focus-visible:ring-danger'
            }`}
          >
            Enter PIN
          </button>
        </div>
      </div>
    </div>
  );
}

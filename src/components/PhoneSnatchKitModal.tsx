import { useState } from 'react';
import {
  Check,
  CheckSquare,
  Copy,
  MapPin,
  MessageSquare,
  Phone,
  ShieldAlert,
  Smartphone,
  Square,
  X,
} from 'lucide-react';
import type { Incident, TrustedContact, UserSettings } from '../types/mehfooz';
import { buildGoogleMapsLink, formatCoords } from '../lib/geo';
import { formatPktDateTime } from '../lib/pakistan';
import { buildShareUrl } from '../lib/dataService';
import {
  PAKISTAN_SIM_BANK_CHECKLIST,
  buildCplcSmsUri,
  buildStolenDeviceReportSummary,
} from '../lib/snatchKit';

interface PhoneSnatchKitModalProps {
  incident: Incident;
  settings: UserSettings;
  primaryContact?: TrustedContact;
  onClose: () => void;
  onOpenTrack: (incident: Incident) => void;
}

export function PhoneSnatchKitModal({
  incident,
  settings,
  primaryContact,
  onClose,
  onOpenTrack,
}: PhoneSnatchKitModalProps) {
  const [copiedReport, setCopiedReport] = useState(false);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});

  const frozenPing = incident.pings[incident.pings.length - 1] ?? null;
  const deviceMeta = incident.deviceSnapshot ?? settings.deviceMetadata;
  const shareUrl = buildShareUrl(incident);
  const reportedAtIso = incident.frozenAt ?? incident.updatedAt;

  const summaryText = buildStolenDeviceReportSummary({
    reporterName: settings.citizenName,
    reporterPhone: settings.citizenPhone,
    deviceMetadata: deviceMeta,
    frozenPing,
    incidentId: incident.id,
    shareUrl,
    reportedAtIso,
  });

  const smsHref = buildCplcSmsUri({
    targetPhone: primaryContact?.phone,
    summaryText,
  });

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopiedReport(true);
      window.setTimeout(() => setCopiedReport(false), 2000);
    } catch {
      setCopiedReport(false);
    }
  };

  const toggleStep = (id: string) => {
    setCheckedSteps((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Phone Snatching Response Kit"
      data-testid="phone-snatch-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto"
    >
      <div className="my-auto w-full max-w-2xl rounded-2xl border border-warning-border bg-surface shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-4 border-b border-subtle bg-canvas px-6 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-warning-border bg-warning-soft">
              <Smartphone className="h-4 w-4 text-warning" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-ink">Phone Snatching Response Kit</h2>
                <span className="rounded border border-warning-border bg-warning-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-warning-text">
                  DEVICE_STOLEN · GPS FROZEN
                </span>
              </div>
              <p className="mt-1 text-xs text-muted">
                Last GPS fix locked at {formatPktDateTime(reportedAtIso)} · Logged to immutable audit log.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Phone Snatching Response Kit"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-subtle bg-surface text-muted hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[78vh] space-y-5 overflow-y-auto p-6">
          {/* Frozen GPS Coordinates + Direct Dispatch */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-subtle bg-canvas p-4">
              <div className="flex items-center gap-1.5 text-xs font-medium text-muted">
                <MapPin className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
                Frozen Last GPS Fix
              </div>
              <div className="mt-1.5 font-mono text-sm font-semibold text-ink tabular-nums">
                {frozenPing
                  ? formatCoords(frozenPing.lat, frozenPing.lng, 6)
                  : 'No GPS coordinates captured'}
              </div>
              {frozenPing && (
                <a
                  href={buildGoogleMapsLink(frozenPing.lat, frozenPing.lng)}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1.5 inline-block text-xs text-accent hover:underline"
                >
                  Open Frozen Pin in Maps →
                </a>
              )}
            </div>

            <div className="rounded-xl border border-subtle bg-canvas p-4">
              <div className="text-xs font-medium text-muted">Device Fingerprint</div>
              <div className="mt-1.5 text-sm font-semibold text-ink">
                {deviceMeta.model || 'Model not saved'}
                {deviceMeta.carrier ? ` · ${deviceMeta.carrier}` : ''}
              </div>
              <div className="mt-1 font-mono text-xs text-muted tabular-nums">
                IMEI 1: {deviceMeta.imei1 || 'Not saved in Settings'}
                {deviceMeta.imei2 ? ` · IMEI 2: ${deviceMeta.imei2}` : ''}
              </div>
            </div>
          </div>

          {/* Direct CPLC (1102) & Police (15) Call Buttons */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <a
              href="tel:1102"
              className="flex min-h-[44px] items-center justify-between gap-2 rounded-lg border border-accent-border bg-accent-soft px-4 py-2.5 text-xs font-semibold text-accent hover:bg-accent/20"
            >
              <span>Call CPLC</span>
              <span className="inline-flex items-center gap-1 font-mono font-bold tabular-nums">
                <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                1102
              </span>
            </a>

            <a
              href="tel:15"
              className="flex min-h-[44px] items-center justify-between gap-2 rounded-lg border border-accent-border bg-accent-soft px-4 py-2.5 text-xs font-semibold text-accent hover:bg-accent/20"
            >
              <span>Call Police</span>
              <span className="inline-flex items-center gap-1 font-mono font-bold tabular-nums">
                <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                15
              </span>
            </a>

            <a
              href={smsHref}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-subtle bg-canvas px-4 py-2.5 text-xs font-semibold text-ink hover:border-accent-border hover:bg-elevated"
            >
              <MessageSquare className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              SMS {primaryContact ? primaryContact.name : '+92 Contact'}
            </a>
          </div>

          {/* Copyable CPLC / Police Report Summary */}
          <div className="rounded-xl border border-subtle bg-canvas p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-warning" aria-hidden="true" />
                <h3 className="text-xs font-semibold text-ink">
                  Copyable CPLC (1102) &amp; Police (15) Report Summary
                </h3>
              </div>

              <button
                type="button"
                data-testid="copy-snatch-summary-btn"
                onClick={() => void handleCopySummary()}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-accent-border bg-accent-soft px-3 py-1 text-xs font-semibold text-accent hover:bg-accent/20 cursor-pointer"
              >
                {copiedReport ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-healthy" aria-hidden="true" />
                    Copied Report
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy +92 Summary
                  </>
                )}
              </button>
            </div>

            <pre
              data-testid="snatch-report-summary"
              className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-lg border border-subtle bg-surface p-3 font-mono text-[11px] leading-relaxed text-ink-secondary"
            >
              {summaryText}
            </pre>
          </div>

          {/* Pakistan SIM & Bank/Wallet Blocking Checklist */}
          <div className="rounded-xl border border-subtle bg-canvas p-4">
            <h3 className="text-xs font-semibold text-ink">
              Pakistan SIM, PTA IMEI &amp; Bank-Blocking Checklist
            </h3>
            <p className="mt-1 text-[11px] text-muted">
              Complete these steps from another trusted phone immediately to protect your SIM, wallets, and banking OTPs.
            </p>
            <div className="mt-3 space-y-2">
              {PAKISTAN_SIM_BANK_CHECKLIST.map((item) => {
                const done = Boolean(checkedSteps[item.id]);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleStep(item.id)}
                    className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                      done
                        ? 'border-healthy-border bg-healthy-soft/40'
                        : 'border-subtle bg-surface hover:bg-elevated'
                    }`}
                  >
                    {done ? (
                      <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-healthy" aria-hidden="true" />
                    ) : (
                      <Square className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className={`text-xs font-semibold ${done ? 'text-healthy-text line-through' : 'text-ink'}`}>
                        {item.title}
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted leading-relaxed">{item.detail}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-subtle bg-canvas px-6 py-3.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenTrack(incident);
            }}
            className="text-xs font-semibold text-accent hover:underline cursor-pointer"
          >
            View Frozen Pin on Live Track →
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] rounded-lg border border-subtle bg-surface px-4 py-1.5 text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

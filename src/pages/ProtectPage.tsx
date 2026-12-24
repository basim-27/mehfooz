import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Clock,
  Copy,
  ExternalLink,
  EyeOff,
  HelpCircle,
  Lock,
  MapPin,
  MessageSquare,
  Mic,
  Phone,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Square,
  WifiOff,
} from 'lucide-react';
import type {
  AudioEvidence,
  HazardCategory,
  HazardDedupeResult,
  HazardReport,
  Incident,
  SafeWalkSession,
  TrustedContact,
  UserSettings,
} from '../types/mehfooz';
import { buildGoogleMapsLink, buildSmsFallbackUri, formatCoords } from '../lib/geo';
import { PAKISTAN_EMERGENCY_SERVICES, formatPktTime } from '../lib/pakistan';
import { buildShareUrl } from '../lib/dataService';
import { createId } from '../lib/crypto';
import { FirstTimeCoachBanner } from '../components/FirstTimeCoachBanner';
import { ReportHazardModal } from '../components/ReportHazardModal';

export interface LiveGeoCoords {
  lat: number;
  lng: number;
  accuracy: number;
  source: 'gps' | 'fallback';
}

interface ProtectPageProps {
  settings: UserSettings;
  activeIncident: Incident | null;
  hazards: HazardReport[];
  contacts: TrustedContact[];
  currentCoords: LiveGeoCoords | null;
  geoStatus: 'pending' | 'granted' | 'denied';
  queuedCount: number;
  isBrowserOnline: boolean;
  duressNoticeBanner: boolean;
  cancelSuccessBanner: boolean;
  coachVisible: boolean;
  onDismissCoach: () => void;
  onShowCoach: () => void;
  onOpenQuickDrawer: () => void;
  onTriggerDeviceSnatched: () => void;
  onOpenSnatchKitModal: () => void;
  onTriggerSos: (note?: string) => void;
  onStartSafeWalk: (durationSec: number, destinationLabel: string) => void;
  onCancelSafeWalk: () => void;
  onRecordPingNow: () => void;
  onOpenPinModal: () => void;
  onOpenTrack: (incident: Incident) => void;
  onSaveAudioEvidence: (evidence: AudioEvidence) => void;
  onReportHazard: (params: {
    category: HazardCategory;
    title: string;
    description: string;
    lat: number;
    lng: number;
  }) => HazardDedupeResult;
}

const SAFE_WALK_PRESETS = [
  { label: '10s Demo', seconds: 10 },
  { label: '5 min', seconds: 5 * 60 },
  { label: '15 min', seconds: 15 * 60 },
  { label: '30 min', seconds: 30 * 60 },
];

const WOMEN_COMMUTE_PRESETS = [
  { label: '10 min', seconds: 10 * 60 },
  { label: '20 min', seconds: 20 * 60 },
  { label: '30 min', seconds: 30 * 60 },
  { label: '45 min', seconds: 45 * 60 },
];

function formatCountdown(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ProtectPage({
  settings,
  activeIncident,
  hazards,
  contacts,
  currentCoords,
  geoStatus,
  queuedCount,
  isBrowserOnline,
  duressNoticeBanner,
  cancelSuccessBanner,
  coachVisible,
  onDismissCoach,
  onShowCoach,
  onOpenQuickDrawer,
  onTriggerDeviceSnatched,
  onOpenSnatchKitModal,
  onTriggerSos,
  onStartSafeWalk,
  onCancelSafeWalk,
  onRecordPingNow,
  onOpenPinModal,
  onOpenTrack,
  onSaveAudioEvidence,
  onReportHazard,
}: ProtectPageProps) {
  const [nowMs, setNowMs] = useState(Date.now());
  const [destination, setDestination] = useState('');
  const [selectedDuration, setSelectedDuration] = useState(15 * 60);
  const [sosNote, setSosNote] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [hazardModalOpen, setHazardModalOpen] = useState(false);
  const [moreHelplinesOpen, setMoreHelplinesOpen] = useState(false);

  const [recording, setRecording] = useState(false);
  const [recordError, setRecordError] = useState<string | null>(null);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordStartedRef = useRef<number>(0);

  const isSafeWalkActive = Boolean(settings.safeWalk?.active);
  const isCooldownActive = settings.sosCooldownUntil > nowMs;

  useEffect(() => {
    if (!isSafeWalkActive && !isCooldownActive) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [isSafeWalkActive, isCooldownActive, settings.safeWalk?.endsAt, settings.sosCooldownUntil]);

  useEffect(() => {
    if (!recording) return;
    const id = window.setInterval(() => {
      setRecordSeconds(Math.floor((Date.now() - recordStartedRef.current) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [recording]);

  const cooldownRemainingSec = Math.max(
    0,
    Math.ceil((settings.sosCooldownUntil - nowMs) / 1000)
  );

  const safeWalk: SafeWalkSession | null = settings.safeWalk?.active ? settings.safeWalk : null;
  const safeWalkRemainingSec = safeWalk
    ? Math.max(0, Math.ceil((new Date(safeWalk.endsAt).getTime() - nowMs) / 1000))
    : 0;

  const isVisiblyTracking = Boolean(activeIncident && !settings.duressCamouflageActive);
  const isWomenSafety = Boolean(settings.womenSafetyMode);
  const isStolenActive = Boolean(activeIncident?.gpsFrozen);
  const isOffline = settings.networkDropSimulated || !isBrowserOnline;
  const primaryContact = contacts[0];
  const lastPing = activeIncident?.pings[activeIncident.pings.length - 1];
  const smsLat = lastPing?.lat ?? currentCoords?.lat ?? null;
  const smsLng = lastPing?.lng ?? currentCoords?.lng ?? null;
  const shareUrl = activeIncident ? buildShareUrl(activeIncident) : undefined;
  const openHazardCount = hazards.filter((h) => h.status !== 'RESOLVED').length;
  const timerPresets = isWomenSafety ? WOMEN_COMMUTE_PRESETS : SAFE_WALK_PRESETS;

  const smsHref = buildSmsFallbackUri({
    phone: primaryContact?.phone,
    reporterName: settings.citizenName,
    lat: smsLat,
    lng: smsLng,
    timestampIso: lastPing?.timestamp ?? new Date().toISOString(),
    duress: false,
    shareUrl,
  });

  const handleCopyShareLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setCopiedLink(false);
    }
  };

  const startAudioRecording = async () => {
    if (!activeIncident) return;
    setRecordError(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      const evidence: AudioEvidence = {
        id: createId('audclip'),
        incidentId: activeIncident.id,
        durationSec: 0,
        mimeType: 'audio/webm (metadata-only)',
        sizeBytes: 0,
        recordedAt: new Date().toISOString(),
      };
      onSaveAudioEvidence(evidence);
      setRecordError('Microphone unavailable in this browser; logged audio timestamp metadata.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recordStartedRef.current = Date.now();
      setRecordSeconds(0);

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const durationSec = Math.max(1, Math.round((Date.now() - recordStartedRef.current) / 1000));
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });

        const saveWithoutDataUrl = () => {
          onSaveAudioEvidence({
            id: createId('audclip'),
            incidentId: activeIncident.id,
            durationSec,
            mimeType: blob.type || 'audio/webm',
            sizeBytes: blob.size,
            recordedAt: new Date().toISOString(),
          });
        };

        if (blob.size <= 350_000) {
          const reader = new FileReader();
          reader.onloadend = () => {
            onSaveAudioEvidence({
              id: createId('audclip'),
              incidentId: activeIncident.id,
              durationSec,
              mimeType: blob.type || 'audio/webm',
              sizeBytes: blob.size,
              recordedAt: new Date().toISOString(),
              dataUrl: typeof reader.result === 'string' ? reader.result : undefined,
            });
          };
          reader.onerror = saveWithoutDataUrl;
          reader.readAsDataURL(blob);
        } else {
          saveWithoutDataUrl();
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setRecordError('Microphone permission denied or unavailable.');
    }
  };

  const stopAudioRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const secondaryHelplines = PAKISTAN_EMERGENCY_SERVICES.filter(
    (s) => s.number !== '1122' && s.number !== '15'
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 pb-24 sm:px-6 md:pb-12 space-y-5">
      {(duressNoticeBanner || cancelSuccessBanner) && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-lg border border-healthy-border bg-healthy-soft px-4 py-3 text-sm text-healthy-text"
        >
          <ShieldCheck className="h-4 w-4 shrink-0 text-healthy" aria-hidden="true" />
          <span>SOS cancelled and location sharing stopped. Check-in recorded as safe.</span>
        </div>
      )}

      {isOffline && !settings.duressCamouflageActive && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning-border bg-warning-soft px-4 py-2.5 text-xs text-warning-text">
          <div className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <span>Offline — GPS updates save on your device and sync when connected.</span>
          </div>
          {queuedCount > 0 && (
            <span className="font-mono font-semibold tabular-nums">
              {queuedCount} queued
            </span>
          )}
        </div>
      )}

      {/* Clean Page Title + GPS status + Guide link */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-subtle pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            {settings.citizenName ? `Hi, ${settings.citizenName}` : 'Emergency Home'}
          </h1>
          <p className="mt-0.5 flex items-center gap-2 text-xs text-muted">
            <MapPin className={`h-3.5 w-3.5 ${currentCoords ? 'text-healthy' : 'text-muted'}`} aria-hidden="true" />
            <span className="font-mono tabular-nums">
              {currentCoords
                ? `${formatCoords(currentCoords.lat, currentCoords.lng, 4)} · Live GPS`
                : geoStatus === 'denied'
                  ? 'Enable location permission for live GPS'
                  : 'Acquiring GPS…'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="open-quick-drawer-btn"
            onClick={onOpenQuickDrawer}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
              isWomenSafety
                ? 'border-accent-border bg-accent-soft text-ink'
                : 'border-subtle bg-surface text-ink-secondary hover:text-ink hover:border-strong'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>{isWomenSafety ? 'Safety Drawer (Discreet ON)' : 'Quick Drawer'}</span>
          </button>

          {!coachVisible && (
            <button
              type="button"
              onClick={onShowCoach}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-subtle bg-surface px-3 py-1.5 text-xs font-medium text-muted hover:text-ink hover:border-strong cursor-pointer"
            >
              <HelpCircle className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              How it works
            </button>
          )}
        </div>
      </div>

      {isWomenSafety && (
        <div
          data-testid="women-safety-discreet-bar"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-subtle bg-surface px-4 py-3 text-xs"
        >
          <div className="flex items-center gap-2 text-ink-secondary">
            <EyeOff className="h-4 w-4 text-muted" aria-hidden="true" />
            <span>
              <strong className="font-semibold text-ink">Women Safety Mode:</strong> Discreet low-profile view &amp; muted alerts active.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="tel:15"
              className="rounded-md border border-subtle bg-canvas px-2.5 py-1 font-mono text-[11px] font-semibold text-ink hover:border-accent-border"
            >
              Police 15
            </a>
            <a
              href="tel:1122"
              className="rounded-md border border-subtle bg-canvas px-2.5 py-1 font-mono text-[11px] font-semibold text-ink hover:border-accent-border"
            >
              Rescue 1122
            </a>
            <a
              href="tel:1991"
              className="rounded-md border border-accent-border bg-accent-soft px-2.5 py-1 font-mono text-[11px] font-semibold text-ink hover:bg-accent/20"
            >
              FIA Cyber Crime 1991
            </a>
          </div>
        </div>
      )}

      {coachVisible && <FirstTimeCoachBanner onDismiss={onDismissCoach} />}

      {/* Prominent 1122 / 15 Quick Dial Bar */}
      <section aria-label="1122 and 15 quick dial" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <a
          href="tel:1122"
          data-testid="quick-dial-1122"
          className="flex min-h-[60px] items-center justify-between gap-4 rounded-xl border border-accent-border bg-accent-soft px-5 py-3 hover:bg-accent/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <div>
            <div className="text-sm font-semibold text-ink">Rescue 1122</div>
            <div className="text-xs text-muted">Ambulance, Fire &amp; Disaster</div>
          </div>
          <span className="inline-flex items-center gap-1.5 font-mono text-lg font-bold text-accent tabular-nums">
            <Phone className="h-4 w-4" aria-hidden="true" />
            1122
          </span>
        </a>

        <a
          href="tel:15"
          data-testid="quick-dial-15"
          className="flex min-h-[60px] items-center justify-between gap-4 rounded-xl border border-accent-border bg-accent-soft px-5 py-3 hover:bg-accent/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <div>
            <div className="text-sm font-semibold text-ink">Police Emergency</div>
            <div className="text-xs text-muted">Immediate police dispatch (Madadgar)</div>
          </div>
          <span className="inline-flex items-center gap-1.5 font-mono text-lg font-bold text-accent tabular-nums">
            <Phone className="h-4 w-4" aria-hidden="true" />
            15
          </span>
        </a>
      </section>

      {/* Main 3-Second Grid: Primary SOS + Safe Walk + Report Hazard */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* Left: Primary Emergency SOS */}
        <section className="flex flex-col rounded-xl border border-subtle bg-surface p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-ink">
              {isVisiblyTracking ? 'Active Emergency SOS' : 'Emergency SOS'}
            </h2>
            <span
              className={`font-mono text-xs tabular-nums ${
                isVisiblyTracking
                  ? 'text-danger-text font-semibold'
                  : cooldownRemainingSec > 0
                    ? 'text-warning-text'
                    : 'text-healthy-text'
              }`}
            >
              {isVisiblyTracking
                ? 'Live'
                : cooldownRemainingSec > 0
                  ? `Cooldown ${cooldownRemainingSec}s`
                  : 'Ready'}
            </span>
          </div>

          {!isVisiblyTracking ? (
            <div className="mt-5 flex flex-1 flex-col justify-between gap-5">
              <div>
                <label htmlFor="sos-note" className="block text-xs font-medium text-muted">
                  Emergency note or landmark (optional)
                </label>
                <input
                  id="sos-note"
                  type="text"
                  value={sosNote}
                  onChange={(e) => setSosNote(e.target.value)}
                  placeholder="Describe your location or situation"
                  className="mt-2 w-full rounded-lg border border-subtle bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                />
              </div>

              <div className="flex flex-col items-center justify-center rounded-xl border border-subtle bg-canvas px-4 py-8">
                <button
                  type="button"
                  disabled={cooldownRemainingSec > 0}
                  onClick={() => {
                    onTriggerSos(sosNote);
                    setSosNote('');
                  }}
                  className="flex h-36 w-36 flex-col items-center justify-center gap-1.5 rounded-full border-2 border-danger bg-danger text-ink transition-transform hover:bg-danger-dark active:scale-[0.98] disabled:cursor-not-allowed disabled:border-subtle disabled:bg-elevated disabled:text-muted cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-danger/40"
                >
                  <ShieldAlert className="h-8 w-8" aria-hidden="true" />
                  <span className="text-lg font-semibold tracking-wide tabular-nums">
                    {cooldownRemainingSec > 0 ? `${cooldownRemainingSec}s` : 'SOS'}
                  </span>
                </button>
                <p className="mt-4 max-w-sm text-center text-xs text-muted leading-relaxed">
                  Starts live GPS sharing, creates a 2-hour tracking link, and alerts the Responder Console.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <a
                  href={smsHref}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg border border-subtle bg-canvas px-4 py-2 text-xs font-medium text-ink hover:bg-elevated hover:border-accent-border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <MessageSquare className="h-4 w-4 text-accent" aria-hidden="true" />
                  SMS Fallback ({primaryContact ? primaryContact.name : '+92'})
                </a>
                {primaryContact && (
                  <a
                    href={`tel:${primaryContact.phone}`}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-subtle bg-canvas px-4 py-2 text-xs font-medium text-ink hover:bg-elevated hover:border-accent-border transition-colors whitespace-nowrap"
                  >
                    <Phone className="h-4 w-4 text-accent" aria-hidden="true" />
                    Call {primaryContact.name}
                  </a>
                )}
                <button
                  type="button"
                  data-testid="home-device-snatched-btn"
                  onClick={onTriggerDeviceSnatched}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-warning-border bg-warning-soft px-4 py-2 text-xs font-semibold text-warning-text hover:bg-warning/25 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Smartphone className="h-4 w-4 text-warning" aria-hidden="true" />
                  Device Snatched
                </button>
              </div>
            </div>
          ) : (
            activeIncident && (
              <div className="mt-5 flex flex-1 flex-col gap-5">
                <div className="grid grid-cols-2 gap-4 rounded-lg border border-danger-border bg-danger-soft p-4">
                  <div>
                    <div className="text-xs text-danger-text">Status</div>
                    <div className="mt-1 font-mono text-sm font-semibold text-ink">
                      {activeIncident.status}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-danger-text">GPS Breadcrumbs</div>
                    <div className="mt-1 font-mono text-sm font-semibold text-ink tabular-nums">
                      {activeIncident.pings.length} saved
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-subtle bg-canvas p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-muted">Latest GPS Fix</span>
                    {smsLat !== null && smsLng !== null && (
                      <a
                        href={buildGoogleMapsLink(smsLat, smsLng)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-accent hover:underline"
                      >
                        Open Maps
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                  <div className="mt-1 font-mono text-base font-medium text-ink tabular-nums">
                    {smsLat !== null && smsLng !== null
                      ? formatCoords(smsLat, smsLng, 6)
                      : 'Waiting for GPS fix…'}
                  </div>
                  <div className="mt-1 text-xs text-muted tabular-nums">
                    {lastPing
                      ? `±${Math.round(lastPing.accuracy)}m · ${formatPktTime(lastPing.timestamp)}`
                      : 'Grant location access to attach live coordinates.'}
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    {!isStolenActive ? (
                      <button
                        type="button"
                        onClick={onRecordPingNow}
                        className="min-h-[38px] rounded-md border border-subtle bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
                      >
                        Send GPS Ping
                      </button>
                    ) : null}
                    <button
                      type="button"
                      data-testid="active-device-snatched-btn"
                      onClick={isStolenActive ? onOpenSnatchKitModal : onTriggerDeviceSnatched}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-warning-border bg-warning-soft px-3 py-1.5 text-xs font-semibold text-warning-text hover:bg-warning/25 cursor-pointer"
                    >
                      <Smartphone className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
                      {isStolenActive ? 'Snatching Report Kit' : 'Device Snatched'}
                    </button>
                    <a
                      href={smsHref}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-subtle bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-elevated"
                    >
                      <MessageSquare className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                      SMS Fallback
                    </a>
                    <button
                      type="button"
                      onClick={recording ? stopAudioRecording : () => void startAudioRecording()}
                      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                        recording
                          ? 'border-danger bg-danger text-ink'
                          : 'border-subtle bg-surface text-ink hover:bg-elevated'
                      }`}
                    >
                      {recording ? (
                        <>
                          <Square className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="tabular-nums">Stop Audio ({recordSeconds}s)</span>
                        </>
                      ) : (
                        <>
                          <Mic className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                          Audio Note
                        </>
                      )}
                    </button>
                  </div>
                  {recordError ? <p className="mt-2 text-xs text-warning-text">{recordError}</p> : null}
                </div>

                <div className="rounded-lg border border-subtle bg-canvas p-4">
                  <div className="text-xs font-medium text-muted">Shareable Tracking Link (2h)</div>
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <code className="flex-1 truncate rounded border border-subtle bg-surface px-3 py-2 font-mono text-xs text-ink-secondary">
                      {shareUrl}
                    </code>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyShareLink()}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded border border-subtle bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
                      >
                        {copiedLink ? <Check className="h-3.5 w-3.5 text-healthy" /> : <Copy className="h-3.5 w-3.5 text-muted" />}
                        {copiedLink ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenTrack(activeIncident)}
                        className="min-h-[36px] rounded border border-accent-border bg-accent-soft px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent/20 cursor-pointer"
                      >
                        Open Track
                      </button>
                    </div>
                  </div>
                </div>

                <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-subtle pt-4">
                  <span className="text-xs text-muted">
                    Use your 4-digit Cancel PIN to end SOS, or Duress PIN for silent tracking.
                  </span>
                  <button
                    type="button"
                    onClick={onOpenPinModal}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-md border border-danger bg-danger px-4 py-2 text-xs font-semibold text-ink hover:bg-danger-dark cursor-pointer whitespace-nowrap"
                  >
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    End SOS with PIN
                  </button>
                </div>
              </div>
            )
          )}
        </section>

        {/* Right Column: Safe Walk + Report Hazard */}
        <div className="flex flex-col gap-5 lg:col-span-5">
          <section className="rounded-xl border border-subtle bg-surface p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-accent" aria-hidden="true" />
                <h2 className="text-base font-semibold text-ink">
                  {isWomenSafety ? 'Commute Check-In' : 'Safe Walk'}
                </h2>
              </div>
              <span className="text-xs text-muted">
                {safeWalk ? 'Timer running' : isWomenSafety ? 'Overdue escalation' : 'Auto-SOS check-in'}
              </span>
            </div>

            {safeWalk ? (
              <div className="mt-4">
                <div className="rounded-lg border border-warning-border bg-canvas p-5 text-center">
                  <div className="text-xs font-medium text-warning-text">
                    Heading to: {safeWalk.destinationLabel}
                  </div>
                  <div
                    data-testid="safewalk-countdown"
                    className="mt-2 font-mono text-4xl font-semibold tracking-tight text-ink tabular-nums"
                  >
                    {formatCountdown(safeWalkRemainingSec)}
                  </div>
                  <p className="mt-2 text-xs text-muted">
                    {isWomenSafety
                      ? 'Overdue check-in escalates silently and shares live coordinates if 00:00 is reached.'
                      : 'SOS triggers automatically if timer hits 00:00.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onCancelSafeWalk}
                  className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-healthy bg-healthy px-4 py-2 text-sm font-semibold text-[#03150E] hover:opacity-90 cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  I&apos;m Safe
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-3.5">
                <input
                  id="safewalk-dest"
                  type="text"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder={isWomenSafety ? 'Ride / route details (optional)' : 'Where are you heading? (optional)'}
                  aria-label="Destination label"
                  className="w-full rounded-lg border border-subtle bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                />

                <div className="grid grid-cols-4 gap-2">
                  {timerPresets.map((preset) => (
                    <button
                      key={preset.seconds}
                      type="button"
                      onClick={() => setSelectedDuration(preset.seconds)}
                      className={`min-h-[38px] rounded-md border px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer tabular-nums ${
                        selectedDuration === preset.seconds
                          ? 'border-accent-border bg-accent-soft text-accent'
                          : 'border-subtle bg-canvas text-muted hover:text-ink'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onStartSafeWalk(selectedDuration, destination);
                    setDestination('');
                  }}
                  className="flex min-h-[44px] w-full items-center justify-center rounded-lg border border-accent bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover transition-colors cursor-pointer"
                >
                  {isWomenSafety ? 'Start Commute Check-In' : 'Start Safe Walk'}
                </button>
              </div>
            )}
          </section>

          <section className="flex flex-1 flex-col justify-between rounded-xl border border-subtle bg-surface p-6">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
                  <h2 className="text-base font-semibold text-ink">Report Hazard</h2>
                </div>
                <span className="font-mono text-xs text-muted tabular-nums">
                  {openHazardCount} active
                </span>
              </div>
              <p className="mt-2 text-xs text-muted leading-relaxed">
                Warn nearby citizens and responders about accidents, fires, floods, or street hazards. Nearby duplicates merge automatically.
              </p>
            </div>

            <button
              type="button"
              data-testid="open-report-hazard-btn"
              onClick={() => setHazardModalOpen(true)}
              className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-accent-border bg-accent-soft px-4 py-2 text-sm font-semibold text-accent hover:bg-accent/20 transition-colors cursor-pointer"
            >
              <MapPin className="h-4 w-4" aria-hidden="true" />
              Report Hazard on Map
            </button>
          </section>
        </div>
      </div>

      {/* Collapsible Additional Pakistan Helplines */}
      <section className="rounded-xl border border-subtle bg-surface">
        <button
          type="button"
          onClick={() => setMoreHelplinesOpen((v) => !v)}
          aria-expanded={moreHelplinesOpen}
          className="flex w-full items-center justify-between px-5 py-3.5 text-left text-xs font-medium text-muted hover:text-ink cursor-pointer"
        >
          <span>More Pakistan Emergency Helplines (130, 115, 1020, 1102, 1991)</span>
          <ChevronDown
            className={`h-4 w-4 transition-transform ${moreHelplinesOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
        {moreHelplinesOpen && (
          <div className="grid grid-cols-1 gap-2.5 border-t border-subtle p-4 sm:grid-cols-2 lg:grid-cols-3">
            {secondaryHelplines.map((service) => (
              <a
                key={service.id}
                href={`tel:${service.number}`}
                className="flex items-center justify-between gap-3 rounded-lg border border-subtle bg-canvas px-4 py-2.5 hover:bg-elevated"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-ink">{service.name}</div>
                  <div className="truncate text-[11px] text-muted">{service.description}</div>
                </div>
                <span className="font-mono text-xs font-semibold text-accent tabular-nums">
                  {service.number}
                </span>
              </a>
            ))}
          </div>
        )}
      </section>

      {hazardModalOpen && (
        <ReportHazardModal
          hazards={hazards}
          currentCoords={currentCoords}
          onReportHazard={onReportHazard}
          onClose={() => setHazardModalOpen(false)}
        />
      )}
    </div>
  );
}

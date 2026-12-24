import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  FileText,
  Radio,
  ShieldAlert,
} from 'lucide-react';
import type { DispatchBrief, HazardReport, Incident, IncidentStatus } from '../types/mehfooz';
import { LeafletMap } from '../components/LeafletMap';
import {
  STATUS_LABELS,
  getAllowedNextStatuses,
  isIncidentOpen,
  sortIncidentsByPriority,
} from '../lib/stateMachine';
import { formatCoords, haversineDistanceMeters } from '../lib/geo';
import { PAKISTAN_CENTER, PAKISTAN_DEFAULT_ZOOM, formatPktTime } from '../lib/pakistan';
import { generateDispatchBrief } from '../services/geminiService';
import { buildShareUrl } from '../lib/dataService';

interface ConsolePageProps {
  incidents: Incident[];
  hazards: HazardReport[];
  responderName: string;
  dataBackendMode: 'SUPABASE_LIVE' | 'DEMO_LOCAL_MODE';
  onTransitionIncident: (incidentId: string, to: IncidentStatus, note: string) => void;
  onSaveDispatchBrief: (incidentId: string, brief: DispatchBrief) => void;
  onResolveHazard: (hazardId: string) => void;
  onOpenTrack: (incident: Incident) => void;
}

export function ConsolePage({
  incidents,
  hazards,
  responderName,
  dataBackendMode,
  onTransitionIncident,
  onSaveDispatchBrief,
  onResolveHazard,
  onOpenTrack,
}: ConsolePageProps) {
  const sortedIncidents = useMemo(() => sortIncidentsByPriority(incidents), [incidents]);
  const [selectedId, setSelectedId] = useState<string | null>(sortedIncidents[0]?.id ?? null);
  const [transitionNote, setTransitionNote] = useState('');
  const [transitionError, setTransitionError] = useState<string | null>(null);
  const [briefLoading, setBriefLoading] = useState(false);
  const [copiedDispatch, setCopiedDispatch] = useState(false);
  const [auditDiagnosticsOpen, setAuditDiagnosticsOpen] = useState(false);

  const selectedIncident =
    sortedIncidents.find((i) => i.id === selectedId) ?? sortedIncidents[0] ?? null;

  const openCount = sortedIncidents.filter((i) => isIncidentOpen(i.status)).length;
  const duressCount = sortedIncidents.filter((i) => isIncidentOpen(i.status) && i.duressTriggered).length;
  const verifiedClusterCount = hazards.filter((h) => h.status === 'VERIFIED_CLUSTER').length;

  const allowedNext = selectedIncident ? getAllowedNextStatuses(selectedIncident.status) : [];
  const latestPing = selectedIncident?.pings[selectedIncident.pings.length - 1];

  const nearbyHazards = useMemo(() => {
    if (!latestPing) return [];
    return hazards.filter(
      (h) =>
        h.status !== 'RESOLVED' &&
        haversineDistanceMeters(latestPing.lat, latestPing.lng, h.lat, h.lng) <= 1000
    );
  }, [hazards, latestPing]);

  const handleTransition = (to: IncidentStatus) => {
    if (!selectedIncident) return;
    setTransitionError(null);
    try {
      onTransitionIncident(selectedIncident.id, to, transitionNote);
      setTransitionNote('');
    } catch (err) {
      setTransitionError(err instanceof Error ? err.message : 'Transition rejected.');
    }
  };

  const handleGenerateBrief = async () => {
    if (!selectedIncident) return;
    setBriefLoading(true);
    try {
      const brief = await generateDispatchBrief(selectedIncident, nearbyHazards);
      onSaveDispatchBrief(selectedIncident.id, brief);
    } finally {
      setBriefLoading(false);
    }
  };

  const handleCopyDispatchMsg = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedDispatch(true);
      window.setTimeout(() => setCopiedDispatch(false), 1800);
    } catch {
      setCopiedDispatch(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 pb-24 sm:px-6 md:pb-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-subtle pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Responder Console
          </h1>
          <p className="mt-1 text-sm text-muted">
            Active duress alerts stay pinned at the top for immediate covert triage.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
          <span>
            Operator: <strong className="font-medium text-ink">{responderName || 'Duty Operator'}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-ink-secondary">Open SOS: {openCount}</span>
          <span aria-hidden="true">·</span>
          <span
            className={`font-mono tabular-nums ${
              duressCount > 0 ? 'text-danger-text font-semibold' : 'text-muted'
            }`}
          >
            Duress: {duressCount}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-healthy-text tabular-nums">
            Verified Clusters: {verifiedClusterCount}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-4 space-y-6">
          <div className="rounded-xl border border-subtle bg-surface overflow-hidden">
            <div className="flex items-center justify-between border-b border-subtle px-4 py-3">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-accent" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-ink">Incident Queue</h2>
              </div>
              <span className="font-mono text-xs text-muted tabular-nums">
                {sortedIncidents.length}
              </span>
            </div>

            {sortedIncidents.length === 0 ? (
              <div className="p-6 text-center text-sm text-muted">
                No active incidents in your area.
              </div>
            ) : (
              <div className="divide-y divide-subtle">
                {sortedIncidents.map((incident) => {
                  const isSelected = selectedIncident?.id === incident.id;
                  const open = isIncidentOpen(incident.status);
                  const isDuress = open && incident.duressTriggered;

                  return (
                    <button
                      key={incident.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(incident.id);
                        setTransitionError(null);
                      }}
                      className={`w-full px-4 py-3.5 text-left transition-colors cursor-pointer ${
                        isSelected ? 'bg-elevated' : 'hover:bg-elevated/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className={`text-sm font-semibold ${isSelected ? 'text-accent' : 'text-ink'}`}>
                          {incident.reporterName}
                        </span>
                        {isDuress ? (
                          <span className="animate-duress-badge rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-ink whitespace-nowrap">
                            DURESS ALERT
                          </span>
                        ) : (
                          <span
                            className={`font-mono text-[11px] font-medium whitespace-nowrap ${
                              !open
                                ? 'text-healthy-text'
                                : incident.status === 'CREATED'
                                  ? 'text-danger-text'
                                  : 'text-warning-text'
                            }`}
                          >
                            {incident.status}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-muted">{incident.note}</p>
                      <div className="mt-2 flex items-center gap-2 font-mono text-[11px] text-faint tabular-nums">
                        <span>{incident.pings.length} pings</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatPktTime(incident.createdAt)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-subtle bg-surface overflow-hidden">
            <div className="flex items-center justify-between border-b border-subtle px-4 py-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-ink">Hazard Clusters</h2>
              </div>
              <span className="font-mono text-xs text-muted tabular-nums">
                {hazards.filter((h) => h.status !== 'RESOLVED').length} open
              </span>
            </div>
            {hazards.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted">
                No hazard clusters reported yet.
              </div>
            ) : (
              <div className="divide-y divide-subtle">
                {hazards.slice(0, 6).map((hazard) => (
                  <div key={hazard.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-ink">
                        {hazard.title}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-muted tabular-nums">
                        {hazard.category} · {hazard.reportCount}x ·{' '}
                        <span className={hazard.status === 'VERIFIED_CLUSTER' || hazard.status === 'RESOLVED' ? 'text-healthy-text' : 'text-warning-text'}>
                          {hazard.status}
                        </span>
                      </div>
                    </div>
                    {hazard.status !== 'RESOLVED' && (
                      <button
                        type="button"
                        onClick={() => onResolveHazard(hazard.id)}
                        className="shrink-0 rounded border border-subtle bg-canvas px-2.5 py-1 text-[11px] font-medium text-ink-secondary hover:border-healthy-border hover:text-healthy-text cursor-pointer"
                      >
                        Resolve
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="lg:col-span-8 space-y-6">
          {!selectedIncident ? (
            <div className="rounded-xl border border-subtle bg-surface p-10 text-center text-sm text-muted">
              No active incidents in your area. When a citizen triggers SOS or a Safe Walk timer expires, it will appear here in real time.
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-subtle bg-surface p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-xl font-semibold text-ink">
                        {selectedIncident.reporterName}
                      </h2>
                      {isIncidentOpen(selectedIncident.status) && selectedIncident.duressTriggered && (
                        <span className="animate-duress-badge inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-xs font-bold text-ink">
                          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                          DURESS ALERT
                        </span>
                      )}
                      {selectedIncident.gpsFrozen && (
                        <span className="inline-flex items-center gap-1 rounded border border-warning-border bg-warning-soft px-2 py-0.5 font-mono text-xs font-semibold text-warning-text">
                          DEVICE_STOLEN · GPS FROZEN
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                      <span>Trigger: {selectedIncident.trigger}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">State: {STATUS_LABELS[selectedIncident.status]}</span>
                      {selectedIncident.deviceSnapshot?.model ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">
                            {selectedIncident.deviceSnapshot.model}
                            {selectedIncident.deviceSnapshot.imei1
                              ? ` (IMEI: ${selectedIncident.deviceSnapshot.imei1})`
                              : ''}
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenTrack(selectedIncident)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded border border-subtle bg-canvas px-3 py-1.5 text-xs font-medium text-ink hover:bg-elevated cursor-pointer whitespace-nowrap"
                    >
                      Track View
                      <ExternalLink className="h-3 w-3 text-muted" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={briefLoading}
                      onClick={() => void handleGenerateBrief()}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded border border-accent bg-accent px-3.5 py-1.5 text-xs font-semibold text-accent-fg hover:bg-accent-hover disabled:opacity-60 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      {briefLoading ? 'Generating...' : 'Generate Dispatch Brief'}
                    </button>
                  </div>
                </div>

                {selectedIncident.duressTriggered && isIncidentOpen(selectedIncident.status) && (
                  <div className="mt-4 rounded-lg border border-danger-border bg-danger-soft px-4 py-3 text-xs text-danger-text">
                    <strong>Covert Protocol Active:</strong> Citizen entered their silent Duress PIN. Tracking continues covertly. Do NOT call back openly or reveal monitoring.
                  </div>
                )}

                <div className="mt-5">
                  <LeafletMap
                    center={latestPing ? { lat: latestPing.lat, lng: latestPing.lng } : PAKISTAN_CENTER}
                    zoom={latestPing ? 15 : PAKISTAN_DEFAULT_ZOOM}
                    pings={selectedIncident.pings}
                    hazards={nearbyHazards}
                    duressMode={selectedIncident.duressTriggered}
                    className="h-[300px] w-full"
                  />
                  {latestPing && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                      <span className="font-mono tabular-nums">
                        Last ping: {formatCoords(latestPing.lat, latestPing.lng, 6)} (±{Math.round(latestPing.accuracy)}m)
                      </span>
                      <span className="font-mono text-[11px] truncate max-w-md">
                        {buildShareUrl(selectedIncident)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="mt-6 border-t border-subtle pt-5">
                  <h3 className="text-sm font-semibold text-ink">
                    Lifecycle State Machine
                  </h3>
                  <p className="mt-1 text-xs text-muted">
                    Allowed flow: CREATED → ACK_BY_CONTACT → DISPATCHED → RESOLVED (or FALSE_ALARM_REVIEW → RESOLVED).
                  </p>

                  {allowedNext.length === 0 ? (
                    <div className="mt-3 rounded-lg border border-healthy-border bg-healthy-soft px-4 py-3 text-xs text-healthy-text">
                      Incident is <strong className="font-mono">RESOLVED</strong>. Audit log is sealed.
                    </div>
                  ) : (
                    <div className="mt-3 space-y-3">
                      <div>
                        <label htmlFor="transition-note" className="block text-xs font-medium text-muted">
                          Responder note
                        </label>
                        <input
                          id="transition-note"
                          type="text"
                          value={transitionNote}
                          onChange={(e) => setTransitionNote(e.target.value)}
                          placeholder="Add unit assignment or dispatch confirmation note"
                          className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                        />
                      </div>

                      {transitionError ? (
                        <p className="text-xs text-danger-text">{transitionError}</p>
                      ) : null}

                      <div className="flex flex-wrap gap-2.5">
                        {allowedNext.map((nextStatus) => (
                          <button
                            key={nextStatus}
                            type="button"
                            onClick={() => handleTransition(nextStatus)}
                            className={`min-h-[40px] rounded-md border px-4 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                              nextStatus === 'RESOLVED'
                                ? 'border-healthy bg-healthy text-[#03150E] hover:opacity-90'
                                : nextStatus === 'FALSE_ALARM_REVIEW'
                                  ? 'border-warning-border bg-warning-soft text-warning-text hover:bg-warning/25'
                                  : 'border-accent-border bg-accent-soft text-accent hover:bg-accent/20'
                            }`}
                          >
                            Transition → {nextStatus}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {selectedIncident.dispatchBrief && (
                <div
                  data-testid="dispatch-brief-panel"
                  className="rounded-xl border border-subtle bg-surface p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-ink">
                          {selectedIncident.dispatchBrief.headline}
                        </h3>
                        <span
                          className={`font-mono text-[11px] font-semibold ${
                            selectedIncident.dispatchBrief.severityLevel === 'CRITICAL'
                              ? 'text-danger-text'
                              : selectedIncident.dispatchBrief.severityLevel === 'HIGH'
                                ? 'text-warning-text'
                                : 'text-healthy-text'
                          }`}
                        >
                          {selectedIncident.dispatchBrief.severityLevel}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-muted tabular-nums">
                        {selectedIncident.dispatchBrief.source === 'gemini'
                          ? `Structured JSON via ${selectedIncident.dispatchBrief.model || 'gemini-helium'}`
                          : 'Deterministic Template Brief (local fallback)'}
                        {' · '}
                        {formatPktTime(selectedIncident.dispatchBrief.generatedAt)}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleCopyDispatchMsg(selectedIncident.dispatchBrief!.dispatchMessage)}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded border border-subtle bg-canvas px-3 py-1 text-xs font-medium text-ink hover:bg-elevated cursor-pointer whitespace-nowrap"
                    >
                      {copiedDispatch ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-healthy" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                          Copy SMS/WhatsApp
                        </>
                      )}
                    </button>
                  </div>

                  {selectedIncident.dispatchBrief.errorNotice && (
                    <p className="mt-3 rounded border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning-text">
                      {selectedIncident.dispatchBrief.errorNotice}
                    </p>
                  )}

                  <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2">
                    <div>
                      <h4 className="text-xs font-semibold text-muted">Verified Incident Facts</h4>
                      <ul className="mt-2 space-y-1.5 text-sm text-ink-secondary list-disc pl-4">
                        {selectedIncident.dispatchBrief.verifiedFacts.map((fact, idx) => (
                          <li key={idx}>{fact}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h4 className="text-xs font-semibold text-muted">Recommended Checklist</h4>
                      <ul className="mt-2 space-y-1.5 text-sm text-ink-secondary list-disc pl-4">
                        {selectedIncident.dispatchBrief.recommendedChecklist.map((step, idx) => (
                          <li key={idx}>{step}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="mt-4 rounded-lg border border-subtle bg-canvas p-3.5">
                    <div className="text-xs font-medium text-muted">Dispatch Message</div>
                    <p className="mt-1 font-mono text-xs text-ink leading-relaxed">
                      {selectedIncident.dispatchBrief.dispatchMessage}
                    </p>
                  </div>
                </div>
              )}

              {selectedIncident.audioEvidence.length > 0 && (
                <div className="rounded-xl border border-subtle bg-surface p-6">
                  <h3 className="text-sm font-semibold text-ink">Audio Evidence Clips</h3>
                  <ul className="mt-3 divide-y divide-subtle">
                    {selectedIncident.audioEvidence.map((clip) => (
                      <li key={clip.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                        <span className="font-mono text-ink-secondary tabular-nums">
                          {formatPktTime(clip.recordedAt)} · {clip.durationSec}s · {clip.mimeType}
                        </span>
                        {clip.dataUrl ? (
                          <audio controls src={clip.dataUrl} className="h-8 max-w-full" />
                        ) : (
                          <span className="text-muted">Metadata logged</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Collapsible Immutable Audit Log & Sync Diagnostics */}
              <div className="rounded-xl border border-subtle bg-surface overflow-hidden">
                <button
                  type="button"
                  data-testid="toggle-console-audit"
                  aria-expanded={auditDiagnosticsOpen}
                  onClick={() => setAuditDiagnosticsOpen((v) => !v)}
                  className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left hover:bg-elevated/40 transition-colors cursor-pointer"
                >
                  <div>
                    <div className="text-sm font-semibold text-ink tabular-nums">
                      Audit Log &amp; Sync Diagnostics ({selectedIncident.auditLogs.length})
                    </div>
                    <div className="text-xs text-muted tabular-nums">
                      {dataBackendMode} · {selectedIncident.pings.filter((p) => p.syncedFromOffline).length} offline-synced pings
                    </div>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 text-muted transition-transform ${auditDiagnosticsOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>

                {auditDiagnosticsOpen && (
                  <div className="border-t border-subtle p-6">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-subtle text-muted">
                            <th className="py-2 pr-4 font-medium">Time (PKT)</th>
                            <th className="py-2 pr-4 font-medium">Transition</th>
                            <th className="py-2 pr-4 font-medium">Actor</th>
                            <th className="py-2 font-medium">Note</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-subtle">
                          {selectedIncident.auditLogs.map((entry) => (
                            <tr key={entry.id}>
                              <td className="py-2.5 pr-4 font-mono text-muted whitespace-nowrap tabular-nums">
                                {formatPktTime(entry.timestamp)}
                              </td>
                              <td className="py-2.5 pr-4 font-mono text-ink whitespace-nowrap">
                                {entry.from} → {entry.to}
                              </td>
                              <td className="py-2.5 pr-4 text-ink-secondary whitespace-nowrap">
                                {entry.actorName}
                              </td>
                              <td className="py-2.5 text-muted">{entry.note}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

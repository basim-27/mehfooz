import { useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink, Lock, MapPin, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { Incident } from '../types/mehfooz';
import { LeafletMap } from '../components/LeafletMap';
import { buildGoogleMapsLink, formatCoords } from '../lib/geo';
import { PAKISTAN_CENTER, PAKISTAN_DEFAULT_ZOOM, formatPktTime } from '../lib/pakistan';
import { STATUS_LABELS, isIncidentOpen, sortIncidentsByPriority } from '../lib/stateMachine';
import { fetchTrackIncidentRemote } from '../lib/dataService';

interface TrackPageProps {
  incidentId: string;
  token: string;
  incidents: Incident[];
  onBack: () => void;
  onSelectTrack: (incident: Incident) => void;
  onOpenManualLink: (incidentId: string, token: string) => void;
}

export function TrackPage({
  incidentId,
  token,
  incidents,
  onBack,
  onSelectTrack,
  onOpenManualLink,
}: TrackPageProps) {
  const localMatch = incidentId ? incidents.find((i) => i.id === incidentId) ?? null : null;
  const [remoteIncident, setRemoteIncident] = useState<Incident | null>(null);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);

  useEffect(() => {
    if (localMatch || !incidentId || !token) return;
    let active = true;
    setLoadingRemote(true);
    void fetchTrackIncidentRemote(incidentId, token)
      .then((found) => {
        if (active) setRemoteIncident(found);
      })
      .finally(() => {
        if (active) setLoadingRemote(false);
      });
    return () => {
      active = false;
    };
  }, [localMatch, incidentId, token]);

  const sortedIncidents = sortIncidentsByPriority(incidents);
  const defaultLocalIncident = !incidentId ? sortedIncidents[0] ?? null : null;

  const handleLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    const trimmed = manualInput.trim();
    if (!trimmed) {
      setLookupError('Paste a Mehfooz tracking link to open it.');
      return;
    }
    try {
      const url = trimmed.startsWith('http')
        ? new URL(trimmed)
        : new URL(trimmed.startsWith('/') ? trimmed : `/${trimmed}`, 'https://mehfooz.local');
      const idPart = url.pathname.replace(/^\/?track\//, '').split('/')[0] || '';
      const tokenPart = url.searchParams.get('token') || '';
      if (!idPart || !tokenPart) {
        setLookupError('Link must include an incident ID and ?token= parameter.');
        return;
      }
      onOpenManualLink(decodeURIComponent(idPart), tokenPart);
    } catch {
      setLookupError('Enter a valid Mehfooz /track/<id>?token=<token> link.');
    }
  };

  // Top-level "Track" view when no specific URL ID was passed
  if (!incidentId) {
    if (!defaultLocalIncident) {
      return (
        <div className="mx-auto max-w-2xl px-4 py-12 pb-24 sm:px-6">
          <div className="rounded-xl border border-subtle bg-surface p-8 text-center">
            <MapPin className="mx-auto h-8 w-8 text-accent" aria-hidden="true" />
            <h1 className="mt-4 text-xl font-semibold text-ink">Live SOS Tracking</h1>
            <p className="mt-2 text-sm text-muted">
              No active SOS incidents on this device yet. Trigger SOS from Home or paste a shared tracking link below.
            </p>

            <form onSubmit={handleLookupSubmit} className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              <input
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Paste /track/...?token=... link"
                className="flex-1 rounded-lg border border-subtle bg-canvas px-3.5 py-2.5 text-xs font-mono text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />
              <button
                type="submit"
                className="min-h-[40px] rounded-lg border border-accent bg-accent px-4 py-2 text-xs font-semibold text-accent-fg hover:bg-accent-hover cursor-pointer whitespace-nowrap"
              >
                Open Link
              </button>
            </form>
            {lookupError ? <p className="mt-2 text-xs text-warning-text">{lookupError}</p> : null}

            <button
              type="button"
              onClick={onBack}
              className="mt-6 inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-subtle bg-canvas px-4 py-2 text-xs font-medium text-ink hover:bg-elevated cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Home
            </button>
          </div>
        </div>
      );
    }

    const latest = defaultLocalIncident.pings[defaultLocalIncident.pings.length - 1];
    return (
      <div className="mx-auto max-w-5xl px-4 py-6 pb-24 sm:px-6 md:pb-10 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-subtle pb-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">Live Tracking</h1>
            <p className="mt-1 text-xs text-muted">
              Showing {defaultLocalIncident.reporterName} ({STATUS_LABELS[defaultLocalIncident.status]})
            </p>
          </div>
          {sortedIncidents.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {sortedIncidents.slice(0, 4).map((inc) => (
                <button
                  key={inc.id}
                  type="button"
                  onClick={() => onSelectTrack(inc)}
                  className="rounded-md border border-subtle bg-surface px-3 py-1.5 text-xs text-ink hover:border-accent-border cursor-pointer"
                >
                  {inc.reporterName} · {inc.status}
                </button>
              ))}
            </div>
          )}
        </div>

        <LeafletMap
          center={latest ? { lat: latest.lat, lng: latest.lng } : PAKISTAN_CENTER}
          zoom={latest ? 15 : PAKISTAN_DEFAULT_ZOOM}
          pings={defaultLocalIncident.pings}
          duressMode={defaultLocalIncident.duressTriggered}
          className="h-[380px] w-full"
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-subtle bg-surface p-4">
            <div className="text-xs text-muted">Latest Coordinates</div>
            <div className="mt-1 font-mono text-sm font-medium text-ink tabular-nums">
              {latest ? formatCoords(latest.lat, latest.lng, 6) : 'Pending GPS fix'}
            </div>
          </div>
          <div className="rounded-lg border border-subtle bg-surface p-4">
            <div className="text-xs text-muted">Breadcrumb Pings</div>
            <div className="mt-1 font-mono text-sm font-medium text-ink tabular-nums">
              {defaultLocalIncident.pings.length} recorded
            </div>
          </div>
          <div className="rounded-lg border border-subtle bg-surface p-4">
            <div className="text-xs text-muted">Share View</div>
            <button
              type="button"
              onClick={() => onSelectTrack(defaultLocalIncident)}
              className="mt-1 text-xs font-semibold text-accent hover:underline cursor-pointer"
            >
              Open Token-Verified Share View →
            </button>
          </div>
        </div>
      </div>
    );
  }

  const incident = localMatch ?? remoteIncident;
  const isTokenValid = Boolean(incident && token && incident.shareToken === token);
  const isExpired = incident ? new Date(incident.expiresAt).getTime() < Date.now() : true;

  if (loadingRemote) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center text-sm text-muted">
        Verifying tracking token…
      </div>
    );
  }

  if (!incident || !isTokenValid || isExpired) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
        <div className="rounded-xl border border-subtle bg-surface p-8 text-center">
          <Lock className="mx-auto h-8 w-8 text-warning" aria-hidden="true" />
          <h1 className="mt-4 text-xl font-semibold text-ink">
            {!incident
              ? 'Tracking link not found'
              : !isTokenValid
                ? 'Invalid tracking token'
                : 'Tracking link expired'}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {!incident
              ? 'No matching incident exists in Supabase or this browser workspace.'
              : !isTokenValid
                ? 'The provided share token does not match this incident record.'
                : 'Read-only tracking links expire automatically 2 hours after SOS creation.'}
          </p>
          <button
            type="button"
            onClick={onBack}
            className="mt-6 inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-accent-border bg-accent-soft px-4 py-2 text-xs font-medium text-accent hover:bg-accent/20 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  const latestPing = incident.pings[incident.pings.length - 1];
  const open = isIncidentOpen(incident.status);
  const expiresInMin = Math.max(
    0,
    Math.round((new Date(incident.expiresAt).getTime() - Date.now()) / 60_000)
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 pb-24 sm:px-6 md:pb-10">
      <button
        type="button"
        onClick={onBack}
        className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink cursor-pointer"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back
      </button>

      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-subtle pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-ink">
              Live Tracking: {incident.reporterName}
            </h1>
            {open ? (
              <span
                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-xs font-semibold ${
                  incident.duressTriggered
                    ? 'animate-duress-badge text-ink'
                    : 'bg-danger-soft text-danger-text border border-danger-border'
                }`}
              >
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                {incident.duressTriggered ? 'DURESS ALERT' : STATUS_LABELS[incident.status]}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded bg-healthy-soft border border-healthy-border px-2 py-0.5 font-mono text-xs font-semibold text-healthy-text">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Resolved
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-muted">
            Read-only shared view · Token verified · Expires in{' '}
            <span className="font-mono tabular-nums">{expiresInMin}m</span>
          </p>
        </div>

        {latestPing && (
          <a
            href={buildGoogleMapsLink(latestPing.lat, latestPing.lng)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-accent-border bg-accent-soft px-3.5 py-1.5 text-xs font-medium text-accent hover:bg-accent/20"
          >
            Open in Google Maps
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        )}
      </div>

      <LeafletMap
        center={latestPing ? { lat: latestPing.lat, lng: latestPing.lng } : PAKISTAN_CENTER}
        zoom={latestPing ? 15 : PAKISTAN_DEFAULT_ZOOM}
        pings={incident.pings}
        duressMode={incident.duressTriggered}
        className="h-[420px] w-full"
      />

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-subtle bg-surface p-4">
          <div className="text-xs text-muted">Latest Coordinates</div>
          <div className="mt-1 font-mono text-sm font-medium text-ink tabular-nums">
            {latestPing ? formatCoords(latestPing.lat, latestPing.lng, 6) : 'Pending GPS fix'}
          </div>
        </div>
        <div className="rounded-lg border border-subtle bg-surface p-4">
          <div className="text-xs text-muted">Breadcrumb Pings</div>
          <div className="mt-1 font-mono text-sm font-medium text-ink tabular-nums">
            {incident.pings.length} recorded
          </div>
        </div>
        <div className="rounded-lg border border-subtle bg-surface p-4">
          <div className="text-xs text-muted">Offline-Synced Pings</div>
          <div className="mt-1 font-mono text-sm font-medium text-healthy-text tabular-nums">
            {incident.pings.filter((p) => p.syncedFromOffline).length} flushed
          </div>
        </div>
      </div>

      <div className="mt-6 rounded-xl border border-subtle bg-surface p-5">
        <h2 className="text-sm font-semibold text-ink">Recent GPS Breadcrumbs (PKT)</h2>
        {incident.pings.length === 0 ? (
          <p className="mt-3 text-xs text-muted">No GPS pings recorded yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-subtle text-muted">
                  <th className="py-2 pr-4 font-medium">Time (PKT)</th>
                  <th className="py-2 pr-4 font-medium">Coordinates</th>
                  <th className="py-2 pr-4 font-medium">Accuracy</th>
                  <th className="py-2 font-medium">Delivery</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {[...incident.pings].reverse().slice(0, 12).map((ping) => (
                  <tr key={ping.id}>
                    <td className="py-2 pr-4 font-mono text-muted tabular-nums">
                      {formatPktTime(ping.timestamp)}
                    </td>
                    <td className="py-2 pr-4 font-mono text-ink tabular-nums">
                      {formatCoords(ping.lat, ping.lng, 6)}
                    </td>
                    <td className="py-2 pr-4 font-mono text-ink-secondary tabular-nums">
                      ±{Math.round(ping.accuracy)}m
                    </td>
                    <td className={`py-2 ${ping.syncedFromOffline ? 'text-healthy-text' : 'text-muted'}`}>
                      {ping.syncedFromOffline ? 'Synced from Offline Queue' : 'Live'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

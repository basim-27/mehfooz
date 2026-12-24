import { Suspense, lazy, useMemo, useState } from 'react';
import { Crosshair, Plus, X } from 'lucide-react';
import type { HazardCategory, HazardDedupeResult, HazardReport } from '../types/mehfooz';
import { formatCoords } from '../lib/geo';
import { PAKISTAN_CENTER, PAKISTAN_DEFAULT_ZOOM, formatPktDateTime } from '../lib/pakistan';
import type { LiveGeoCoords } from '../pages/ProtectPage';

const LeafletMap = lazy(() =>
  import('./LeafletMap').then((m) => ({ default: m.LeafletMap }))
);

interface ReportHazardModalProps {
  hazards: HazardReport[];
  currentCoords: LiveGeoCoords | null;
  onReportHazard: (params: {
    category: HazardCategory;
    title: string;
    description: string;
    lat: number;
    lng: number;
  }) => HazardDedupeResult;
  onClose: () => void;
}

const CATEGORIES: Array<{ value: HazardCategory; label: string }> = [
  { value: 'ACCIDENT', label: 'Accident' },
  { value: 'FIRE', label: 'Fire' },
  { value: 'MEDICAL', label: 'Medical' },
  { value: 'STREET_HAZARD', label: 'Street Hazard' },
  { value: 'FLOOD', label: 'Flood' },
];

export function ReportHazardModal({
  hazards,
  currentCoords,
  onReportHazard,
  onClose,
}: ReportHazardModalProps) {
  const [category, setCategory] = useState<HazardCategory>('STREET_HAZARD');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [pickedCoords, setPickedCoords] = useState<{ lat: number; lng: number } | null>(
    currentCoords ? { lat: currentCoords.lat, lng: currentCoords.lng } : null
  );
  const [selectedHazardId, setSelectedHazardId] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<HazardDedupeResult | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const recentHazards = useMemo(
    () => hazards.filter((h) => h.status !== 'RESOLVED').slice(0, 8),
    [hazards]
  );

  const mapCenter = currentCoords
    ? { lat: currentCoords.lat, lng: currentCoords.lng }
    : pickedCoords ?? PAKISTAN_CENTER;
  const mapZoom = currentCoords || pickedCoords ? 14 : PAKISTAN_DEFAULT_ZOOM;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!title.trim()) {
      setFormError('Please enter a brief hazard title.');
      return;
    }
    if (!pickedCoords) {
      setFormError('Tap on the map or use your current GPS location first.');
      return;
    }

    const result = onReportHazard({
      category,
      title: title.trim(),
      description: description.trim() || 'Citizen hazard report submitted from Home.',
      lat: pickedCoords.lat,
      lng: pickedCoords.lng,
    });

    setLastResult(result);
    setSelectedHazardId(result.hazard.id);
    setTitle('');
    setDescription('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-hazard-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-subtle bg-surface p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-subtle pb-4">
          <div>
            <h2 id="report-hazard-title" className="text-lg font-semibold text-ink">
              Report Nearby Hazard
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Duplicate reports of the same hazard within 150m &amp; 30 minutes are automatically merged.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close hazard report dialog"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-subtle bg-canvas text-muted hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {lastResult && (
          <div
            role="status"
            className={`mt-4 rounded-lg border px-4 py-3 text-xs ${
              lastResult.action === 'MERGED'
                ? 'border-healthy-border bg-healthy-soft text-healthy-text'
                : 'border-warning-border bg-warning-soft text-warning-text'
            }`}
          >
            {lastResult.action === 'MERGED' ? (
              <>
                <strong>Merged with existing hazard</strong> ({lastResult.distanceMeters}m away) —{' '}
                {lastResult.hazard.reportCount} reports ({lastResult.hazard.status}).
              </>
            ) : (
              <>
                <strong>Hazard submitted:</strong> {lastResult.hazard.title} ({lastResult.hazard.status}).
              </>
            )}
          </div>
        )}

        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-3">
            <Suspense
              fallback={
                <div className="flex h-[300px] items-center justify-center rounded-lg border border-subtle bg-canvas text-xs text-muted">
                  Loading map…
                </div>
              }
            >
              <LeafletMap
                center={mapCenter}
                zoom={mapZoom}
                hazards={recentHazards}
                selectedHazardId={selectedHazardId}
                onSelectHazard={(id) => setSelectedHazardId(id)}
                pickedCoords={pickedCoords}
                onMapClick={(lat, lng) => setPickedCoords({ lat, lng })}
                showDedupeRadius
                className="h-[300px] w-full"
              />
            </Suspense>

            {recentHazards.length > 0 && (
              <div className="rounded-lg border border-subtle bg-canvas p-3">
                <div className="text-xs font-medium text-muted">
                  Active local hazards ({recentHazards.length})
                </div>
                <ul className="mt-2 divide-y divide-subtle">
                  {recentHazards.slice(0, 4).map((hazard) => (
                    <li key={hazard.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-medium text-ink">{hazard.title}</span>
                        <span className="ml-2 font-mono text-[11px] text-muted">
                          {hazard.category} · {hazard.reportCount}x
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-faint tabular-nums">
                        {formatPktDateTime(hazard.lastReportedAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <form onSubmit={handleSubmit} className="lg:col-span-5 space-y-4">
            <div>
              <label htmlFor="modal-hazard-category" className="block text-xs font-medium text-muted">
                Category
              </label>
              <select
                id="modal-hazard-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as HazardCategory)}
                className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3 py-2.5 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="modal-hazard-title" className="block text-xs font-medium text-muted">
                What happened?
              </label>
              <input
                id="modal-hazard-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Fallen power line or road blockage"
                className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3 py-2.5 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>

            <div>
              <label htmlFor="modal-hazard-desc" className="block text-xs font-medium text-muted">
                Details (optional)
              </label>
              <textarea
                id="modal-hazard-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Nearby landmark or safety warning"
                className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3 py-2 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>

            <div className="rounded-lg border border-subtle bg-canvas px-3.5 py-2.5">
              <div className="flex items-center justify-between text-xs text-muted">
                <span>Location pin</span>
                {currentCoords && (
                  <button
                    type="button"
                    onClick={() => setPickedCoords({ lat: currentCoords.lat, lng: currentCoords.lng })}
                    className="inline-flex items-center gap-1 text-accent hover:underline cursor-pointer"
                  >
                    <Crosshair className="h-3 w-3" aria-hidden="true" />
                    Use my GPS
                  </button>
                )}
              </div>
              <div className="mt-1 font-mono text-xs text-ink tabular-nums">
                {pickedCoords
                  ? formatCoords(pickedCoords.lat, pickedCoords.lng, 5)
                  : 'Click anywhere on the map to place pin'}
              </div>
            </div>

            {formError ? <p className="text-xs text-warning-text">{formError}</p> : null}

            <button
              type="submit"
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-accent bg-accent px-4 py-2.5 text-sm font-semibold text-accent-fg hover:bg-accent-hover transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Submit Hazard Report
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

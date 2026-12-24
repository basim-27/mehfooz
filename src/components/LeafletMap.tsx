import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { GpsPing, HazardCategory, HazardReport } from '../types/mehfooz';
import { DEDUPE_RADIUS_METERS } from '../lib/geo';
import { PAKISTAN_CENTER, PAKISTAN_DEFAULT_ZOOM, formatPktTime } from '../lib/pakistan';

interface LeafletMapProps {
  center?: { lat: number; lng: number };
  zoom?: number;
  hazards?: HazardReport[];
  selectedHazardId?: string | null;
  onSelectHazard?: (hazardId: string) => void;
  pings?: GpsPing[];
  duressMode?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  onMapClick?: (lat: number, lng: number) => void;
  showDedupeRadius?: boolean;
  className?: string;
}

const CATEGORY_COLORS: Record<HazardCategory, string> = {
  FIRE: '#EF4444',
  ACCIDENT: '#F59E0B',
  MEDICAL: '#EF4444',
  STREET_HAZARD: '#F59E0B',
  FLOOD: '#22D3EE',
};

const CATEGORY_SVG_PATHS: Record<HazardCategory, string> = {
  FIRE: '<path d="M12 2c1 4-2 6-2 9a4 4 0 0 0 8 0c0-3-2-6-6-9z" fill="currentColor"/>',
  ACCIDENT: '<path d="M12 3L2 20h20L12 3zm1 13h-2v-2h2v2zm0-4h-2V8h2v4z" fill="currentColor"/>',
  MEDICAL: '<path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6V4z" fill="currentColor"/>',
  STREET_HAZARD: '<path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm1 14h-2v-2h2zm0-4h-2V7h2z" fill="currentColor"/>',
  FLOOD: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z" fill="currentColor"/>',
};

function escapeHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isValidCoord(lat: unknown, lng: unknown): lat is number {
  return typeof lat === 'number' && Number.isFinite(lat) && typeof lng === 'number' && Number.isFinite(lng);
}

export function LeafletMap({
  center = PAKISTAN_CENTER,
  zoom = PAKISTAN_DEFAULT_ZOOM,
  hazards = [],
  selectedHazardId = null,
  onSelectHazard,
  pings = [],
  duressMode = false,
  pickedCoords = null,
  onMapClick,
  showDedupeRadius = false,
  className = 'h-[420px] w-full',
}: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const tileErrorsRef = useRef(0);
  const onMapClickRef = useRef(onMapClick);
  const onSelectHazardRef = useRef(onSelectHazard);
  const [mapInitFailed, setMapInitFailed] = useState(false);
  const [tilesOffline, setTilesOffline] = useState(false);

  onMapClickRef.current = onMapClick;
  onSelectHazardRef.current = onSelectHazard;

  const safeCenter = isValidCoord(center?.lat, center?.lng) ? center : PAKISTAN_CENTER;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    let map: L.Map | null = null;
    let resizeTimer: number | null = null;

    try {
      map = L.map(el, {
        center: [safeCenter.lat, safeCenter.lng],
        zoom,
        zoomControl: true,
        attributionControl: true,
      });

      const tileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      });

      tileLayer.on('tileerror', () => {
        tileErrorsRef.current += 1;
        if (tileErrorsRef.current >= 3) {
          setTilesOffline(true);
        }
      });

      tileLayer.on('tileload', () => {
        if (tileErrorsRef.current > 0) {
          tileErrorsRef.current = 0;
          setTilesOffline(false);
        }
      });

      tileLayer.addTo(map);

      const group = L.layerGroup().addTo(map);
      map.on('click', (event: L.LeafletMouseEvent) => {
        if (onMapClickRef.current && isValidCoord(event.latlng?.lat, event.latlng?.lng)) {
          onMapClickRef.current(
            Number(event.latlng.lat.toFixed(6)),
            Number(event.latlng.lng.toFixed(6))
          );
        }
      });

      mapRef.current = map;
      layerGroupRef.current = group;

      resizeTimer = window.setTimeout(() => {
        try {
          map?.invalidateSize();
        } catch {
          // Ignore size invalidation if container detached
        }
      }, 150);
    } catch {
      setMapInitFailed(true);
    }

    return () => {
      if (resizeTimer !== null) {
        window.clearTimeout(resizeTimer);
      }
      if (map) {
        try {
          map.remove();
        } catch {
          // Ignore teardown errors
        }
      }
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isValidCoord(safeCenter.lat, safeCenter.lng)) return;
    try {
      map.setView([safeCenter.lat, safeCenter.lng], zoom, { animate: true });
    } catch {
      // Ignore view update errors
    }
  }, [safeCenter.lat, safeCenter.lng, zoom]);

  useEffect(() => {
    const group = layerGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;

    try {
      group.clearLayers();

      const validPings = pings.filter((p) => isValidCoord(p?.lat, p?.lng));
      if (validPings.length > 0) {
        const latLngs: L.LatLngExpression[] = validPings.map((p) => [p.lat, p.lng]);
        const lineColor = duressMode ? '#EF4444' : '#10B981';

        if (validPings.length > 1) {
          L.polyline(latLngs, {
            color: lineColor,
            weight: 3,
            opacity: 0.9,
            dashArray: duressMode ? '6 4' : undefined,
          }).addTo(group);
        }

        validPings.forEach((ping, idx) => {
          const isLast = idx === validPings.length - 1;
          L.circleMarker([ping.lat, ping.lng], {
            radius: isLast ? 8 : 4,
            color: '#090C12',
            weight: 2,
            fillColor: isLast ? (duressMode ? '#EF4444' : '#10B981') : '#94A3B8',
            fillOpacity: isLast ? 1 : 0.85,
          })
            .bindPopup(
              `<div style="font-size:12px;line-height:1.45;">
                <div style="font-weight:600;color:#F8FAFC;">${isLast ? 'Latest GPS Ping' : `Breadcrumb #${idx + 1}`}</div>
                <div style="font-family:monospace;color:#CBD5E1;margin-top:2px;font-variant-numeric:tabular-nums;">${ping.lat.toFixed(5)}, ${ping.lng.toFixed(5)}</div>
                <div style="color:#94A3B8;margin-top:2px;">Accuracy ±${Math.round(Number(ping.accuracy) || 0)}m${ping.syncedFromOffline ? ' · Synced Offline' : ''}</div>
                <div style="color:#94A3B8;">${escapeHtml(formatPktTime(ping.timestamp))}</div>
              </div>`
            )
            .addTo(group);
        });
      }

      hazards.forEach((hazard) => {
        if (!isValidCoord(hazard?.lat, hazard?.lng)) return;
        const isVerified = hazard.status === 'VERIFIED_CLUSTER';
        const isResolved = hazard.status === 'RESOLVED';
        const isSelected = hazard.id === selectedHazardId;
        const baseColor = isResolved || isVerified
          ? '#10B981'
          : CATEGORY_COLORS[hazard.category] || '#F59E0B';
        const size = isSelected ? 36 : isVerified ? 32 : 28;

        if (showDedupeRadius && !isResolved) {
          L.circle([hazard.lat, hazard.lng], {
            radius: DEDUPE_RADIUS_METERS,
            color: isVerified ? '#10B981' : '#F59E0B',
            weight: 1,
            dashArray: '4 4',
            fillColor: isVerified ? '#10B981' : '#F59E0B',
            fillOpacity: 0.08,
          }).addTo(group);
        }

        const iconSvg = CATEGORY_SVG_PATHS[hazard.category] || CATEGORY_SVG_PATHS.STREET_HAZARD;
        const icon = L.divIcon({
          className: 'mehfooz-hazard-marker',
          html: `<div style="position:relative;width:${size}px;height:${size}px;border-radius:9999px;background:#111622;border:2px solid ${baseColor};display:flex;align-items:center;justify-content:center;color:${baseColor};box-shadow:0 4px 12px rgba(0,0,0,0.6);">
            <svg width="${Math.round(size * 0.5)}" height="${Math.round(size * 0.5)}" viewBox="0 0 24 24">${iconSvg}</svg>
            ${hazard.reportCount > 1 ? `<span style="position:absolute;top:-6px;right:-6px;min-width:18px;height:18px;border-radius:9999px;background:${baseColor};color:#090C12;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;padding:0 4px;border:1px solid #090C12;">${hazard.reportCount}</span>` : ''}
          </div>`,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        });

        const marker = L.marker([hazard.lat, hazard.lng], { icon }).addTo(group);
        marker.bindPopup(
          `<div style="min-width:190px;font-size:12px;line-height:1.45;">
            <div style="font-weight:600;color:#F8FAFC;">${escapeHtml(hazard.title)}</div>
            <div style="color:${baseColor};font-weight:600;margin-top:2px;">${escapeHtml(hazard.category.replace('_', ' '))} · ${escapeHtml(hazard.status)}</div>
            <div style="color:#CBD5E1;margin-top:4px;">${escapeHtml(hazard.description)}</div>
            <div style="color:#94A3B8;font-family:monospace;margin-top:6px;">Reports: ${hazard.reportCount} · Verifiers: ${hazard.verifiedBy.length}</div>
          </div>`
        );
        marker.on('click', () => {
          if (onSelectHazardRef.current) {
            onSelectHazardRef.current(hazard.id);
          }
        });
      });

      if (pickedCoords && isValidCoord(pickedCoords.lat, pickedCoords.lng)) {
        L.circle([pickedCoords.lat, pickedCoords.lng], {
          radius: DEDUPE_RADIUS_METERS,
          color: '#22D3EE',
          weight: 1,
          dashArray: '3 3',
          fillColor: '#22D3EE',
          fillOpacity: 0.08,
        }).addTo(group);

        const pinIcon = L.divIcon({
          className: 'mehfooz-pick-marker',
          html: `<div style="width:20px;height:20px;border-radius:9999px;background:#22D3EE;border:3px solid #090C12;box-shadow:0 2px 8px rgba(0,0,0,0.6);"></div>`,
          iconSize: [20, 20],
          iconAnchor: [10, 10],
        });
        L.marker([pickedCoords.lat, pickedCoords.lng], { icon: pinIcon }).addTo(group);
      }
    } catch {
      setMapInitFailed(true);
    }
  }, [hazards, selectedHazardId, pings, duressMode, pickedCoords, showDedupeRadius]);

  if (mapInitFailed) {
    return (
      <div
        data-testid="leaflet-map-fallback"
        className={`flex flex-col items-center justify-center rounded-lg border border-subtle bg-canvas p-6 text-center ${className}`}
      >
        <div className="text-sm font-medium text-ink">Map renderer unavailable</div>
        <p className="mt-1 max-w-sm text-xs text-muted">
          All coordinates, GPS pings, and hazard deduplication remain active in the lists below.
        </p>
        <div className="mt-3 font-mono text-xs text-ink-secondary tabular-nums">
          Center: {safeCenter.lat.toFixed(5)}, {safeCenter.lng.toFixed(5)} · {hazards.length} hazards · {pings.length} pings
        </div>
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden rounded-lg border border-subtle bg-canvas ${className}`}>
      <div data-testid="leaflet-map" ref={containerRef} className="h-full w-full" />
      {tilesOffline && (
        <div className="pointer-events-none absolute top-2 right-2 z-[400] rounded border border-warning-border bg-surface/95 px-2.5 py-1 text-[11px] text-warning-text">
          Map tiles offline — pins &amp; trail still active
        </div>
      )}
    </div>
  );
}

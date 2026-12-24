import type { HazardCategory, HazardDedupeResult, HazardReport } from '../types/mehfooz';
import {
  PAKISTAN_CENTER,
  formatPktDateTime,
  normalizePakistanPhone,
} from './pakistan';

export const DEDUPE_RADIUS_METERS = 150;
export const DEDUPE_WINDOW_MINUTES = 30;
export { PAKISTAN_CENTER };

const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Pure Haversine great-circle distance in meters between two WGS84 coordinates.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const rLat1 = toRadians(lat1);
  const rLat2 = toRadians(lat2);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

export interface NewHazardInput {
  id: string;
  category: HazardCategory;
  title: string;
  description: string;
  lat: number;
  lng: number;
  reporterId: string;
  nowIso?: string;
}

/**
 * Pure Haversine deduplication rule:
 * When a new hazard is within 150m AND 30 minutes of an existing open hazard
 * of the same category, do NOT create a duplicate marker—increment reportCount,
 * append reporterId to verifiedBy[], and upgrade status to VERIFIED_CLUSTER when reportCount >= 2.
 */
export function evaluateHazardDeduplication(
  existingHazards: HazardReport[],
  input: NewHazardInput,
  radiusMeters = DEDUPE_RADIUS_METERS,
  windowMinutes = DEDUPE_WINDOW_MINUTES
): HazardDedupeResult {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const nowMs = new Date(nowIso).getTime();

  let bestMatch: { hazard: HazardReport; distance: number; minutesDelta: number } | null = null;

  for (const hazard of existingHazards) {
    if (hazard.status === 'RESOLVED') continue;
    if (hazard.category !== input.category) continue;

    const lastMs = new Date(hazard.lastReportedAt || hazard.createdAt).getTime();
    const minutesDelta = Math.abs(nowMs - lastMs) / 60_000;
    if (minutesDelta > windowMinutes) continue;

    const distance = haversineDistanceMeters(hazard.lat, hazard.lng, input.lat, input.lng);
    if (distance <= radiusMeters) {
      if (!bestMatch || distance < bestMatch.distance) {
        bestMatch = { hazard, distance, minutesDelta };
      }
    }
  }

  if (bestMatch) {
    const existing = bestMatch.hazard;
    const alreadyVerifiedBy = existing.verifiedBy.includes(input.reporterId);
    const updatedVerifiedBy = alreadyVerifiedBy
      ? existing.verifiedBy
      : [...existing.verifiedBy, input.reporterId];
    const nextReportCount = existing.reportCount + 1;
    const nextStatus = nextReportCount >= 2 ? 'VERIFIED_CLUSTER' : existing.status;

    const merged: HazardReport = {
      ...existing,
      reportCount: nextReportCount,
      verifiedBy: updatedVerifiedBy,
      status: nextStatus,
      updatedAt: nowIso,
      lastReportedAt: nowIso,
    };

    return {
      action: 'MERGED',
      hazard: merged,
      distanceMeters: Math.round(bestMatch.distance),
      minutesDelta: Math.round(bestMatch.minutesDelta),
    };
  }

  const created: HazardReport = {
    id: input.id,
    category: input.category,
    title: input.title.trim(),
    description: input.description.trim(),
    lat: input.lat,
    lng: input.lng,
    status: 'UNVERIFIED',
    reportCount: 1,
    verifiedBy: [input.reporterId],
    createdAt: nowIso,
    updatedAt: nowIso,
    lastReportedAt: nowIso,
  };

  return {
    action: 'CREATED',
    hazard: created,
  };
}

export function formatCoords(lat: number, lng: number, precision = 5): string {
  return `${lat.toFixed(precision)}, ${lng.toFixed(precision)}`;
}

export function estimateWalkingMinutes(distanceMeters: number): number {
  return Math.max(1, Math.round(distanceMeters / 80));
}

export function buildGoogleMapsLink(lat: number, lng: number): string {
  return `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function buildSmsFallbackMessage(params: {
  reporterName: string;
  lat: number | null;
  lng: number | null;
  timestampIso: string;
  duress?: boolean;
  shareUrl?: string;
}): string {
  const hasCoords =
    typeof params.lat === 'number' &&
    Number.isFinite(params.lat) &&
    typeof params.lng === 'number' &&
    Number.isFinite(params.lng);

  const bodyLines = [
    params.duress ? 'URGENT DURESS SOS ALERT (Mehfooz PK)' : 'SOS EMERGENCY ALERT (Mehfooz PK)',
    `From: ${params.reporterName || 'Citizen'}`,
    hasCoords
      ? `Coords: ${params.lat!.toFixed(6)}, ${params.lng!.toFixed(6)}`
      : 'Coords: GPS acquiring',
  ];
  if (hasCoords) {
    bodyLines.push(`Map: ${buildGoogleMapsLink(params.lat!, params.lng!)}`);
  }
  bodyLines.push(`Time (PKT): ${formatPktDateTime(params.timestampIso)}`);
  if (params.shareUrl) {
    bodyLines.push(`Live Track: ${params.shareUrl}`);
  }
  return bodyLines.join('\n');
}

export function buildSmsFallbackUri(params: {
  phone?: string;
  reporterName: string;
  lat: number | null;
  lng: number | null;
  timestampIso: string;
  duress?: boolean;
  shareUrl?: string;
}): string {
  const encodedBody = encodeURIComponent(buildSmsFallbackMessage(params));
  const sanitizedPhone = normalizePakistanPhone(params.phone ?? '');
  return `sms:${sanitizedPhone}?body=${encodedBody}`;
}

export function offsetCoordinates(
  lat: number,
  lng: number,
  metersNorth: number,
  metersEast: number
): { lat: number; lng: number } {
  const dLat = metersNorth / 111_111;
  const dLng = metersEast / (111_111 * Math.cos(toRadians(lat)));
  return {
    lat: Number((lat + dLat).toFixed(6)),
    lng: Number((lng + dLng).toFixed(6)),
  };
}

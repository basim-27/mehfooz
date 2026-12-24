export type IncidentStatus =
  | 'CREATED'
  | 'ACK_BY_CONTACT'
  | 'DISPATCHED'
  | 'FALSE_ALARM_REVIEW'
  | 'RESOLVED';

export type IncidentTrigger =
  | 'MANUAL_SOS'
  | 'SAFE_WALK_EXPIRED'
  | 'SILENT_DURESS'
  | 'DEVICE_STOLEN';

export type HazardCategory =
  | 'ACCIDENT'
  | 'FIRE'
  | 'MEDICAL'
  | 'STREET_HAZARD'
  | 'FLOOD';

export type HazardStatus = 'UNVERIFIED' | 'VERIFIED_CLUSTER' | 'RESOLVED';

export type DataBackendMode = 'SUPABASE_LIVE' | 'DEMO_LOCAL_MODE';

export type AppMode = 'DEMO_LOCAL_MODE' | 'LIVE_GOOGLE_APIS';

export interface DeviceMetadata {
  model: string;
  imei1: string;
  imei2: string;
  carrier: string;
}

export interface GpsPing {
  id: string;
  incidentId: string;
  lat: number;
  lng: number;
  accuracy: number;
  timestamp: string;
  syncedFromOffline?: boolean;
  source?: 'gps' | 'fallback';
}

export interface AuditLogEntry {
  id: string;
  from: IncidentStatus | 'INITIAL' | 'DEVICE_STOLEN';
  to: IncidentStatus | 'DEVICE_STOLEN';
  actorUid: string;
  actorName: string;
  note: string;
  timestamp: string;
}

export interface AudioEvidence {
  id: string;
  incidentId: string;
  durationSec: number;
  mimeType: string;
  sizeBytes: number;
  recordedAt: string;
  dataUrl?: string;
}

export interface DispatchBrief {
  headline: string;
  severityLevel: 'CRITICAL' | 'HIGH' | 'MODERATE';
  verifiedFacts: string[];
  recommendedChecklist: string[];
  dispatchMessage: string;
  generatedAt: string;
  source: 'gemini' | 'template_fallback';
  model?: string;
  errorNotice?: string;
}

export interface Incident {
  id: string;
  reporterId: string;
  reporterName: string;
  trigger: IncidentTrigger;
  status: IncidentStatus;
  duressTriggered: boolean;
  duressTriggeredAt?: string;
  gpsFrozen?: boolean;
  frozenAt?: string;
  deviceSnapshot?: DeviceMetadata;
  note: string;
  destinationLabel?: string;
  shareToken: string;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  pings: GpsPing[];
  audioEvidence: AudioEvidence[];
  auditLogs: AuditLogEntry[];
  dispatchBrief?: DispatchBrief;
}

export interface HazardReport {
  id: string;
  category: HazardCategory;
  title: string;
  description: string;
  lat: number;
  lng: number;
  status: HazardStatus;
  reportCount: number;
  verifiedBy: string[];
  createdAt: string;
  updatedAt: string;
  lastReportedAt: string;
}

export interface TrustedContact {
  id: string;
  name: string;
  relation: string;
  phone: string;
  priority: number;
}

export interface SafeWalkSession {
  active: boolean;
  durationSec: number;
  startedAt: string;
  endsAt: string;
  destinationLabel: string;
}

export interface UserSettings {
  citizenName: string;
  citizenPhone: string;
  citizenId: string;
  citizenEmail?: string;
  responderName: string;
  cancelPinHash: string;
  duressPinHash: string;
  onboardingCompleted: boolean;
  isGuest: boolean;
  networkDropSimulated: boolean;
  sosCooldownUntil: number;
  safeScreenActive: boolean;
  duressCamouflageActive: boolean;
  womenSafetyMode: boolean;
  deviceMetadata: DeviceMetadata;
  activeIncidentId: string | null;
  safeWalk: SafeWalkSession | null;
}

export interface ApiStatus {
  geminiConfigured: boolean;
  mapsConfigured: boolean;
  mapsKey?: string;
  mode: AppMode;
}

export interface AuthSessionState {
  userId: string;
  email?: string;
  isAnonymous: boolean;
  provider: 'supabase' | 'local_guest';
}

export interface HazardDedupeResult {
  action: 'MERGED' | 'CREATED';
  hazard: HazardReport;
  distanceMeters?: number;
  minutesDelta?: number;
}

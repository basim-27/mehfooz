import type {
  AudioEvidence,
  AuditLogEntry,
  DeviceMetadata,
  DispatchBrief,
  GpsPing,
  HazardCategory,
  HazardDedupeResult,
  HazardReport,
  Incident,
  IncidentStatus,
  IncidentTrigger,
  SafeWalkSession,
  TrustedContact,
  UserSettings,
} from '../types/mehfooz';
import {
  createId,
  generateSecureToken,
  sha256Hex,
  verifyPinHash,
} from './crypto';
import { evaluateHazardDeduplication } from './geo';
import { isValidPakistanPhone, normalizePakistanPhone } from './pakistan';
import { assertValidTransition } from './stateMachine';
import { safeGetStorageItem, safeJsonParse, safeSetStorageItem } from './storage';
import { getSupabaseClient } from './supabaseClient';

const STORAGE_KEY = 'mehfooz_pk_store_v2';
const CHANNEL_NAME = 'mehfooz_pk_sync_v2';
const SHARE_LINK_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

export interface MehfoozStoreState {
  version: number;
  incidents: Incident[];
  hazards: HazardReport[];
  contacts: TrustedContact[];
  settings: UserSettings;
  lastUpdatedAt: string;
}

type StoreListener = (state: MehfoozStoreState) => void;

const TAB_ID = `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
let channel: BroadcastChannel | null = null;
let isApplyingRemoteUpdate = false;
const listeners = new Set<StoreListener>();

function getChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!channel) {
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (event) => {
        const data = event?.data;
        if (!data || data.type !== 'STORE_UPDATED' || data.originTabId === TAB_ID) {
          return;
        }
        if (!isValidStoreState(data.payload)) {
          return;
        }
        // Never postMessage back inside a BroadcastChannel listener
        isApplyingRemoteUpdate = true;
        try {
          notifyListeners(data.payload);
        } finally {
          isApplyingRemoteUpdate = false;
        }
      };
    } catch {
      return null;
    }
  }
  return channel;
}

function isValidIncident(value: unknown): value is Incident {
  if (!value || typeof value !== 'object') return false;
  const inc = value as Partial<Incident>;
  return (
    typeof inc.id === 'string' &&
    typeof inc.reporterName === 'string' &&
    typeof inc.status === 'string' &&
    typeof inc.shareToken === 'string' &&
    typeof inc.expiresAt === 'string' &&
    Array.isArray(inc.pings) &&
    Array.isArray(inc.audioEvidence) &&
    Array.isArray(inc.auditLogs)
  );
}

function isValidHazard(value: unknown): value is HazardReport {
  if (!value || typeof value !== 'object') return false;
  const h = value as Partial<HazardReport>;
  return (
    typeof h.id === 'string' &&
    typeof h.category === 'string' &&
    typeof h.title === 'string' &&
    typeof h.lat === 'number' &&
    Number.isFinite(h.lat) &&
    typeof h.lng === 'number' &&
    Number.isFinite(h.lng) &&
    typeof h.reportCount === 'number' &&
    Array.isArray(h.verifiedBy)
  );
}

function isValidContact(value: unknown): value is TrustedContact {
  if (!value || typeof value !== 'object') return false;
  const c = value as Partial<TrustedContact>;
  return typeof c.id === 'string' && typeof c.name === 'string' && typeof c.phone === 'string';
}

function isValidStoreState(value: unknown): value is MehfoozStoreState {
  if (!value || typeof value !== 'object') return false;
  const s = value as Partial<MehfoozStoreState>;
  return (
    s.version === 2 &&
    Array.isArray(s.incidents) &&
    s.incidents.every(isValidIncident) &&
    Array.isArray(s.hazards) &&
    s.hazards.every(isValidHazard) &&
    Array.isArray(s.contacts) &&
    s.contacts.every(isValidContact) &&
    Boolean(s.settings && typeof s.settings === 'object' && typeof s.settings.citizenName === 'string')
  );
}

function notifyListeners(state: MehfoozStoreState): void {
  listeners.forEach((listener) => listener(state));
}

/**
 * Clean empty state — ZERO mock incidents, ZERO fake users, ZERO seed contacts, ZERO fake coordinates.
 */
export function buildEmptyState(): MehfoozStoreState {
  return {
    version: 2,
    incidents: [],
    hazards: [],
    contacts: [],
    settings: {
      citizenName: '',
      citizenPhone: '',
      citizenId: '',
      citizenEmail: '',
      responderName: '',
      cancelPinHash: '',
      duressPinHash: '',
      onboardingCompleted: false,
      isGuest: false,
      networkDropSimulated: false,
      sosCooldownUntil: 0,
      safeScreenActive: false,
      duressCamouflageActive: false,
      womenSafetyMode: false,
      deviceMetadata: {
        model: '',
        imei1: '',
        imei2: '',
        carrier: '',
      },
      activeIncidentId: null,
      safeWalk: null,
    },
    lastUpdatedAt: new Date().toISOString(),
  };
}

export function loadStore(): MehfoozStoreState {
  const raw = safeGetStorageItem(STORAGE_KEY);
  const parsed = safeJsonParse(raw, isValidStoreState);
  if (parsed) {
    const emptySettings = buildEmptyState().settings;
    return {
      ...parsed,
      settings: {
        ...emptySettings,
        ...parsed.settings,
        deviceMetadata: {
          ...emptySettings.deviceMetadata,
          ...(parsed.settings.deviceMetadata ?? {}),
        },
      },
    };
  }
  return buildEmptyState();
}

export function saveStore(state: MehfoozStoreState): MehfoozStoreState {
  const next: MehfoozStoreState = {
    ...state,
    version: 2,
    lastUpdatedAt: new Date().toISOString(),
  };
  try {
    safeSetStorageItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota exceeded / serialization errors
  }
  notifyListeners(next);
  if (!isApplyingRemoteUpdate) {
    const bc = getChannel();
    if (bc) {
      try {
        bc.postMessage({ type: 'STORE_UPDATED', originTabId: TAB_ID, payload: next });
      } catch {
        // Ignore postMessage failures in restricted contexts
      }
    }
  }
  return next;
}

export function subscribeStore(listener: StoreListener): () => void {
  listeners.add(listener);
  getChannel();

  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY && event.newValue) {
      const parsed = safeJsonParse(event.newValue, isValidStoreState);
      if (parsed) {
        isApplyingRemoteUpdate = true;
        try {
          listener(parsed);
        } finally {
          isApplyingRemoteUpdate = false;
        }
      }
    }
  };

  if (typeof window !== 'undefined') {
    try {
      window.addEventListener('storage', onStorage);
    } catch {
      // Ignore storage listener errors
    }
  }

  return () => {
    listeners.delete(listener);
    if (typeof window !== 'undefined') {
      try {
        window.removeEventListener('storage', onStorage);
      } catch {
        // Ignore cleanup errors
      }
    }
  };
}

// ---------------------------------------------------------------------------
// Supabase Write-Through Helpers (gracefully no-op when unconfigured/offline)
// ---------------------------------------------------------------------------

async function upsertProfileRemote(
  state: MehfoozStoreState,
  userId?: string
): Promise<{ error?: string }> {
  const sb = getSupabaseClient();
  const uid = userId || state.settings.citizenId;
  if (!sb || !uid || uid.startsWith('guest_')) return {};

  const basePayload = {
    id: uid,
    full_name: state.settings.citizenName,
    phone: state.settings.citizenPhone,
    responder_name: state.settings.responderName || state.settings.citizenName,
    cancel_pin_hash: state.settings.cancelPinHash,
    duress_pin_hash: state.settings.duressPinHash,
    trusted_contacts: state.contacts,
    onboarding_completed: state.settings.onboardingCompleted,
    updated_at: new Date().toISOString(),
  };

  const { error } = await sb.from('profiles').upsert(
    {
      ...basePayload,
      women_safety_mode: state.settings.womenSafetyMode,
      device_metadata: state.settings.deviceMetadata,
    },
    { onConflict: 'id' }
  );

  if (error) {
    const fallback = await sb.from('profiles').upsert(basePayload, { onConflict: 'id' });
    return fallback.error ? { error: fallback.error.message } : {};
  }
  return {};
}

async function insertIncidentRemote(incident: Incident): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb || incident.reporterId.startsWith('guest_')) return;
  try {
    const baseRow = {
      id: incident.id,
      reporter_id: incident.reporterId,
      reporter_name: incident.reporterName,
      trigger: incident.trigger,
      status: incident.status,
      duress_triggered: incident.duressTriggered,
      duress_triggered_at: incident.duressTriggeredAt ?? null,
      note: incident.note,
      destination_label: incident.destinationLabel ?? null,
      share_token: incident.shareToken,
      expires_at: incident.expiresAt,
      audio_evidence: incident.audioEvidence,
      dispatch_brief: incident.dispatchBrief ?? null,
      created_at: incident.createdAt,
      updated_at: incident.updatedAt,
    };

    const { error } = await sb.from('incidents').insert({
      ...baseRow,
      gps_frozen: Boolean(incident.gpsFrozen),
      frozen_at: incident.frozenAt ?? null,
      device_snapshot: incident.deviceSnapshot ?? null,
    });

    if (error) {
      await sb.from('incidents').insert({
        ...baseRow,
        trigger: incident.trigger === 'DEVICE_STOLEN' ? 'MANUAL_SOS' : incident.trigger,
      });
    }

    for (const ping of incident.pings) {
      await insertPingRemote(ping);
    }
    for (const log of incident.auditLogs) {
      await insertAuditLogRemote(incident.id, log);
    }
  } catch {
    // Offline or RLS pending; local store retains incident cleanly
  }
}

export async function insertPingRemote(ping: GpsPing): Promise<boolean> {
  const sb = getSupabaseClient();
  if (!sb) return true; // Local-only mode succeeds locally
  try {
    const { error } = await sb.from('pings').upsert(
      {
        id: ping.id,
        incident_id: ping.incidentId,
        lat: ping.lat,
        lng: ping.lng,
        accuracy: ping.accuracy,
        synced_from_offline: Boolean(ping.syncedFromOffline),
        source: ping.source ?? 'gps',
        timestamp: ping.timestamp,
      },
      { onConflict: 'id' }
    );
    return !error;
  } catch {
    return false;
  }
}

async function insertAuditLogRemote(incidentId: string, entry: AuditLogEntry): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  try {
    // Strictly append-only INSERT (no UPDATE/DELETE)
    await sb.from('audit_logs').insert({
      id: entry.id,
      incident_id: incidentId,
      from_status: entry.from,
      to_status: entry.to,
      actor_uid: entry.actorUid,
      actor_name: entry.actorName,
      note: entry.note,
      timestamp: entry.timestamp,
    });
  } catch {
    // Ignore transient network errors
  }
}

async function updateIncidentRemote(incident: Incident): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  try {
    const baseUpdate = {
      status: incident.status,
      duress_triggered: incident.duressTriggered,
      duress_triggered_at: incident.duressTriggeredAt ?? null,
      audio_evidence: incident.audioEvidence,
      dispatch_brief: incident.dispatchBrief ?? null,
      updated_at: incident.updatedAt,
    };
    const { error } = await sb
      .from('incidents')
      .update({
        ...baseUpdate,
        gps_frozen: Boolean(incident.gpsFrozen),
        frozen_at: incident.frozenAt ?? null,
        device_snapshot: incident.deviceSnapshot ?? null,
      })
      .eq('id', incident.id);
    if (error) {
      await sb.from('incidents').update(baseUpdate).eq('id', incident.id);
    }
  } catch {
    // Ignore transient network errors
  }
}

async function upsertHazardRemote(hazard: HazardReport): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  try {
    await sb.from('hazards').upsert(
      {
        id: hazard.id,
        category: hazard.category,
        title: hazard.title,
        description: hazard.description,
        lat: hazard.lat,
        lng: hazard.lng,
        status: hazard.status,
        report_count: hazard.reportCount,
        verified_by: hazard.verifiedBy,
        created_at: hazard.createdAt,
        updated_at: hazard.updatedAt,
        last_reported_at: hazard.lastReportedAt,
      },
      { onConflict: 'id' }
    );
  } catch {
    // Ignore transient network errors
  }
}

/**
 * Fetches ONLY real rows from Supabase public.profiles, public.incidents,
 * public.pings, public.audit_logs, and public.hazards.
 */
export async function hydrateFromSupabase(userId: string, email?: string): Promise<MehfoozStoreState> {
  const sb = getSupabaseClient();
  const local = loadStore();
  if (!sb || !userId || userId.startsWith('guest_')) {
    return local;
  }

  try {
    const [profileRes, incidentsRes, pingsRes, auditRes, hazardsRes] = await Promise.all([
      sb.from('profiles').select('*').eq('id', userId).maybeSingle(),
      sb.from('incidents').select('*').order('created_at', { ascending: false }).limit(100),
      sb.from('pings').select('*').order('timestamp', { ascending: true }).limit(2000),
      sb.from('audit_logs').select('*').order('timestamp', { ascending: true }).limit(1000),
      sb.from('hazards').select('*').order('last_reported_at', { ascending: false }).limit(200),
    ]);

    const pingsByIncident = new Map<string, GpsPing[]>();
    if (Array.isArray(pingsRes.data)) {
      for (const row of pingsRes.data) {
        const ping: GpsPing = {
          id: String(row.id),
          incidentId: String(row.incident_id),
          lat: Number(row.lat),
          lng: Number(row.lng),
          accuracy: Number(row.accuracy ?? 0),
          syncedFromOffline: Boolean(row.synced_from_offline),
          source: row.source === 'fallback' ? 'fallback' : 'gps',
          timestamp: String(row.timestamp),
        };
        const arr = pingsByIncident.get(ping.incidentId) ?? [];
        arr.push(ping);
        pingsByIncident.set(ping.incidentId, arr);
      }
    }

    const auditsByIncident = new Map<string, AuditLogEntry[]>();
    if (Array.isArray(auditRes.data)) {
      for (const row of auditRes.data) {
        const entry: AuditLogEntry = {
          id: String(row.id),
          from: String(row.from_status) as IncidentStatus | 'INITIAL',
          to: String(row.to_status) as IncidentStatus,
          actorUid: String(row.actor_uid),
          actorName: String(row.actor_name),
          note: String(row.note ?? ''),
          timestamp: String(row.timestamp),
        };
        const arr = auditsByIncident.get(String(row.incident_id)) ?? [];
        arr.push(entry);
        auditsByIncident.set(String(row.incident_id), arr);
      }
    }

    const incidents: Incident[] = Array.isArray(incidentsRes.data)
      ? incidentsRes.data.map((row) => ({
          id: String(row.id),
          reporterId: String(row.reporter_id),
          reporterName: String(row.reporter_name),
          trigger: String(row.trigger) as IncidentTrigger,
          status: String(row.status) as IncidentStatus,
          duressTriggered: Boolean(row.duress_triggered),
          duressTriggeredAt: row.duress_triggered_at ? String(row.duress_triggered_at) : undefined,
          gpsFrozen: Boolean(row.gps_frozen),
          frozenAt: row.frozen_at ? String(row.frozen_at) : undefined,
          deviceSnapshot: (row.device_snapshot as DeviceMetadata | null) ?? undefined,
          note: String(row.note ?? ''),
          destinationLabel: row.destination_label ? String(row.destination_label) : undefined,
          shareToken: String(row.share_token),
          expiresAt: String(row.expires_at),
          createdAt: String(row.created_at),
          updatedAt: String(row.updated_at),
          pings: pingsByIncident.get(String(row.id)) ?? [],
          audioEvidence: Array.isArray(row.audio_evidence) ? (row.audio_evidence as AudioEvidence[]) : [],
          auditLogs: auditsByIncident.get(String(row.id)) ?? [],
          dispatchBrief: (row.dispatch_brief as DispatchBrief | null) ?? undefined,
        }))
      : local.incidents;

    const hazards: HazardReport[] = Array.isArray(hazardsRes.data)
      ? hazardsRes.data.map((row) => ({
          id: String(row.id),
          category: String(row.category) as HazardCategory,
          title: String(row.title),
          description: String(row.description ?? ''),
          lat: Number(row.lat),
          lng: Number(row.lng),
          status: String(row.status) as HazardReport['status'],
          reportCount: Number(row.report_count ?? 1),
          verifiedBy: Array.isArray(row.verified_by) ? row.verified_by.map(String) : [],
          createdAt: String(row.created_at),
          updatedAt: String(row.updated_at),
          lastReportedAt: String(row.last_reported_at),
        }))
      : local.hazards;

    const profile = profileRes.data;
    const contacts: TrustedContact[] =
      profile && Array.isArray(profile.trusted_contacts)
        ? (profile.trusted_contacts as TrustedContact[]).filter(isValidContact)
        : local.contacts;

    const remoteDevice =
      profile?.device_metadata && typeof profile.device_metadata === 'object'
        ? (profile.device_metadata as Partial<DeviceMetadata>)
        : {};

    const nextSettings: UserSettings = {
      ...local.settings,
      citizenId: userId,
      citizenEmail: email || local.settings.citizenEmail || '',
      citizenName: profile?.full_name ? String(profile.full_name) : local.settings.citizenName,
      citizenPhone: profile?.phone ? String(profile.phone) : local.settings.citizenPhone,
      responderName: profile?.responder_name
        ? String(profile.responder_name)
        : profile?.full_name
          ? String(profile.full_name)
          : local.settings.responderName,
      cancelPinHash: profile?.cancel_pin_hash
        ? String(profile.cancel_pin_hash)
        : local.settings.cancelPinHash,
      duressPinHash: profile?.duress_pin_hash
        ? String(profile.duress_pin_hash)
        : local.settings.duressPinHash,
      womenSafetyMode:
        typeof profile?.women_safety_mode === 'boolean'
          ? profile.women_safety_mode
          : local.settings.womenSafetyMode,
      deviceMetadata: {
        ...local.settings.deviceMetadata,
        model: typeof remoteDevice.model === 'string' ? remoteDevice.model : local.settings.deviceMetadata.model,
        imei1: typeof remoteDevice.imei1 === 'string' ? remoteDevice.imei1 : local.settings.deviceMetadata.imei1,
        imei2: typeof remoteDevice.imei2 === 'string' ? remoteDevice.imei2 : local.settings.deviceMetadata.imei2,
        carrier: typeof remoteDevice.carrier === 'string' ? remoteDevice.carrier : local.settings.deviceMetadata.carrier,
      },
      onboardingCompleted: Boolean(profile?.onboarding_completed),
      isGuest: false,
    };

    return saveStore({
      version: 2,
      incidents,
      hazards,
      contacts,
      settings: nextSettings,
      lastUpdatedAt: new Date().toISOString(),
    });
  } catch {
    return local;
  }
}

export function subscribeSupabaseRealtime(onRemoteChange: () => void): () => void {
  const sb = getSupabaseClient();
  if (!sb) return () => {};

  const realtimeChannel = sb
    .channel('mehfooz_realtime_v1')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'incidents' }, onRemoteChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'pings' }, onRemoteChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'audit_logs' }, onRemoteChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'hazards' }, onRemoteChange)
    .subscribe();

  return () => {
    void sb.removeChannel(realtimeChannel);
  };
}

export async function fetchTrackIncidentRemote(
  incidentId: string,
  token: string
): Promise<Incident | null> {
  const sb = getSupabaseClient();
  if (!sb || !incidentId || !token) return null;
  try {
    const { data: row } = await sb
      .from('incidents')
      .select('*')
      .eq('id', incidentId)
      .eq('share_token', token)
      .maybeSingle();
    if (!row) return null;

    const [pingsRes, auditRes] = await Promise.all([
      sb.from('pings').select('*').eq('incident_id', incidentId).order('timestamp', { ascending: true }),
      sb.from('audit_logs').select('*').eq('incident_id', incidentId).order('timestamp', { ascending: true }),
    ]);

    return {
      id: String(row.id),
      reporterId: String(row.reporter_id),
      reporterName: String(row.reporter_name),
      trigger: String(row.trigger) as IncidentTrigger,
      status: String(row.status) as IncidentStatus,
      duressTriggered: Boolean(row.duress_triggered),
      duressTriggeredAt: row.duress_triggered_at ? String(row.duress_triggered_at) : undefined,
      note: String(row.note ?? ''),
      destinationLabel: row.destination_label ? String(row.destination_label) : undefined,
      shareToken: String(row.share_token),
      expiresAt: String(row.expires_at),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      pings: Array.isArray(pingsRes.data)
        ? pingsRes.data.map((p) => ({
            id: String(p.id),
            incidentId: String(p.incident_id),
            lat: Number(p.lat),
            lng: Number(p.lng),
            accuracy: Number(p.accuracy ?? 0),
            syncedFromOffline: Boolean(p.synced_from_offline),
            source: p.source === 'fallback' ? 'fallback' : 'gps',
            timestamp: String(p.timestamp),
          }))
        : [],
      audioEvidence: Array.isArray(row.audio_evidence) ? (row.audio_evidence as AudioEvidence[]) : [],
      auditLogs: Array.isArray(auditRes.data)
        ? auditRes.data.map((a) => ({
            id: String(a.id),
            from: String(a.from_status) as IncidentStatus | 'INITIAL',
            to: String(a.to_status) as IncidentStatus,
            actorUid: String(a.actor_uid),
            actorName: String(a.actor_name),
            note: String(a.note ?? ''),
            timestamp: String(a.timestamp),
          }))
        : [],
      dispatchBrief: (row.dispatch_brief as DispatchBrief | null) ?? undefined,
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Onboarding & Profile Operations
// ---------------------------------------------------------------------------

export async function completeOnboarding(params: {
  userId: string;
  email?: string;
  isGuest: boolean;
  fullName: string;
  phone: string;
  cancelPin: string;
  duressPin: string;
  primaryContact: {
    name: string;
    phone: string;
    relation: string;
  };
}): Promise<MehfoozStoreState> {
  if (!params.fullName.trim()) {
    throw new Error('Full Name is required.');
  }
  if (!isValidPakistanPhone(params.phone)) {
    throw new Error('Enter a valid Pakistani mobile number (+92 3XX XXXXXXX or 03XX-XXXXXXX).');
  }
  if (!/^\d{4}$/.test(params.cancelPin) || !/^\d{4}$/.test(params.duressPin)) {
    throw new Error('Both Cancel PIN and Duress PIN must be exactly 4 digits.');
  }
  if (params.cancelPin === params.duressPin) {
    throw new Error('Cancel PIN and Duress PIN must be distinct.');
  }
  if (!params.primaryContact.name.trim()) {
    throw new Error('At least 1 Trusted Contact name is required.');
  }
  if (!isValidPakistanPhone(params.primaryContact.phone)) {
    throw new Error('Trusted Contact must have a valid Pakistani mobile number.');
  }

  const [cancelPinHash, duressPinHash] = await Promise.all([
    sha256Hex(params.cancelPin),
    sha256Hex(params.duressPin),
  ]);

  const current = loadStore();
  const normalizedPhone = normalizePakistanPhone(params.phone);
  const contact: TrustedContact = {
    id: createId('cnt'),
    name: params.primaryContact.name.trim(),
    relation: params.primaryContact.relation.trim() || 'Family',
    phone: normalizePakistanPhone(params.primaryContact.phone),
    priority: 1,
  };

  const next = saveStore({
    ...current,
    contacts: [contact],
    settings: {
      ...current.settings,
      citizenId: params.userId,
      citizenEmail: params.email || '',
      citizenName: params.fullName.trim(),
      citizenPhone: normalizedPhone,
      responderName: params.fullName.trim(),
      cancelPinHash,
      duressPinHash,
      onboardingCompleted: true,
      isGuest: params.isGuest,
    },
  });

  if (!params.isGuest) {
    await upsertProfileRemote(next, params.userId);
  }
  return next;
}

export function clearAllLocalData(): MehfoozStoreState {
  return saveStore(buildEmptyState());
}

export function updateSettings(patch: Partial<UserSettings>): MehfoozStoreState {
  const current = loadStore();
  const next = saveStore({
    ...current,
    settings: {
      ...current.settings,
      ...patch,
    },
  });
  if (!next.settings.isGuest && next.settings.onboardingCompleted) {
    void upsertProfileRemote(next);
  }
  return next;
}

// ---------------------------------------------------------------------------
// Incident Lifecycle Operations (Zero Fake Coordinates / Zero Seed Data)
// ---------------------------------------------------------------------------

export function createIncident(params: {
  trigger: IncidentTrigger;
  note: string;
  destinationLabel?: string;
  initialCoords?: { lat: number; lng: number; accuracy?: number; source?: 'gps' | 'fallback' } | null;
  duressTriggered?: boolean;
}): { state: MehfoozStoreState; incident: Incident } {
  const current = loadStore();
  const nowIso = new Date().toISOString();
  const id = createId('inc');
  const shareToken = generateSecureToken(28);
  const expiresAt = new Date(Date.now() + SHARE_LINK_TTL_MS).toISOString();

  const pings: GpsPing[] = [];
  if (
    params.initialCoords &&
    Number.isFinite(params.initialCoords.lat) &&
    Number.isFinite(params.initialCoords.lng)
  ) {
    pings.push({
      id: createId('ping'),
      incidentId: id,
      lat: params.initialCoords.lat,
      lng: params.initialCoords.lng,
      accuracy: params.initialCoords.accuracy ?? 15,
      timestamp: nowIso,
      source: params.initialCoords.source ?? 'gps',
    });
  }

  const reporterId = current.settings.citizenId || `guest_${generateSecureToken(8)}`;
  const reporterName = current.settings.citizenName || 'Citizen';

  const incident: Incident = {
    id,
    reporterId,
    reporterName,
    trigger: params.trigger,
    status: 'CREATED',
    duressTriggered: Boolean(params.duressTriggered),
    duressTriggeredAt: params.duressTriggered ? nowIso : undefined,
    note: params.note.trim() || 'Active SOS emergency tracking session initiated.',
    destinationLabel: params.destinationLabel?.trim() || undefined,
    shareToken,
    expiresAt,
    createdAt: nowIso,
    updatedAt: nowIso,
    pings,
    audioEvidence: [],
    auditLogs: [
      {
        id: createId('aud'),
        from: 'INITIAL',
        to: 'CREATED',
        actorUid: reporterId,
        actorName: reporterName,
        note: params.note.trim() || `Incident created via ${params.trigger}.`,
        timestamp: nowIso,
      },
    ],
  };

  const state = saveStore({
    ...current,
    incidents: [incident, ...current.incidents],
    settings: {
      ...current.settings,
      activeIncidentId: incident.id,
      duressCamouflageActive: false,
      sosCooldownUntil: Date.now() + 10_000,
      safeWalk: null,
    },
  });

  if (!current.settings.networkDropSimulated) {
    void insertIncidentRemote(incident);
  }

  return { state, incident };
}

export function appendGpsPing(incidentId: string, ping: GpsPing): boolean {
  const current = loadStore();
  const idx = current.incidents.findIndex((i) => i.id === incidentId);
  if (idx === -1) return false;

  const target = current.incidents[idx];
  if (target.gpsFrozen) {
    return false;
  }
  if (target.pings.some((p) => p.id === ping.id)) {
    return true;
  }

  const updatedIncident: Incident = {
    ...target,
    updatedAt: new Date().toISOString(),
    pings: [...target.pings, ping],
  };

  const nextIncidents = [...current.incidents];
  nextIncidents[idx] = updatedIncident;
  saveStore({ ...current, incidents: nextIncidents });

  if (!current.settings.networkDropSimulated) {
    void insertPingRemote(ping);
  }
  return true;
}

/**
 * Phone Snatching Response Kit action:
 * Freezes the last known GPS ping, captures device metadata snapshot,
 * and logs an immutable DEVICE_STOLEN audit entry.
 */
export function triggerDeviceSnatched(params?: {
  initialCoords?: { lat: number; lng: number; accuracy?: number; source?: 'gps' | 'fallback' } | null;
  note?: string;
}): { state: MehfoozStoreState; incident: Incident } {
  const current = loadStore();
  const nowIso = new Date().toISOString();
  const reporterId = current.settings.citizenId || `guest_${generateSecureToken(8)}`;
  const reporterName = current.settings.citizenName || 'Citizen';
  const deviceSnapshot: DeviceMetadata = { ...current.settings.deviceMetadata };
  const customNote = params?.note?.trim();
  const logNote =
    customNote ||
    `DEVICE_STOLEN reported. Last GPS ping frozen for CPLC (1102) & Police (15).${
      deviceSnapshot.model ? ` Device: ${deviceSnapshot.model}.` : ''
    }${deviceSnapshot.imei1 ? ` IMEI: ${deviceSnapshot.imei1}.` : ''}`;

  const existingIdx = current.settings.activeIncidentId
    ? current.incidents.findIndex(
        (i) => i.id === current.settings.activeIncidentId && i.status !== 'RESOLVED'
      )
    : -1;

  if (existingIdx !== -1) {
    const target = current.incidents[existingIdx];
    const pings = [...target.pings];
    if (
      pings.length === 0 &&
      params?.initialCoords &&
      Number.isFinite(params.initialCoords.lat) &&
      Number.isFinite(params.initialCoords.lng)
    ) {
      pings.push({
        id: createId('ping'),
        incidentId: target.id,
        lat: params.initialCoords.lat,
        lng: params.initialCoords.lng,
        accuracy: params.initialCoords.accuracy ?? 15,
        timestamp: nowIso,
        source: params.initialCoords.source ?? 'gps',
      });
    }

    const logEntry: AuditLogEntry = {
      id: createId('aud'),
      from: target.status,
      to: 'DEVICE_STOLEN',
      actorUid: reporterId,
      actorName: reporterName,
      note: logNote,
      timestamp: nowIso,
    };

    const updatedIncident: Incident = {
      ...target,
      gpsFrozen: true,
      frozenAt: target.frozenAt ?? nowIso,
      deviceSnapshot,
      pings,
      updatedAt: nowIso,
      auditLogs: [...target.auditLogs, logEntry],
    };

    const nextIncidents = [...current.incidents];
    nextIncidents[existingIdx] = updatedIncident;

    const state = saveStore({
      ...current,
      incidents: nextIncidents,
      settings: {
        ...current.settings,
        safeWalk: null,
      },
    });

    if (!current.settings.networkDropSimulated) {
      void updateIncidentRemote(updatedIncident);
      void insertAuditLogRemote(updatedIncident.id, logEntry);
    }

    return { state, incident: updatedIncident };
  }

  const id = createId('inc');
  const shareToken = generateSecureToken(28);
  const expiresAt = new Date(Date.now() + SHARE_LINK_TTL_MS).toISOString();
  const pings: GpsPing[] = [];

  if (
    params?.initialCoords &&
    Number.isFinite(params.initialCoords.lat) &&
    Number.isFinite(params.initialCoords.lng)
  ) {
    pings.push({
      id: createId('ping'),
      incidentId: id,
      lat: params.initialCoords.lat,
      lng: params.initialCoords.lng,
      accuracy: params.initialCoords.accuracy ?? 15,
      timestamp: nowIso,
      source: params.initialCoords.source ?? 'gps',
    });
  }

  const incident: Incident = {
    id,
    reporterId,
    reporterName,
    trigger: 'DEVICE_STOLEN',
    status: 'CREATED',
    duressTriggered: false,
    gpsFrozen: true,
    frozenAt: nowIso,
    deviceSnapshot,
    note: logNote,
    shareToken,
    expiresAt,
    createdAt: nowIso,
    updatedAt: nowIso,
    pings,
    audioEvidence: [],
    auditLogs: [
      {
        id: createId('aud'),
        from: 'INITIAL',
        to: 'DEVICE_STOLEN',
        actorUid: reporterId,
        actorName: reporterName,
        note: logNote,
        timestamp: nowIso,
      },
    ],
  };

  const state = saveStore({
    ...current,
    incidents: [incident, ...current.incidents],
    settings: {
      ...current.settings,
      activeIncidentId: incident.id,
      duressCamouflageActive: false,
      safeWalk: null,
    },
  });

  if (!current.settings.networkDropSimulated) {
    void insertIncidentRemote(incident);
  }

  return { state, incident };
}

export function appendAudioEvidence(evidence: AudioEvidence): MehfoozStoreState {
  const current = loadStore();
  const idx = current.incidents.findIndex((i) => i.id === evidence.incidentId);
  if (idx === -1) return current;

  const target = current.incidents[idx];
  const updated: Incident = {
    ...target,
    updatedAt: new Date().toISOString(),
    audioEvidence: [evidence, ...target.audioEvidence],
  };
  const nextIncidents = [...current.incidents];
  nextIncidents[idx] = updated;
  const next = saveStore({ ...current, incidents: nextIncidents });
  void updateIncidentRemote(updated);
  return next;
}

export function triggerDuressOnIncident(incidentId: string): MehfoozStoreState {
  const current = loadStore();
  const nowIso = new Date().toISOString();
  const idx = current.incidents.findIndex((i) => i.id === incidentId);

  if (idx === -1) {
    const { state } = createIncident({
      trigger: 'SILENT_DURESS',
      note: 'Silent duress PIN entered during safety check.',
      duressTriggered: true,
    });
    return saveStore({
      ...state,
      settings: {
        ...state.settings,
        safeScreenActive: false,
        duressCamouflageActive: true,
      },
    });
  }

  const target = current.incidents[idx];
  const logEntry: AuditLogEntry = {
    id: createId('aud'),
    from: target.status,
    to: target.status,
    actorUid: current.settings.citizenId,
    actorName: current.settings.citizenName,
    note: 'SILENT DURESS PIN entered. Live GPS tracking continued covertly.',
    timestamp: nowIso,
  };

  const updatedIncident: Incident = {
    ...target,
    duressTriggered: true,
    duressTriggeredAt: target.duressTriggeredAt ?? nowIso,
    updatedAt: nowIso,
    auditLogs: [...target.auditLogs, logEntry],
  };

  const nextIncidents = [...current.incidents];
  nextIncidents[idx] = updatedIncident;

  const next = saveStore({
    ...current,
    incidents: nextIncidents,
    settings: {
      ...current.settings,
      safeScreenActive: false,
      duressCamouflageActive: true,
    },
  });

  void updateIncidentRemote(updatedIncident);
  void insertAuditLogRemote(updatedIncident.id, logEntry);
  return next;
}

export function cancelActiveIncidentSafely(incidentId: string | null): MehfoozStoreState {
  const current = loadStore();
  const nowIso = new Date().toISOString();

  if (!incidentId) {
    return saveStore({
      ...current,
      settings: {
        ...current.settings,
        activeIncidentId: null,
        safeScreenActive: false,
        duressCamouflageActive: false,
        safeWalk: null,
      },
    });
  }

  const idx = current.incidents.findIndex((i) => i.id === incidentId);
  const nextIncidents = [...current.incidents];
  let updated: Incident | null = null;
  let logEntry: AuditLogEntry | null = null;

  if (idx !== -1 && nextIncidents[idx].status !== 'RESOLVED') {
    const target = nextIncidents[idx];
    logEntry = {
      id: createId('aud'),
      from: target.status,
      to: 'RESOLVED',
      actorUid: current.settings.citizenId,
      actorName: current.settings.citizenName,
      note: 'Cancelled with verified Cancel PIN. Citizen confirmed safe.',
      timestamp: nowIso,
    };
    updated = {
      ...target,
      status: 'RESOLVED',
      duressTriggered: false,
      updatedAt: nowIso,
      auditLogs: [...target.auditLogs, logEntry],
    };
    nextIncidents[idx] = updated;
  }

  const next = saveStore({
    ...current,
    incidents: nextIncidents,
    settings: {
      ...current.settings,
      activeIncidentId: null,
      safeScreenActive: false,
      duressCamouflageActive: false,
      safeWalk: null,
    },
  });

  if (updated && logEntry) {
    void updateIncidentRemote(updated);
    void insertAuditLogRemote(updated.id, logEntry);
  }
  return next;
}

export function transitionIncidentStatus(params: {
  incidentId: string;
  to: IncidentStatus;
  note: string;
  actorUid?: string;
  actorName?: string;
}): MehfoozStoreState {
  const current = loadStore();
  const idx = current.incidents.findIndex((i) => i.id === params.incidentId);
  if (idx === -1) {
    throw new Error(`Incident ${params.incidentId} not found.`);
  }

  const target = current.incidents[idx];
  assertValidTransition(target.status, params.to);

  const nowIso = new Date().toISOString();
  const logEntry: AuditLogEntry = {
    id: createId('aud'),
    from: target.status,
    to: params.to,
    actorUid: params.actorUid ?? current.settings.citizenId,
    actorName: params.actorName ?? (current.settings.responderName || current.settings.citizenName),
    note: params.note.trim() || `Status transitioned from ${target.status} to ${params.to}.`,
    timestamp: nowIso,
  };

  const updatedIncident: Incident = {
    ...target,
    status: params.to,
    updatedAt: nowIso,
    auditLogs: [...target.auditLogs, logEntry],
  };

  const nextIncidents = [...current.incidents];
  nextIncidents[idx] = updatedIncident;

  const clearActive =
    params.to === 'RESOLVED' && current.settings.activeIncidentId === target.id;

  const next = saveStore({
    ...current,
    incidents: nextIncidents,
    settings: clearActive
      ? {
          ...current.settings,
          activeIncidentId: null,
          duressCamouflageActive: false,
        }
      : current.settings,
  });

  void updateIncidentRemote(updatedIncident);
  void insertAuditLogRemote(updatedIncident.id, logEntry);
  return next;
}

export function saveDispatchBrief(incidentId: string, brief: DispatchBrief): MehfoozStoreState {
  const current = loadStore();
  const idx = current.incidents.findIndex((i) => i.id === incidentId);
  if (idx === -1) return current;

  const nextIncidents = [...current.incidents];
  const updated = {
    ...nextIncidents[idx],
    dispatchBrief: brief,
    updatedAt: new Date().toISOString(),
  };
  nextIncidents[idx] = updated;
  const next = saveStore({ ...current, incidents: nextIncidents });
  void updateIncidentRemote(updated);
  return next;
}

export function reportHazard(params: {
  category: HazardCategory;
  title: string;
  description: string;
  lat: number;
  lng: number;
  reporterId?: string;
}): { state: MehfoozStoreState; result: HazardDedupeResult } {
  const current = loadStore();
  const reporterId = params.reporterId ?? current.settings.citizenId;
  const result = evaluateHazardDeduplication(current.hazards, {
    id: createId('haz'),
    category: params.category,
    title: params.title,
    description: params.description,
    lat: params.lat,
    lng: params.lng,
    reporterId,
  });

  const nextHazards =
    result.action === 'MERGED'
      ? current.hazards.map((h) => (h.id === result.hazard.id ? result.hazard : h))
      : [result.hazard, ...current.hazards];

  const state = saveStore({
    ...current,
    hazards: nextHazards,
  });
  void upsertHazardRemote(result.hazard);
  return { state, result };
}

export function resolveHazard(hazardId: string): MehfoozStoreState {
  const current = loadStore();
  const nowIso = new Date().toISOString();
  let updated: HazardReport | null = null;
  const nextHazards = current.hazards.map((h) => {
    if (h.id === hazardId) {
      updated = { ...h, status: 'RESOLVED' as const, updatedAt: nowIso };
      return updated;
    }
    return h;
  });
  const next = saveStore({ ...current, hazards: nextHazards });
  if (updated) {
    void upsertHazardRemote(updated);
  }
  return next;
}

export function upsertContact(contact: Omit<TrustedContact, 'id'> & { id?: string }): MehfoozStoreState {
  if (!isValidPakistanPhone(contact.phone)) {
    throw new Error('Enter a valid Pakistani mobile number (+92 3XX XXXXXXX or 03XX-XXXXXXX).');
  }
  const current = loadStore();
  const id = contact.id ?? createId('cnt');
  const normalized: TrustedContact = {
    ...contact,
    id,
    name: contact.name.trim(),
    relation: contact.relation.trim() || 'Contact',
    phone: normalizePakistanPhone(contact.phone),
  };
  const exists = current.contacts.some((c) => c.id === id);
  const nextContacts = exists
    ? current.contacts.map((c) => (c.id === id ? normalized : c))
    : [...current.contacts, normalized];

  nextContacts.sort((a, b) => a.priority - b.priority);
  const next = saveStore({ ...current, contacts: nextContacts });
  if (!next.settings.isGuest) {
    void upsertProfileRemote(next);
  }
  return next;
}

export function deleteContact(contactId: string): MehfoozStoreState {
  const current = loadStore();
  const next = saveStore({
    ...current,
    contacts: current.contacts.filter((c) => c.id !== contactId),
  });
  if (!next.settings.isGuest) {
    void upsertProfileRemote(next);
  }
  return next;
}

export function startSafeWalk(durationSec: number, destinationLabel: string): MehfoozStoreState {
  const current = loadStore();
  const now = Date.now();
  const session: SafeWalkSession = {
    active: true,
    durationSec,
    startedAt: new Date(now).toISOString(),
    endsAt: new Date(now + durationSec * 1000).toISOString(),
    destinationLabel: destinationLabel.trim() || 'Unspecified destination',
  };
  return saveStore({
    ...current,
    settings: {
      ...current.settings,
      safeWalk: session,
    },
  });
}

export function stopSafeWalk(): MehfoozStoreState {
  const current = loadStore();
  return saveStore({
    ...current,
    settings: {
      ...current.settings,
      safeWalk: null,
    },
  });
}

export async function updatePins(cancelPin: string, duressPin: string): Promise<MehfoozStoreState> {
  if (!/^\d{4}$/.test(cancelPin) || !/^\d{4}$/.test(duressPin)) {
    throw new Error('Both PINs must be exactly 4 digits.');
  }
  if (cancelPin === duressPin) {
    throw new Error('Cancel PIN and Duress PIN must be distinct.');
  }
  const [cancelPinHash, duressPinHash] = await Promise.all([
    sha256Hex(cancelPin),
    sha256Hex(duressPin),
  ]);
  return updateSettings({ cancelPinHash, duressPinHash });
}

export async function checkEnteredPin(
  pin: string,
  settings: UserSettings
): Promise<'CANCEL' | 'DURESS' | 'NONE'> {
  const [isCancel, isDuress] = await Promise.all([
    verifyPinHash(pin, settings.cancelPinHash),
    verifyPinHash(pin, settings.duressPinHash),
  ]);
  if (isDuress) return 'DURESS';
  if (isCancel) return 'CANCEL';
  return 'NONE';
}

export function buildShareUrl(incident: Incident): string {
  if (typeof window === 'undefined') {
    return `/track/${incident.id}?token=${encodeURIComponent(incident.shareToken)}`;
  }
  return `${window.location.origin}/track/${incident.id}?token=${encodeURIComponent(incident.shareToken)}`;
}

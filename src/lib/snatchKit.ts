import type { DeviceMetadata, GpsPing } from '../types/mehfooz';
import { buildGoogleMapsLink, formatCoords } from './geo';
import { formatPktDateTime, normalizePakistanPhone } from './pakistan';

export const PAKISTAN_CARRIERS = ['Jazz', 'Zong', 'Telenor', 'Ufone', 'SCOM', 'Other'] as const;

export interface ChecklistItem {
  id: string;
  title: string;
  detail: string;
  dialNumber?: string;
}

export const PAKISTAN_SIM_BANK_CHECKLIST: ChecklistItem[] = [
  {
    id: 'police-cplc',
    title: 'Report to Police (15) & CPLC (1102)',
    detail: 'Submit snatching FIR/complaint with frozen GPS coordinates and device IMEI.',
    dialNumber: '1102',
  },
  {
    id: 'block-sim',
    title: 'Block Mobile SIM Immediately',
    detail: 'Call from another phone: Jazz 042-111-300-300 · Zong 051-111-222-111 · Telenor 042-111-345-100 · Ufone 051-111-333-100.',
  },
  {
    id: 'pta-imei',
    title: 'Request PTA DIRBS IMEI Block',
    detail: 'File IMEI blocking via CPLC (1102) or complaint.pta.gov.pk so the stolen phone cannot register on Pakistani networks.',
  },
  {
    id: 'freeze-wallets',
    title: 'Freeze Mobile Wallets & Bank Apps',
    detail: 'Call JazzCash (021-111-124-444), Easypaisa (042-111-003-737), SadaPay/NayaPay, and your bank helpline to block OTP/app access.',
  },
  {
    id: 'revoke-sessions',
    title: 'Lock Find My Device & Revoke Sessions',
    detail: 'Erase/lock via Google Find My Device or Apple iCloud, and log out WhatsApp Linked Devices from another device.',
  },
];

export function normalizeImei(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 17);
}

export function isValidOptionalImei(raw: string): boolean {
  const digits = raw.trim().replace(/\D/g, '');
  if (!digits) return true;
  return digits.length === 15;
}

export function buildStolenDeviceReportSummary(params: {
  reporterName: string;
  reporterPhone: string;
  deviceMetadata?: Partial<DeviceMetadata>;
  frozenPing?: Pick<GpsPing, 'lat' | 'lng' | 'accuracy' | 'timestamp'> | null;
  incidentId: string;
  shareUrl?: string;
  reportedAtIso: string;
}): string {
  const model = params.deviceMetadata?.model?.trim() || 'Not specified';
  const carrier = params.deviceMetadata?.carrier?.trim() || 'Not specified';
  const imei1 = params.deviceMetadata?.imei1?.trim() || 'Not saved';
  const imei2 = params.deviceMetadata?.imei2?.trim();
  const pktTime = formatPktDateTime(params.reportedAtIso);
  const phoneDisplay = params.reporterPhone ? normalizePakistanPhone(params.reporterPhone) : 'Not specified';

  const locLine = params.frozenPing
    ? `Frozen GPS: ${formatCoords(params.frozenPing.lat, params.frozenPing.lng, 6)} (±${Math.round(params.frozenPing.accuracy)}m) · ${buildGoogleMapsLink(params.frozenPing.lat, params.frozenPing.lng)}`
    : 'Frozen GPS: Unavailable (location permission not active)';

  const lines = [
    `DEVICE_STOLEN REPORT (MEHFOOZ PK) — ${pktTime}`,
    `Owner: ${params.reporterName || 'Citizen'} | Contact: ${phoneDisplay}`,
    `Device: ${model} | Carrier: ${carrier}`,
    `IMEI 1: ${imei1}${imei2 ? ` | IMEI 2: ${imei2}` : ''}`,
    locLine,
    `Incident ID: ${params.incidentId}`,
  ];

  if (params.shareUrl) {
    lines.push(`Track Link: ${params.shareUrl}`);
  }

  lines.push('Action: Report to CPLC (1102) & Police (15). Block SIM & PTA IMEI immediately.');
  return lines.join('\n');
}

export function buildCplcSmsUri(params: {
  targetPhone?: string;
  summaryText: string;
}): string {
  const target = params.targetPhone ? normalizePakistanPhone(params.targetPhone) : '';
  const body = encodeURIComponent(params.summaryText);
  return target ? `sms:${target}?body=${body}` : `sms:?body=${body}`;
}

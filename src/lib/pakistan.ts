export const PAKISTAN_CENTER = { lat: 30.3753, lng: 69.3451 };
export const PAKISTAN_DEFAULT_ZOOM = 5;
export const PAKISTAN_LOCALE = 'en-PK';
export const PAKISTAN_TIMEZONE = 'Asia/Karachi';

export interface EmergencyService {
  id: string;
  name: string;
  number: string;
  description: string;
  category: 'rescue' | 'police' | 'ambulance' | 'cyber';
  region: string;
}

export const PAKISTAN_EMERGENCY_SERVICES: EmergencyService[] = [
  {
    id: 'rescue-1122',
    name: 'Rescue 1122',
    number: '1122',
    description: 'Ambulance, Fire & Disaster Response',
    category: 'rescue',
    region: 'Nationwide',
  },
  {
    id: 'police-15',
    name: 'Police Emergency (Madadgar)',
    number: '15',
    description: 'Immediate police dispatch & patrol',
    category: 'police',
    region: 'Nationwide',
  },
  {
    id: 'motorway-130',
    name: 'Motorway Police',
    number: '130',
    description: 'National Highways & Motorway assistance',
    category: 'police',
    region: 'Motorways / NH',
  },
  {
    id: 'edhi-115',
    name: 'Edhi Foundation Ambulance',
    number: '115',
    description: '24/7 emergency ambulance network',
    category: 'ambulance',
    region: 'Nationwide',
  },
  {
    id: 'chhipa-1020',
    name: 'Chhipa Ambulance',
    number: '1020',
    description: 'Emergency ambulance & rescue service',
    category: 'ambulance',
    region: 'Karachi / Sindh',
  },
  {
    id: 'cplc-1102',
    name: 'CPLC Helpline',
    number: '1102',
    description: 'Citizens-Police Liaison Committee',
    category: 'police',
    region: 'Karachi / Sindh',
  },
  {
    id: 'fia-1991',
    name: 'FIA Cyber Crime Helpline',
    number: '1991',
    description: 'Harassment, extortion & cybercrime reporting',
    category: 'cyber',
    region: 'Nationwide',
  },
];

/**
 * Validates Pakistani mobile numbers in either:
 * - International format: +92 3XX XXXXXXX or +923XXXXXXXXX
 * - Local format: 03XX-XXXXXXX, 03XX XXXXXXX, or 03XXXXXXXXX
 */
export function isValidPakistanPhone(raw: string): boolean {
  const cleaned = raw.trim().replace(/[\s-]/g, '');
  return /^(\+923\d{9}|03\d{9})$/.test(cleaned);
}

/**
 * Normalizes a valid Pakistani mobile number into E.164 format (+923XXXXXXXXX).
 * Preserves short emergency dial codes (e.g. 1122, 15) if explicitly passed.
 */
export function normalizePakistanPhone(raw: string): string {
  const cleaned = raw.trim().replace(/[\s-]/g, '');
  if (/^\+923\d{9}$/.test(cleaned)) {
    return cleaned;
  }
  if (/^03\d{9}$/.test(cleaned)) {
    return `+92${cleaned.slice(1)}`;
  }
  if (/^923\d{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  return cleaned.replace(/[^\d+]/g, '');
}

/**
 * Format an ISO timestamp in en-PK / Asia/Karachi (PKT) time.
 */
export function formatPktTime(isoOrMs: string | number | Date): string {
  try {
    const date = isoOrMs instanceof Date ? isoOrMs : new Date(isoOrMs);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat(PAKISTAN_LOCALE, {
      timeZone: PAKISTAN_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(date) + ' PKT';
  } catch {
    return String(isoOrMs);
  }
}

/**
 * Format an ISO timestamp with date and time in en-PK / Asia/Karachi (PKT).
 */
export function formatPktDateTime(isoOrMs: string | number | Date): string {
  try {
    const date = isoOrMs instanceof Date ? isoOrMs : new Date(isoOrMs);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat(PAKISTAN_LOCALE, {
      timeZone: PAKISTAN_TIMEZONE,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date) + ' PKT';
  } catch {
    return String(isoOrMs);
  }
}

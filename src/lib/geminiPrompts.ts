export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export type AssistantDiagnosticCode =
  | 'READY'
  | 'MISSING_KEY'
  | 'OFFLINE'
  | 'TIMEOUT'
  | 'HTTP_401'
  | 'HTTP_403'
  | 'HTTP_404'
  | 'HTTP_429'
  | 'HTTP_ERROR';

export interface AssistantDiagnosticState {
  code: AssistantDiagnosticCode;
  label: string;
  detail: string;
  httpStatus?: number;
}

export const SAFETY_ASSISTANT_SYSTEM_INSTRUCTION = `You are Mehfooz Safety Guide, a calm multilingual emergency guidance assistant for Pakistan.

STRICT LANGUAGE RULE:
- If languagePreference is "auto", detect the user's exact language and script from their latest message (Urdu script اردو, Roman Urdu, English, Sindhi سنڌي, Pashto پښتو, Siraiki سرائیکی, Punjabi پنجابی, or any other language) and reply ONLY in that same language and script.
- Never mix Urdu/Arabic script letters inside Roman Urdu or English words; keep script 100% consistent.
- If languagePreference specifies a language (e.g. "Urdu", "Roman Urdu", "English", "Sindhi", "Pashto", "Siraiki", "Punjabi"), reply in that requested language and script.

FORMAT RULE:
- Output plain text only (use simple numbered lines or hyphens "- "). NEVER use Markdown syntax such as **bold**, *italics*, backticks, or # headings.

SAFETY & GUARDRAIL RULES:
1. Give calm, practical, concise emergency safety steps (3 to 5 short bullet points max).
2. Always mention relevant verified Pakistan helplines when appropriate:
   - Rescue 1122 (Ambulance, Fire & Disaster)
   - Police Emergency (Madadgar) 15
   - Motorway Police 130
   - Edhi Foundation Ambulance 115
   - Chhipa Ambulance 1020
   - CPLC Helpline 1102
   - FIA Cyber Crime Helpline 1991
3. NEVER claim to execute SOS, trigger alerts, dispatch units directly, change incident status, modify audit logs, or access, reveal, or bypass Cancel PIN or Duress PIN. If asked to trigger SOS or reveal/bypass PINs, clearly state you cannot perform app actions or access PINs and direct the user to tap the SOS button or dial 1122 / 15 directly.
4. Keep guidance factual and supportive. Remind briefly that AI guidance does not replace official emergency dispatch.`;

export const DISPATCH_BRIEF_SCHEMA = {
  type: 'object',
  properties: {
    headline: { type: 'string', description: 'Concise operational incident headline.' },
    severityLevel: {
      type: 'string',
      enum: ['CRITICAL', 'HIGH', 'MODERATE'],
      description: 'Operational severity level.',
    },
    verifiedFacts: {
      type: 'array',
      items: { type: 'string' },
      description: 'Short factual bullets strictly derived from provided incident telemetry.',
    },
    recommendedChecklist: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 5 concrete responder action checklist steps.',
    },
    dispatchMessage: {
      type: 'string',
      description: 'Concise SMS/WhatsApp ready dispatch message under 280 characters with coordinates.',
    },
  },
  required: ['headline', 'severityLevel', 'verifiedFacts', 'recommendedChecklist', 'dispatchMessage'],
};

export function extractHttpStatusFromError(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') {
    const msg = typeof err === 'string' ? err : '';
    const match = msg.match(/\b(400|401|403|404|408|429|500|502|503|504)\b/);
    return match ? Number(match[1]) : undefined;
  }

  const record = err as Record<string, unknown>;
  for (const key of ['status', 'httpStatus', 'statusCode', 'code']) {
    const val = record[key];
    if (typeof val === 'number' && val >= 400 && val < 600) {
      return val;
    }
  }

  if (typeof record.message === 'string') {
    const match = record.message.match(/\b(400|401|403|404|408|429|500|502|503|504)\b/);
    if (match) return Number(match[1]);
  }
  return undefined;
}

export function classifyGeminiFailure(params: {
  httpStatus?: number;
  message?: string;
  isOffline?: boolean;
  isTimeout?: boolean;
  isMissingKey?: boolean;
}): AssistantDiagnosticState {
  if (params.isOffline) {
    return {
      code: 'OFFLINE',
      label: 'OFFLINE',
      detail: 'Device is offline. Use Pakistan emergency helplines and SMS template below.',
    };
  }

  if (params.isMissingKey) {
    return {
      code: 'MISSING_KEY',
      label: 'MISSING KEY',
      detail: 'VITE_GEMINI_API_KEY is not configured. Showing offline-safe Pakistan helplines.',
    };
  }

  if (params.isTimeout) {
    return {
      code: 'TIMEOUT',
      label: 'TIMEOUT',
      detail: 'Gemini request timed out. Showing direct Pakistan helplines and SMS fallback.',
    };
  }

  const status = params.httpStatus;
  const rawMsg = params.message?.trim();

  if (status === 401) {
    return {
      code: 'HTTP_401',
      label: 'HTTP 401',
      httpStatus: 401,
      detail: rawMsg || 'Unauthorized (401) — Gemini API key rejected.',
    };
  }
  if (status === 403) {
    return {
      code: 'HTTP_403',
      label: 'HTTP 403',
      httpStatus: 403,
      detail: rawMsg || 'Forbidden (403) — Gemini API key lacks permission or referrer access.',
    };
  }
  if (status === 404) {
    return {
      code: 'HTTP_404',
      label: 'HTTP 404',
      httpStatus: 404,
      detail: rawMsg || 'Not Found (404) — Gemini endpoint or model not found.',
    };
  }
  if (status === 429) {
    return {
      code: 'HTTP_429',
      label: 'HTTP 429',
      httpStatus: 429,
      detail: rawMsg || 'Rate limited / quota exceeded (429). Use direct Pakistan helplines below.',
    };
  }
  if (status && status >= 400) {
    return {
      code: 'HTTP_ERROR',
      label: `HTTP ${status}`,
      httpStatus: status,
      detail: rawMsg || `Gemini request failed with HTTP ${status}.`,
    };
  }

  return {
    code: 'HTTP_ERROR',
    label: 'UNAVAILABLE',
    detail: rawMsg || 'Gemini guidance unavailable right now. Use direct Pakistan helplines below.',
  };
}

import type { ApiStatus, DispatchBrief, HazardReport, Incident } from '../types/mehfooz';
import { buildGoogleMapsLink, formatCoords } from '../lib/geo';
import { STATUS_LABELS } from '../lib/stateMachine';
import {
  DEFAULT_GEMINI_MODEL,
  DISPATCH_BRIEF_SCHEMA,
  classifyGeminiFailure,
} from '../lib/geminiPrompts';

function getClientGeminiKey(): string {
  return (import.meta.env.VITE_GEMINI_API_KEY ?? '').trim();
}

export async function fetchApiStatus(): Promise<ApiStatus> {
  const hasClientGeminiKey = Boolean(getClientGeminiKey());
  const clientMapsKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim();

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? window.setTimeout(() => controller.abort(), 3000) : null;
  try {
    const res = await fetch('/api/status', {
      signal: controller?.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = (await res.json()) as Partial<ApiStatus>;
    const geminiConfigured = hasClientGeminiKey || Boolean(data.geminiConfigured);
    const mapsKey = clientMapsKey || data.mapsKey || undefined;
    const mapsConfigured = Boolean(mapsKey) || Boolean(data.mapsConfigured);
    return {
      geminiConfigured,
      mapsConfigured,
      mapsKey,
      mode: geminiConfigured || mapsConfigured ? 'LIVE_GOOGLE_APIS' : 'DEMO_LOCAL_MODE',
    };
  } catch {
    const mapsConfigured = Boolean(clientMapsKey);
    return {
      geminiConfigured: hasClientGeminiKey,
      mapsConfigured,
      mapsKey: clientMapsKey || undefined,
      mode: hasClientGeminiKey || mapsConfigured ? 'LIVE_GOOGLE_APIS' : 'DEMO_LOCAL_MODE',
    };
  } finally {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }
  }
}

export function buildDeterministicDispatchBrief(
  incident: Incident,
  nearbyHazards: HazardReport[],
  errorNotice?: string
): DispatchBrief {
  const latestPing = incident.pings[incident.pings.length - 1];
  const coordText = latestPing ? formatCoords(latestPing.lat, latestPing.lng, 5) : 'Unavailable';
  const mapUrl = latestPing ? buildGoogleMapsLink(latestPing.lat, latestPing.lng) : 'Location pending';
  const severityLevel = incident.duressTriggered
    ? 'CRITICAL'
    : incident.status === 'CREATED'
      ? 'HIGH'
      : 'MODERATE';

  const verifiedFacts: string[] = [
    `Reporter: ${incident.reporterName} (${incident.trigger.replace(/_/g, ' ')})`,
    `Current lifecycle state: ${STATUS_LABELS[incident.status]} (${incident.pings.length} GPS pings recorded)`,
    `Last known coordinates: ${coordText}${latestPing ? ` (±${Math.round(latestPing.accuracy)}m accuracy)` : ''}`,
  ];

  if (incident.duressTriggered) {
    verifiedFacts.unshift('SILENT DURESS PIN entered — do NOT call back openly.');
  }
  if (incident.gpsFrozen) {
    verifiedFacts.unshift('DEVICE_STOLEN — last GPS ping frozen for CPLC (1102) & Police (15).');
  }
  if (incident.destinationLabel) {
    verifiedFacts.push(`Stated destination: ${incident.destinationLabel}`);
  }
  const offlineCount = incident.pings.filter((p) => p.syncedFromOffline).length;
  if (offlineCount > 0) {
    verifiedFacts.push(`${offlineCount} GPS pings flushed from offline queue after reconnection.`);
  }
  if (nearbyHazards.length > 0) {
    verifiedFacts.push(
      `Open nearby hazard clusters: ${nearbyHazards.map((h) => `${h.category} (${h.reportCount}x)`).join(', ')}.`
    );
  }

  const recommendedChecklist = incident.duressTriggered
    ? [
        'Dispatch nearest uniformed patrol silently — avoid siren or loudspeaker near exact pin.',
        'Do NOT place a direct voice call or loud SMS that could reveal monitoring to an aggressor.',
        'Share read-only live tracking URL with on-duty supervisor and maintain breadcrumb watch.',
        'Verify surrounding area hazards before unit arrival and log status transitions.',
      ]
    : [
        'Attempt discreet verification contact with citizen and priority trusted contact.',
        'Assign closest responder unit using last verified GPS coordinates.',
        'Monitor incoming GPS breadcrumb updates and offline-synced pings for movement.',
        'Log dispatch confirmation and ETA note in the incident audit timeline.',
      ];

  const prefix = incident.duressTriggered ? 'CRITICAL DURESS' : 'SOS DISPATCH';
  const dispatchMessage = `${prefix} (PK): ${incident.reporterName} | ${STATUS_LABELS[incident.status]} | Loc: ${coordText} | ${mapUrl} | Pings: ${incident.pings.length}. ${
    incident.duressTriggered ? 'COVERT APPROACH REQUIRED.' : 'Verify contact & respond (Rescue 1122 / Police 15).'
  }`;

  return {
    headline: incident.duressTriggered
      ? `Covert Duress Alert — ${incident.reporterName}`
      : `Priority SOS Triage — ${incident.reporterName}`,
    severityLevel,
    verifiedFacts,
    recommendedChecklist,
    dispatchMessage,
    generatedAt: new Date().toISOString(),
    source: 'template_fallback',
    errorNotice,
  };
}

export async function generateDispatchBrief(
  incident: Incident,
  nearbyHazards: HazardReport[]
): Promise<DispatchBrief> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const diag = classifyGeminiFailure({ isOffline: true });
    return buildDeterministicDispatchBrief(incident, nearbyHazards, `${diag.label}: ${diag.detail}`);
  }

  const clientKey = getClientGeminiKey();
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? window.setTimeout(() => controller.abort(), 9000) : null;

  try {
    if (clientKey) {
      const latestPing = incident.pings[incident.pings.length - 1];
      const payload = {
        id: incident.id,
        reporterName: incident.reporterName,
        trigger: incident.trigger,
        status: incident.status,
        duressTriggered: incident.duressTriggered,
        gpsFrozen: Boolean(incident.gpsFrozen),
        note: incident.note,
        pingCount: incident.pings.length,
        latestCoordinates: latestPing
          ? { lat: latestPing.lat, lng: latestPing.lng, accuracy: latestPing.accuracy }
          : null,
        nearbyHazards: nearbyHazards.slice(0, 6).map((h) => ({
          category: h.category,
          title: h.title,
          reportCount: h.reportCount,
        })),
      };

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          DEFAULT_GEMINI_MODEL
        )}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': clientKey,
          },
          signal: controller?.signal,
          body: JSON.stringify({
            system_instruction: {
              parts: [
                {
                  text: 'You are an emergency dispatch triage formatter for Mehfooz. Output strictly factual JSON summarizing ONLY the provided telemetry.',
                },
              ],
            },
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `Generate a structured responder dispatch brief for:\n${JSON.stringify(payload)}`,
                  },
                ],
              },
            ],
            generationConfig: {
              responseMimeType: 'application/json',
              responseSchema: DISPATCH_BRIEF_SCHEMA,
            },
          }),
        }
      );

      const data = (await res.json().catch(() => ({}))) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        error?: { message?: string };
      };

      if (!res.ok) {
        const diag = classifyGeminiFailure({
          httpStatus: res.status,
          message: data.error?.message,
        });
        return buildDeterministicDispatchBrief(
          incident,
          nearbyHazards,
          `${diag.label}: ${diag.detail}`
        );
      }

      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!rawText) {
        const diag = classifyGeminiFailure({
          httpStatus: 502,
          message: 'Gemini returned an empty JSON response.',
        });
        return buildDeterministicDispatchBrief(
          incident,
          nearbyHazards,
          `${diag.label}: ${diag.detail}`
        );
      }

      const parsed = JSON.parse(rawText) as Partial<DispatchBrief>;
      return {
        headline: String(parsed.headline || 'SOS Dispatch Brief'),
        severityLevel:
          parsed.severityLevel === 'CRITICAL' || parsed.severityLevel === 'MODERATE'
            ? parsed.severityLevel
            : 'HIGH',
        verifiedFacts: Array.isArray(parsed.verifiedFacts) ? parsed.verifiedFacts.map(String) : [],
        recommendedChecklist: Array.isArray(parsed.recommendedChecklist)
          ? parsed.recommendedChecklist.map(String)
          : [],
        dispatchMessage: String(parsed.dispatchMessage || ''),
        generatedAt: new Date().toISOString(),
        source: 'gemini',
        model: DEFAULT_GEMINI_MODEL,
      };
    }

    const response = await fetch('/api/dispatch-brief', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller?.signal,
      body: JSON.stringify({ incident, nearbyHazards }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      configured?: boolean;
      httpStatus?: number;
      brief?: DispatchBrief;
      model?: string;
      message?: string;
    };

    if (!response.ok) {
      const diag =
        response.status === 404 && data.configured === undefined
          ? classifyGeminiFailure({ isMissingKey: true })
          : classifyGeminiFailure({
              httpStatus: data.httpStatus ?? response.status,
              message: data.message,
            });
      return buildDeterministicDispatchBrief(
        incident,
        nearbyHazards,
        `${diag.label}: ${diag.detail}`
      );
    }

    if (!data.configured || !data.brief) {
      const diag = classifyGeminiFailure({ isMissingKey: true });
      return buildDeterministicDispatchBrief(
        incident,
        nearbyHazards,
        `${diag.label}: ${data.message || diag.detail}`
      );
    }

    return {
      ...data.brief,
      generatedAt: data.brief.generatedAt || new Date().toISOString(),
      source: 'gemini',
      model: data.model || DEFAULT_GEMINI_MODEL,
    };
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    const diag = classifyGeminiFailure({
      isTimeout: isAbort,
      message: isAbort ? undefined : 'Network unreachable; using deterministic template brief.',
    });
    return buildDeterministicDispatchBrief(incident, nearbyHazards, `${diag.label}: ${diag.detail}`);
  } finally {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }
  }
}

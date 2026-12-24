import {
  type AssistantDiagnosticState,
  DEFAULT_GEMINI_MODEL,
  SAFETY_ASSISTANT_SYSTEM_INSTRUCTION,
  classifyGeminiFailure,
} from '../lib/geminiPrompts';

export type AssistantLanguageOption =
  | 'auto'
  | 'English'
  | 'Urdu (اردو)'
  | 'Roman Urdu'
  | 'Punjabi (پنجابی)'
  | 'Pashto (پښتو)'
  | 'Sindhi (سنڌي)'
  | 'Siraiki (سرائیکی)';

export const ASSISTANT_LANGUAGE_OPTIONS: Array<{ value: AssistantLanguageOption; label: string }> = [
  { value: 'auto', label: 'Auto-detect' },
  { value: 'English', label: 'English' },
  { value: 'Urdu (اردو)', label: 'اردو' },
  { value: 'Roman Urdu', label: 'Roman Urdu' },
  { value: 'Punjabi (پنجابی)', label: 'پنجابی' },
  { value: 'Pashto (پښتو)', label: 'پښتو' },
  { value: 'Sindhi (سنڌي)', label: 'سنڌي' },
  { value: 'Siraiki (سرائیکی)', label: 'سرائیکی' },
];

export interface AssistantTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface SafetyAssistantResult {
  ok: boolean;
  reply?: string;
  model?: string;
  fallbackMode: boolean;
  diagnostic: AssistantDiagnosticState;
  notice?: string;
}

export function getClientGeminiKey(): string {
  return (import.meta.env.VITE_GEMINI_API_KEY ?? '').trim();
}

async function callClientGeminiRest(params: {
  apiKey: string;
  promptInput: string;
  timeoutMs: number;
}): Promise<SafetyAssistantResult> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? window.setTimeout(() => controller.abort(), params.timeoutMs) : null;

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      DEFAULT_GEMINI_MODEL
    )}:generateContent`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': params.apiKey,
      },
      signal: controller?.signal,
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: SAFETY_ASSISTANT_SYSTEM_INSTRUCTION }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: params.promptInput }],
          },
        ],
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      error?: { message?: string; status?: string };
    };

    if (!res.ok) {
      const diagnostic = classifyGeminiFailure({
        httpStatus: res.status,
        message: data.error?.message || `Gemini API returned HTTP ${res.status}`,
      });
      return {
        ok: false,
        fallbackMode: true,
        diagnostic,
        notice: diagnostic.detail,
      };
    }

    const reply = data.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('')
      .trim();

    if (!reply) {
      const diagnostic = classifyGeminiFailure({
        httpStatus: 502,
        message: 'Gemini returned an empty response payload.',
      });
      return {
        ok: false,
        fallbackMode: true,
        diagnostic,
        notice: diagnostic.detail,
      };
    }

    return {
      ok: true,
      fallbackMode: false,
      reply,
      model: DEFAULT_GEMINI_MODEL,
      diagnostic: {
        code: 'READY',
        label: 'READY',
        detail: `Live (${DEFAULT_GEMINI_MODEL})`,
      },
    };
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    const diagnostic = classifyGeminiFailure({
      isTimeout: isAbort,
      message: isAbort
        ? undefined
        : err instanceof Error
          ? err.message
          : 'Network failure calling Gemini API.',
    });
    return {
      ok: false,
      fallbackMode: true,
      diagnostic,
      notice: diagnostic.detail,
    };
  } finally {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }
  }
}

export async function askSafetyAssistant(params: {
  message: string;
  languagePreference: AssistantLanguageOption;
  history: AssistantTurn[];
  routeContext: string;
  isBrowserOnline: boolean;
}): Promise<SafetyAssistantResult> {
  if (!params.isBrowserOnline) {
    const diagnostic = classifyGeminiFailure({ isOffline: true });
    return {
      ok: false,
      fallbackMode: true,
      diagnostic,
      notice: diagnostic.detail,
    };
  }

  const recentHistory = params.history
    .slice(-6)
    .map((item) => `${item.role === 'user' ? 'User' : 'Guide'}: ${item.text.slice(0, 600)}`)
    .join('\n');

  const promptInput = [
    `languagePreference: ${params.languagePreference}`,
    params.routeContext ? `currentView: ${params.routeContext}` : '',
    recentHistory ? `Recent conversation:\n${recentHistory}` : '',
    `Latest user message:\n${params.message}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  // 1. Read ONLY import.meta.env.VITE_GEMINI_API_KEY on the client when provided
  const clientKey = getClientGeminiKey();
  if (clientKey) {
    return callClientGeminiRest({
      apiKey: clientKey,
      promptInput,
      timeoutMs: 8000,
    });
  }

  // 2. Otherwise call the app's server endpoint (short timeout)
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? window.setTimeout(() => controller.abort(), 9500) : null;

  try {
    const res = await fetch('/api/safety-assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller?.signal,
      body: JSON.stringify({
        message: params.message,
        languagePreference: params.languagePreference,
        history: params.history.slice(-6),
        routeContext: params.routeContext,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      configured?: boolean;
      httpStatus?: number;
      reply?: string;
      model?: string;
      message?: string;
    };

    if (!res.ok) {
      // On static deployments (Netlify/Vercel) where /api/* does not exist, report missing VITE_GEMINI_API_KEY explicitly
      if (res.status === 404 && data.configured === undefined) {
        const diagnostic = classifyGeminiFailure({ isMissingKey: true });
        return {
          ok: false,
          fallbackMode: true,
          diagnostic,
          notice: diagnostic.detail,
        };
      }

      const status = data.httpStatus ?? res.status;
      const diagnostic = classifyGeminiFailure({
        httpStatus: status,
        message: data.message,
      });
      return {
        ok: false,
        fallbackMode: true,
        diagnostic,
        notice: diagnostic.detail,
      };
    }

    if (!data.configured) {
      const diagnostic = classifyGeminiFailure({ isMissingKey: true });
      return {
        ok: false,
        fallbackMode: true,
        diagnostic,
        notice: diagnostic.detail,
      };
    }

    if (!data.reply) {
      const diagnostic = classifyGeminiFailure({
        httpStatus: 502,
        message: 'Assistant returned an empty response.',
      });
      return {
        ok: false,
        fallbackMode: true,
        diagnostic,
        notice: diagnostic.detail,
      };
    }

    const usedModel = data.model || DEFAULT_GEMINI_MODEL;
    return {
      ok: true,
      fallbackMode: false,
      reply: data.reply,
      model: usedModel,
      diagnostic: {
        code: 'READY',
        label: 'READY',
        detail: `Live (${usedModel})`,
      },
    };
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    const diagnostic = classifyGeminiFailure({
      isTimeout: isAbort,
      message: isAbort ? undefined : 'Unable to reach Gemini service. Showing offline Pakistan helplines.',
    });
    return {
      ok: false,
      fallbackMode: true,
      diagnostic,
      notice: diagnostic.detail,
    };
  } finally {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }
  }
}

import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  MessageCircle,
  MessageSquare,
  Phone,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import { PAKISTAN_EMERGENCY_SERVICES } from '../lib/pakistan';
import { buildSmsFallbackMessage, buildSmsFallbackUri } from '../lib/geo';
import type { AssistantDiagnosticState } from '../lib/geminiPrompts';
import type { TrustedContact } from '../types/mehfooz';
import {
  ASSISTANT_LANGUAGE_OPTIONS,
  type AssistantLanguageOption,
  type AssistantTurn,
  askSafetyAssistant,
  getClientGeminiKey,
} from '../services/safetyAssistantService';

interface SafetyAssistantDrawerProps {
  routeContext: string;
  geminiConfigured: boolean;
  isBrowserOnline: boolean;
  citizenName: string;
  primaryContact?: TrustedContact;
  currentCoords: { lat: number; lng: number } | null;
}

interface ChatMessage extends AssistantTurn {
  id: string;
}

const QUICK_PROMPTS = [
  'What should I do right now in an emergency?',
  'مجھے فوری مدد چاہیے، کیا کروں؟',
  'Koi mera peecha kar raha hai',
  'Medical emergency first aid',
];

function computeInitialDiagnostic(
  geminiConfigured: boolean,
  isBrowserOnline: boolean
): AssistantDiagnosticState {
  if (!isBrowserOnline) {
    return {
      code: 'OFFLINE',
      label: 'OFFLINE',
      detail: 'Device is offline. Pakistan helpline cards and SMS fallback are ready.',
    };
  }
  const hasKey = Boolean(getClientGeminiKey()) || geminiConfigured;
  if (!hasKey) {
    return {
      code: 'MISSING_KEY',
      label: 'MISSING KEY',
      detail: 'VITE_GEMINI_API_KEY is not set. Static Pakistan helplines & SMS fallback ready.',
    };
  }
  return {
    code: 'READY',
    label: 'READY',
    detail: getClientGeminiKey()
      ? 'Client VITE_GEMINI_API_KEY active'
      : 'Server Gemini proxy active',
  };
}

export function SafetyAssistantDrawer({
  routeContext,
  geminiConfigured,
  isBrowserOnline,
  citizenName,
  primaryContact,
  currentCoords,
}: SafetyAssistantDrawerProps) {
  const [open, setOpen] = useState(false);
  const [language, setLanguage] = useState<AssistantLanguageOption>('auto');
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [copiedSms, setCopiedSms] = useState(false);
  const [diagnostic, setDiagnostic] = useState<AssistantDiagnosticState>(() =>
    computeInitialDiagnostic(geminiConfigured, isBrowserOnline)
  );
  const [showFallbackCards, setShowFallbackCards] = useState(
    () => !isBrowserOnline || (!geminiConfigured && !getClientGeminiKey())
  );
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || !bodyScrollRef.current) return;
    bodyScrollRef.current.scrollTop = bodyScrollRef.current.scrollHeight;
  }, [open, messages.length, loading, showFallbackCards, diagnostic.code]);

  useEffect(() => {
    setDiagnostic((prev) => {
      // Preserve explicit HTTP error diagnostics until the next message or connectivity change
      if (
        prev.code.startsWith('HTTP_') &&
        isBrowserOnline
      ) {
        return prev;
      }
      return computeInitialDiagnostic(geminiConfigured, isBrowserOnline);
    });
    if (!isBrowserOnline) {
      setShowFallbackCards(true);
    }
  }, [geminiConfigured, isBrowserOnline]);

  const smsPayload = {
    phone: primaryContact?.phone,
    reporterName: citizenName || 'Citizen',
    lat: currentCoords?.lat ?? null,
    lng: currentCoords?.lng ?? null,
    timestampIso: new Date().toISOString(),
  };
  const smsHref = buildSmsFallbackUri(smsPayload);
  const smsTemplate = buildSmsFallbackMessage(smsPayload);

  const handleCopySmsTemplate = async () => {
    try {
      await navigator.clipboard.writeText(smsTemplate);
      setCopiedSms(true);
      window.setTimeout(() => setCopiedSms(false), 1800);
    } catch {
      setCopiedSms(false);
    }
  };

  const sendMessage = async (textToSend: string) => {
    const clean = textToSend.trim();
    if (!clean || loading) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: clean,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    const result = await askSafetyAssistant({
      message: clean,
      languagePreference: language,
      history: nextHistory.map(({ role, text }) => ({ role, text })),
      routeContext,
      isBrowserOnline,
    });

    setDiagnostic(result.diagnostic);

    if (result.ok && result.reply) {
      setMessages((prev) => [
        ...prev,
        { id: `a_${Date.now()}`, role: 'assistant', text: result.reply! },
      ]);
      setShowFallbackCards(false);
    } else {
      setShowFallbackCards(true);
    }

    setLoading(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const diagTone =
    diagnostic.code === 'READY'
      ? 'border-healthy-border bg-healthy-soft/50 text-healthy-text'
      : diagnostic.code === 'MISSING_KEY' || diagnostic.code === 'OFFLINE' || diagnostic.code === 'TIMEOUT'
        ? 'border-warning-border bg-warning-soft/50 text-warning-text'
        : 'border-danger-border bg-danger-soft text-danger-text';

  return (
    <>
      {!open && (
        <button
          type="button"
          data-testid="safety-assistant-trigger"
          onClick={() => setOpen(true)}
          aria-label="Open multilingual Safety Guide"
          className="fixed bottom-20 right-4 z-40 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-accent-border bg-surface px-4 py-2.5 text-xs font-semibold text-accent shadow-lg hover:bg-elevated transition-colors cursor-pointer md:bottom-6 md:right-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" />
          <span>Safety Guide</span>
        </button>
      )}

      {open && (
        <aside
          role="dialog"
          aria-label="Multilingual Safety Assistant"
          data-testid="safety-assistant-drawer"
          className="fixed bottom-20 right-4 z-40 flex max-h-[78vh] w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-2xl border border-subtle bg-surface shadow-2xl md:bottom-6 md:right-6"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-subtle bg-canvas px-4 py-3">
            <div>
              <div className="flex items-center gap-2">
                <MessageCircle className="h-4 w-4 text-accent" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-ink">Safety Guide</h2>
              </div>
              <p className="text-[11px] text-muted whitespace-nowrap">
                Urdu · English · Regional PK
              </p>
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Select reply language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as AssistantLanguageOption)}
                className="rounded-md border border-subtle bg-surface px-2 py-1 text-[11px] text-ink focus:border-accent focus:outline-none"
              >
                {ASSISTANT_LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Safety Guide"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-subtle bg-surface text-muted hover:text-ink cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Mandatory Non-Dispatch Disclaimer */}
          <div className="flex items-start gap-2 border-b border-subtle bg-elevated/60 px-4 py-2 text-[11px] text-muted leading-snug">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
            <span>
              AI guidance does not replace emergency dispatch and cannot trigger SOS or access PINs. Call{' '}
              <a href="tel:1122" className="font-mono font-semibold text-accent hover:underline">
                1122
              </a>{' '}
              or{' '}
              <a href="tel:15" className="font-mono font-semibold text-accent hover:underline">
                15
              </a>{' '}
              in danger.
            </span>
          </div>

          {/* Explicit Diagnostic Status Bar */}
          <div
            data-testid="assistant-diagnostic-state"
            className={`flex items-center justify-between gap-2 border-b px-4 py-1.5 text-[11px] ${diagTone}`}
          >
            <span className="font-mono font-semibold shrink-0">{diagnostic.label}</span>
            <span className="truncate opacity-90" title={diagnostic.detail}>
              {diagnostic.detail}
            </span>
          </div>

          {/* Body */}
          <div ref={bodyScrollRef} className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
            {messages.length === 0 && (
              <div className="space-y-2.5">
                <p className="text-xs text-muted leading-relaxed">
                  Write in Urdu, Roman Urdu, English, Punjabi, Pashto, Sindhi, or Siraiki for calm step-by-step safety help.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="rounded-md border border-subtle bg-canvas px-2.5 py-1.5 text-left text-[11px] text-ink-secondary hover:border-accent-border hover:text-accent cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-lg px-3 py-2.5 leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'ml-6 border border-accent-border bg-accent-soft text-ink'
                    : 'mr-4 border border-subtle bg-canvas text-ink-secondary'
                }`}
              >
                {msg.text}
              </div>
            ))}

            {loading && (
              <div className="mr-4 rounded-lg border border-subtle bg-canvas px-3 py-2 text-muted">
                Contacting Safety Guide (8s timeout)…
              </div>
            )}

            {/* Static Offline-Safe Pakistan Helpline Cards & SMS Fallback */}
            {(showFallbackCards || !isBrowserOnline || diagnostic.code !== 'READY') && (
              <div
                data-testid="assistant-offline-fallback"
                className="space-y-2.5 rounded-xl border border-warning-border bg-warning-soft/40 p-3"
              >
                <p className="text-[11px] font-medium text-warning-text">
                  [{diagnostic.label}] {diagnostic.detail}
                </p>

                <div className="grid grid-cols-2 gap-1.5">
                  {PAKISTAN_EMERGENCY_SERVICES.map((service) => (
                    <a
                      key={service.id}
                      href={`tel:${service.number}`}
                      className="flex items-center justify-between gap-1.5 rounded-md border border-subtle bg-canvas px-2.5 py-2 text-[11px] hover:border-accent-border"
                    >
                      <span className="truncate font-medium text-ink">
                        {service.name.replace(' Foundation Ambulance', '').replace(' Emergency (Madadgar)', '').replace(' Helpline', '')}
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 font-mono font-bold text-accent tabular-nums">
                        <Phone className="h-3 w-3" aria-hidden="true" />
                        {service.number}
                      </span>
                    </a>
                  ))}
                </div>

                <div className="rounded-md border border-subtle bg-canvas p-2.5 text-[11px] text-muted space-y-2">
                  <div className="flex items-center gap-1.5 font-semibold text-ink">
                    <ShieldAlert className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                    <span>Offline SMS Template</span>
                  </div>
                  <p className="font-mono text-[10px] text-ink-secondary bg-surface rounded p-2 border border-subtle break-words">
                    {smsTemplate}
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href={smsHref}
                      className="inline-flex items-center gap-1.5 font-semibold text-accent hover:underline"
                    >
                      <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      Open SMS ({primaryContact ? primaryContact.phone : '+92'})
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopySmsTemplate()}
                      className="inline-flex items-center gap-1 font-medium text-ink-secondary hover:text-ink cursor-pointer"
                    >
                      {copiedSms ? (
                        <>
                          <Check className="h-3 w-3 text-healthy" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" aria-hidden="true" />
                          Copy SMS
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Input */}
          <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-subtle bg-canvas p-3">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask in Urdu, Roman Urdu, English…"
              aria-label="Ask safety assistant"
              className="flex-1 rounded-lg border border-subtle bg-surface px-3 py-2 text-xs text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading}
              aria-label="Send message"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-accent bg-accent text-accent-fg hover:bg-accent-hover disabled:opacity-45 cursor-pointer"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </aside>
      )}
    </>
  );
}

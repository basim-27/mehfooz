import { useState } from 'react';
import { Lock, Shield, UserCheck } from 'lucide-react';
import { isValidPakistanPhone } from '../lib/pakistan';
import type { AuthSessionState } from '../types/mehfooz';

interface OnboardingScreenProps {
  session: AuthSessionState;
  onComplete: (params: {
    fullName: string;
    phone: string;
    cancelPin: string;
    duressPin: string;
    primaryContact: {
      name: string;
      phone: string;
      relation: string;
    };
  }) => Promise<void>;
  onSignOut: () => void;
}

export function OnboardingScreen({ session, onComplete, onSignOut }: OnboardingScreenProps) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [cancelPin, setCancelPin] = useState('');
  const [duressPin, setDuressPin] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactRelation, setContactRelation] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!fullName.trim()) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!isValidPakistanPhone(phone)) {
      setErrorMsg('Enter a valid Pakistani mobile number (+92 3XX XXXXXXX or 03XX-XXXXXXX).');
      return;
    }
    if (!/^\d{4}$/.test(cancelPin) || !/^\d{4}$/.test(duressPin)) {
      setErrorMsg('Both Cancel PIN and Duress PIN must be exactly 4 digits.');
      return;
    }
    if (cancelPin === duressPin) {
      setErrorMsg('Cancel PIN and Duress PIN must be distinct.');
      return;
    }
    if (!contactName.trim()) {
      setErrorMsg('Add at least 1 real Trusted Contact name.');
      return;
    }
    if (!isValidPakistanPhone(contactPhone)) {
      setErrorMsg('Trusted Contact requires a valid Pakistani mobile number (+92 3XX XXXXXXX or 03XX-XXXXXXX).');
      return;
    }

    setSubmitting(true);
    try {
      await onComplete({
        fullName: fullName.trim(),
        phone: phone.trim(),
        cancelPin,
        duressPin,
        primaryContact: {
          name: contactName.trim(),
          phone: contactPhone.trim(),
          relation: contactRelation.trim() || 'Family',
        },
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas px-4 py-10 text-ink sm:px-6">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-subtle pb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-accent-border bg-accent-soft text-accent">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
                Complete Your Safety Profile
              </h1>
              <p className="text-xs text-muted">
                {session.email
                  ? `Signed in as ${session.email}`
                  : 'Guest session · saved securely on this device'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="text-xs font-medium text-muted hover:text-ink cursor-pointer"
          >
            Sign out
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-6 rounded-xl border border-subtle bg-surface p-6"
        >
          {/* Identity */}
          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-ink">1. Your Details</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="onb-name" className="block text-xs font-medium text-muted">
                  Full Name
                </label>
                <input
                  id="onb-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your real name"
                  className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                />
              </div>
              <div>
                <label htmlFor="onb-phone" className="block text-xs font-medium text-muted">
                  Pakistani Mobile Number
                </label>
                <input
                  id="onb-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+92 300 1234567"
                  className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3.5 py-2.5 font-mono text-sm text-ink tabular-nums placeholder:text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                />
              </div>
            </div>
          </div>

          {/* Hashed PINs */}
          <div className="space-y-4 border-t border-subtle pt-5">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-accent" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-ink">2. Safety &amp; Duress PINs</h2>
            </div>
            <p className="text-xs text-muted leading-relaxed">
              Hashed locally with SHA-256 before storage. Entering your <strong className="text-ink">Cancel PIN</strong> safely ends an active SOS. Entering your <strong className="text-danger-text">Duress PIN</strong> appears to cancel on screen while silently keeping GPS tracking active.
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="onb-cancel-pin" className="block text-xs font-medium text-muted">
                  4-Digit Cancel PIN
                </label>
                <input
                  id="onb-cancel-pin"
                  type="password"
                  inputMode="numeric"
                  required
                  maxLength={4}
                  value={cancelPin}
                  onChange={(e) => setCancelPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="••••"
                  className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3.5 py-2.5 font-mono text-sm tracking-widest text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                />
              </div>
              <div>
                <label htmlFor="onb-duress-pin" className="block text-xs font-medium text-muted">
                  4-Digit Duress PIN (must differ)
                </label>
                <input
                  id="onb-duress-pin"
                  type="password"
                  inputMode="numeric"
                  required
                  maxLength={4}
                  value={duressPin}
                  onChange={(e) => setDuressPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="••••"
                  className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3.5 py-2.5 font-mono text-sm tracking-widest text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                />
              </div>
            </div>
          </div>

          {/* Primary Trusted Contact */}
          <div className="space-y-4 border-t border-subtle pt-5">
            <h2 className="text-sm font-semibold text-ink">3. Primary Trusted Contact</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="onb-cnt-name" className="block text-xs font-medium text-muted">
                  Contact Name
                </label>
                <input
                  id="onb-cnt-name"
                  type="text"
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Full name"
                  className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                />
              </div>
              <div>
                <label htmlFor="onb-cnt-phone" className="block text-xs font-medium text-muted">
                  Pakistani Mobile
                </label>
                <input
                  id="onb-cnt-phone"
                  type="tel"
                  required
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="03XX-XXXXXXX"
                  className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3.5 py-2.5 font-mono text-sm text-ink tabular-nums placeholder:text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                />
              </div>
              <div>
                <label htmlFor="onb-cnt-rel" className="block text-xs font-medium text-muted">
                  Relation
                </label>
                <input
                  id="onb-cnt-rel"
                  type="text"
                  value={contactRelation}
                  onChange={(e) => setContactRelation(e.target.value)}
                  placeholder="Parent, Sibling, Friend"
                  className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                />
              </div>
            </div>
          </div>

          {errorMsg && (
            <p
              role="alert"
              className="rounded-lg border border-warning-border bg-warning-soft px-3.5 py-2.5 text-xs text-warning-text"
            >
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg border border-accent bg-accent px-4 py-2.5 text-sm font-semibold text-accent-fg hover:bg-accent-hover transition-colors disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <UserCheck className="h-4 w-4" aria-hidden="true" />
            {submitting ? 'Saving Profile...' : 'Save Profile & Open Mehfooz'}
          </button>
        </form>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Shield, UserPlus, LogIn, UserCheck } from 'lucide-react';
import { getDataBackendMode, getSupabaseClient } from '../lib/supabaseClient';
import { PakistanEmergencyDirectory } from './PakistanEmergencyDirectory';
import { createId } from '../lib/crypto';
import type { AuthSessionState } from '../types/mehfooz';

interface AuthScreenProps {
  onAuthenticated: (session: AuthSessionState) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const backendMode = getDataBackendMode();
  const isLive = backendMode === 'SUPABASE_LIVE';

  const [tab, setTab] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const sb = getSupabaseClient();
    if (!sb) {
      setErrorMsg(
        'Supabase environment keys are not configured yet. Use "Continue as Guest" to run locally with offline queue support, or add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
      );
      return;
    }

    if (!email.trim() || password.length < 6) {
      setErrorMsg('Enter a valid email address and a password of at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      if (tab === 'signin') {
        const { data, error } = await sb.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          setErrorMsg(error.message);
          return;
        }
        if (data.user) {
          onAuthenticated({
            userId: data.user.id,
            email: data.user.email ?? email.trim(),
            isAnonymous: false,
            provider: 'supabase',
          });
        }
      } else {
        const { data, error } = await sb.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) {
          setErrorMsg(error.message);
          return;
        }
        if (data.session && data.user) {
          onAuthenticated({
            userId: data.user.id,
            email: data.user.email ?? email.trim(),
            isAnonymous: false,
            provider: 'supabase',
          });
        } else {
          setInfoMsg(
            'Account created. Check your email inbox to confirm your address, then sign in.'
          );
          setTab('signin');
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleContinueAsGuest = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const sb = getSupabaseClient();
      if (sb) {
        const { data, error } = await sb.auth.signInAnonymously();
        if (!error && data.user) {
          onAuthenticated({
            userId: data.user.id,
            isAnonymous: true,
            provider: 'supabase',
          });
          return;
        }
      }
      // Safe local guest identity when Supabase is unconfigured or anonymous sign-in is disabled
      onAuthenticated({
        userId: createId('guest'),
        isAnonymous: true,
        provider: 'local_guest',
      });
    } catch {
      onAuthenticated({
        userId: createId('guest'),
        isAnonymous: true,
        provider: 'local_guest',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas px-4 py-10 text-ink sm:px-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-subtle pb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-accent-border bg-accent-soft text-accent">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-ink">
                Mehfooz Pakistan
              </h1>
              <p className="text-xs text-muted">
                Public safety &amp; emergency response · Real-time PKT tracking
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center rounded border px-2.5 py-1 font-mono text-[11px] font-medium ${
              isLive
                ? 'border-healthy-border bg-healthy-soft text-healthy-text'
                : 'border-warning-border bg-warning-soft text-warning-text'
            }`}
          >
            {backendMode}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-xl border border-subtle bg-surface p-6 lg:col-span-5">
            <div className="mb-5 grid grid-cols-2 gap-1 rounded-lg border border-subtle bg-canvas p-1">
              <button
                type="button"
                onClick={() => {
                  setTab('signin');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className={`min-h-[38px] rounded-md text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  tab === 'signin'
                    ? 'bg-accent-soft text-accent border border-accent-border'
                    : 'text-muted hover:text-ink border border-transparent'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('signup');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className={`min-h-[38px] rounded-md text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  tab === 'signup'
                    ? 'bg-accent-soft text-accent border border-accent-border'
                    : 'text-muted hover:text-ink border border-transparent'
                }`}
              >
                Sign Up
              </button>
            </div>

            <form onSubmit={(e) => void handleEmailAuth(e)} className="space-y-4">
              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-muted">
                  Email address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.pk"
                  className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-muted">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={tab === 'signin' ? 'current-password' : 'new-password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
                />
              </div>

              {errorMsg && (
                <p
                  role="alert"
                  className="rounded-lg border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning-text"
                >
                  {errorMsg}
                </p>
              )}

              {infoMsg && (
                <p
                  role="status"
                  className="rounded-lg border border-healthy-border bg-healthy-soft px-3 py-2 text-xs text-healthy-text"
                >
                  {infoMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-accent bg-accent px-4 py-2.5 text-sm font-semibold text-accent-fg hover:bg-accent-hover transition-colors disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {tab === 'signin' ? (
                  <>
                    <LogIn className="h-4 w-4" aria-hidden="true" />
                    {submitting ? 'Signing in...' : 'Sign In'}
                  </>
                ) : (
                  <>
                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                    {submitting ? 'Creating account...' : 'Create Account'}
                  </>
                )}
              </button>
            </form>

            <div className="my-5 flex items-center gap-3 text-[11px] text-faint">
              <span className="h-px flex-1 bg-subtle" />
              <span>OR</span>
              <span className="h-px flex-1 bg-subtle" />
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleContinueAsGuest()}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-subtle bg-canvas px-4 py-2 text-xs font-medium text-ink-secondary hover:bg-elevated hover:text-ink hover:border-strong transition-colors disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <UserCheck className="h-4 w-4 text-accent" aria-hidden="true" />
              Continue as Guest
            </button>
            <p className="mt-2.5 text-center text-[11px] text-faint">
              {isLive
                ? 'Guest mode uses Supabase Anonymous Auth when enabled, or local offline storage.'
                : 'No Supabase project connected yet — Guest mode runs locally with zero mock data.'}
            </p>
          </section>

          <div className="lg:col-span-7">
            <PakistanEmergencyDirectory compact />
            <div className="mt-4 rounded-xl border border-subtle bg-surface p-5 text-xs text-muted leading-relaxed">
              <strong className="text-ink">In immediate danger?</strong> Do not wait to sign in. Call{' '}
              <a href="tel:1122" className="font-mono font-semibold text-accent hover:underline tabular-nums">
                1122
              </a>{' '}
              (Rescue) or{' '}
              <a href="tel:15" className="font-mono font-semibold text-accent hover:underline tabular-nums">
                15
              </a>{' '}
              (Police Emergency) directly from your device.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

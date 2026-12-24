import { useState } from 'react';
import {
  Check,
  ChevronDown,
  Cpu,
  Download,
  EyeOff,
  Lock,
  LogOut,
  Palette,
  Plus,
  Smartphone,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { ApiStatus, DataBackendMode, TrustedContact, UserSettings } from '../types/mehfooz';
import { isValidPakistanPhone, normalizePakistanPhone } from '../lib/pakistan';
import { THEME_OPTIONS, type ThemeId } from '../lib/theme';
import { isSwOptedIn, setSwOptIn, usePWAInstall } from '../lib/pwa';
import { PAKISTAN_CARRIERS, isValidOptionalImei, normalizeImei } from '../lib/snatchKit';

interface SettingsPageProps {
  settings: UserSettings;
  contacts: TrustedContact[];
  apiStatus: ApiStatus;
  dataBackendMode: DataBackendMode;
  queuedCount: number;
  isBrowserOnline: boolean;
  themeId: ThemeId;
  onSelectTheme: (themeId: ThemeId) => void;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onUpdatePins: (cancelPin: string, duressPin: string) => Promise<void>;
  onUpsertContact: (contact: Omit<TrustedContact, 'id'> & { id?: string }) => void;
  onDeleteContact: (contactId: string) => void;
  onFlushQueue: () => void;
  onSignOut: () => void;
  onClearLocalData: () => void;
}

export function SettingsPage({
  settings,
  contacts,
  apiStatus,
  dataBackendMode,
  queuedCount,
  isBrowserOnline,
  themeId,
  onSelectTheme,
  onUpdateSettings,
  onUpdatePins,
  onUpsertContact,
  onDeleteContact,
  onFlushQueue,
  onSignOut,
  onClearLocalData,
}: SettingsPageProps) {
  const [cancelPin, setCancelPin] = useState('');
  const [duressPin, setDuressPin] = useState('');
  const [pinMsg, setPinMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [name, setName] = useState('');
  const [relation, setRelation] = useState('');
  const [phone, setPhone] = useState('');
  const [priority, setPriority] = useState(contacts.length + 1);
  const [contactError, setContactError] = useState<string | null>(null);

  const [citizenName, setCitizenName] = useState(settings.citizenName);
  const [citizenPhone, setCitizenPhone] = useState(settings.citizenPhone);
  const [responderName, setResponderName] = useState(settings.responderName);
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [themeSectionOpen, setThemeSectionOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);

  const [deviceModel, setDeviceModel] = useState(settings.deviceMetadata?.model ?? '');
  const [deviceImei1, setDeviceImei1] = useState(settings.deviceMetadata?.imei1 ?? '');
  const [deviceImei2, setDeviceImei2] = useState(settings.deviceMetadata?.imei2 ?? '');
  const [deviceCarrier, setDeviceCarrier] = useState(settings.deviceMetadata?.carrier ?? '');
  const [deviceMsg, setDeviceMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [swOptIn, setSwOptInState] = useState(() => isSwOptedIn());
  const [swStatusMsg, setSwStatusMsg] = useState<string | null>(null);
  const pwa = usePWAInstall();

  const hasWebCrypto =
    typeof window !== 'undefined' &&
    Boolean(window.crypto?.subtle && typeof window.crypto.subtle.digest === 'function');

  const handleSavePins = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMsg(null);
    if (!/^\d{4}$/.test(cancelPin) || !/^\d{4}$/.test(duressPin)) {
      setPinMsg({ type: 'err', text: 'Both Cancel PIN and Duress PIN must be exactly 4 digits.' });
      return;
    }
    if (cancelPin === duressPin) {
      setPinMsg({ type: 'err', text: 'Cancel PIN and Duress PIN must be different.' });
      return;
    }
    try {
      await onUpdatePins(cancelPin, duressPin);
      setCancelPin('');
      setDuressPin('');
      setPinMsg({
        type: 'ok',
        text:
          dataBackendMode === 'SUPABASE_LIVE'
            ? 'Safety PINs updated and synced to your profile.'
            : 'Safety PINs updated and saved on this device.',
      });
    } catch (err) {
      setPinMsg({ type: 'err', text: err instanceof Error ? err.message : 'Unable to save PINs.' });
    }
  };

  const handleAddContact = (e: React.FormEvent) => {
    e.preventDefault();
    setContactError(null);
    if (!name.trim() || !phone.trim()) {
      setContactError('Name and Pakistani mobile number are required.');
      return;
    }
    if (!isValidPakistanPhone(phone)) {
      setContactError('Use a valid Pakistani mobile format (+92 3XX XXXXXXX or 03XX-XXXXXXX).');
      return;
    }
    try {
      onUpsertContact({
        name: name.trim(),
        relation: relation.trim() || 'Contact',
        phone: normalizePakistanPhone(phone),
        priority: Number(priority) || contacts.length + 1,
      });
      setName('');
      setRelation('');
      setPhone('');
      setPriority(contacts.length + 2);
    } catch (err) {
      setContactError(err instanceof Error ? err.message : 'Unable to add contact.');
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    if (!citizenName.trim()) {
      setProfileMsg({ type: 'err', text: 'Full name is required.' });
      return;
    }
    if (!isValidPakistanPhone(citizenPhone)) {
      setProfileMsg({
        type: 'err',
        text: 'Enter a valid Pakistani mobile number (+92 3XX XXXXXXX or 03XX-XXXXXXX).',
      });
      return;
    }
    onUpdateSettings({
      citizenName: citizenName.trim(),
      citizenPhone: normalizePakistanPhone(citizenPhone),
      responderName: responderName.trim() || citizenName.trim(),
    });
    setProfileMsg({ type: 'ok', text: 'Profile updated.' });
    window.setTimeout(() => setProfileMsg(null), 2000);
  };

  const handleSaveDeviceMetadata = (e: React.FormEvent) => {
    e.preventDefault();
    setDeviceMsg(null);
    if (!isValidOptionalImei(deviceImei1) || !isValidOptionalImei(deviceImei2)) {
      setDeviceMsg({
        type: 'err',
        text: 'IMEI numbers must be 15 digits (or leave blank). Dial *#06# to check yours.',
      });
      return;
    }
    onUpdateSettings({
      deviceMetadata: {
        model: deviceModel.trim(),
        imei1: deviceImei1.trim(),
        imei2: deviceImei2.trim(),
        carrier: deviceCarrier.trim(),
      },
    });
    setDeviceMsg({
      type: 'ok',
      text: 'Device metadata saved for CPLC (1102) & Police (15) snatching reports.',
    });
    window.setTimeout(() => setDeviceMsg(null), 2600);
  };

  const handleToggleSwOptIn = async () => {
    const nextEnabled = !swOptIn;
    setSwOptInState(nextEnabled);
    const res = await setSwOptIn(nextEnabled);
    if (!res.supported) {
      setSwStatusMsg('Service workers are not supported in this browser.');
    } else if (nextEnabled) {
      setSwStatusMsg(
        res.active
          ? 'Opt-in offline asset cache enabled (network-first for app bundles).'
          : 'Unable to register service worker in this context.'
      );
    } else {
      setSwStatusMsg('Service worker unregistered and local cache cleared.');
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 pb-24 sm:px-6 md:pb-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-subtle pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Settings &amp; Safeguards
          </h1>
          <p className="mt-1 text-sm text-muted">
            Manage your profile, trusted contacts, and Cancel / Duress PINs.
          </p>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-subtle bg-surface px-3.5 py-2 text-xs font-medium text-ink hover:bg-elevated hover:border-strong cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          Sign Out
        </button>
      </div>

      <div className="space-y-6">
        {/* 1. Safety & Duress PINs */}
        <section className="rounded-xl border border-subtle bg-surface p-6">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-accent" aria-hidden="true" />
            <h2 className="text-base font-semibold text-ink">Cancel &amp; Duress PINs</h2>
          </div>
          <p className="mt-1 text-sm text-muted">
            Cancel PIN safely ends an active SOS. Duress PIN appears to cancel on screen while silently keeping live GPS tracking active.
          </p>

          <form onSubmit={(e) => void handleSavePins(e)} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-end">
            <div>
              <label htmlFor="cancel-pin" className="block text-xs font-medium text-muted">
                New Cancel PIN (4 digits)
              </label>
              <input
                id="cancel-pin"
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={cancelPin}
                onChange={(e) => setCancelPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3.5 py-2.5 font-mono text-sm text-ink tracking-widest focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>
            <div>
              <label htmlFor="duress-pin" className="block text-xs font-medium text-muted">
                New Duress PIN (4 digits)
              </label>
              <input
                id="duress-pin"
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={duressPin}
                onChange={(e) => setDuressPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3.5 py-2.5 font-mono text-sm text-ink tracking-widest focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>
            <button
              type="submit"
              className="min-h-[42px] rounded-lg border border-accent bg-accent px-4 py-2 text-sm font-semibold text-accent-fg hover:bg-accent-hover transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Update PINs
            </button>
          </form>

          {pinMsg && (
            <p className={`mt-3 text-xs ${pinMsg.type === 'ok' ? 'text-healthy-text' : 'text-warning-text'}`}>
              {pinMsg.text}
            </p>
          )}
        </section>

        {/* 2. Trusted Contacts */}
        <section className="rounded-xl border border-subtle bg-surface p-6">
          <h2 className="text-base font-semibold text-ink">Trusted Contacts</h2>
          <p className="mt-1 text-sm text-muted">
            Priority 1 contact is pre-filled for SMS Fallback and quick-call shortcuts.
          </p>

          <form onSubmit={handleAddContact} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
            <div className="sm:col-span-3">
              <label htmlFor="contact-name" className="block text-xs font-medium text-muted">
                Full name
              </label>
              <input
                id="contact-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name"
                className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="contact-relation" className="block text-xs font-medium text-muted">
                Relation
              </label>
              <input
                id="contact-relation"
                type="text"
                value={relation}
                onChange={(e) => setRelation(e.target.value)}
                placeholder="Family, Friend"
                className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="contact-phone" className="block text-xs font-medium text-muted">
                Pakistani Mobile
              </label>
              <input
                id="contact-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+92 3XX XXXXXXX"
                className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3 py-2 font-mono text-sm text-ink tabular-nums focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>
            <div className="sm:col-span-1">
              <label htmlFor="contact-priority" className="block text-xs font-medium text-muted">
                Prio
              </label>
              <input
                id="contact-priority"
                type="number"
                min={1}
                max={9}
                value={priority}
                onChange={(e) => setPriority(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-2.5 py-2 font-mono text-sm text-ink tabular-nums focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-accent-border bg-accent-soft px-3 py-2 text-xs font-semibold text-accent hover:bg-accent/20 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add
              </button>
            </div>
          </form>

          {contactError ? <p className="mt-2 text-xs text-warning-text">{contactError}</p> : null}

          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-subtle text-xs font-medium text-muted">
                  <th className="py-2 pr-4">Priority</th>
                  <th className="py-2 pr-4">Name</th>
                  <th className="py-2 pr-4">Relation</th>
                  <th className="py-2 pr-4">Phone</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {contacts.map((contact) => (
                  <tr key={contact.id} className="hover:bg-elevated/50">
                    <td className="py-3 pr-4 font-mono text-xs text-muted tabular-nums">
                      #{contact.priority}
                    </td>
                    <td className="py-3 pr-4 font-medium text-ink">{contact.name}</td>
                    <td className="py-3 pr-4 text-muted">{contact.relation}</td>
                    <td className="py-3 pr-4 font-mono text-xs text-ink-secondary tabular-nums">
                      {contact.phone}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteContact(contact.id)}
                        aria-label={`Delete contact ${contact.name}`}
                        className="inline-flex min-h-[34px] items-center justify-center rounded border border-subtle bg-canvas px-2.5 py-1 text-xs text-muted hover:border-warning-border hover:text-warning-text cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
                {contacts.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-sm text-muted">
                      No trusted contacts saved.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* 3. Your Safety Profile */}
        <form onSubmit={handleSaveProfile} className="rounded-xl border border-subtle bg-surface p-6 space-y-4">
          <h2 className="text-base font-semibold text-ink">Your Safety Profile</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="citizen-name" className="block text-xs font-medium text-muted">
                Full name
              </label>
              <input
                id="citizen-name"
                type="text"
                value={citizenName}
                onChange={(e) => setCitizenName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>
            <div>
              <label htmlFor="citizen-phone" className="block text-xs font-medium text-muted">
                Pakistani mobile number
              </label>
              <input
                id="citizen-phone"
                type="tel"
                value={citizenPhone}
                onChange={(e) => setCitizenPhone(e.target.value)}
                placeholder="+92 3XX XXXXXXX"
                className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3 py-2 font-mono text-sm text-ink tabular-nums focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>
            <div>
              <label htmlFor="responder-name" className="block text-xs font-medium text-muted">
                Responder console actor name
              </label>
              <input
                id="responder-name"
                type="text"
                value={responderName}
                onChange={(e) => setResponderName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>
          </div>
          {profileMsg && (
            <p className={`text-xs ${profileMsg.type === 'ok' ? 'text-healthy-text' : 'text-warning-text'}`}>
              {profileMsg.text}
            </p>
          )}
          <button
            type="submit"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-accent bg-accent px-4 py-2 text-xs font-semibold text-accent-fg hover:bg-accent-hover cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {profileMsg?.type === 'ok' ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
            Save Profile
          </button>
        </form>

        {/* 3b. Women Safety Mode */}
        <section className="rounded-xl border border-subtle bg-surface p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <EyeOff className="h-4 w-4 text-accent" aria-hidden="true" />
                <h2 className="text-base font-semibold text-ink">Women Safety Mode</h2>
              </div>
              <p className="mt-1 text-sm text-muted">
                Switches to a dimmed, low-profile interface with muted alerts by default, commute check-in overdue escalation, and 1-tap access to 15, 1122, and FIA Cyber Crime (1991).
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={settings.womenSafetyMode}
              data-testid="settings-women-safety-toggle"
              onClick={() => onUpdateSettings({ womenSafetyMode: !settings.womenSafetyMode })}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                settings.womenSafetyMode
                  ? 'border-accent bg-accent text-accent-fg'
                  : 'border-subtle bg-canvas text-ink hover:bg-elevated'
              }`}
            >
              {settings.womenSafetyMode ? 'Women Safety Mode: ON' : 'Women Safety Mode: OFF'}
            </button>
          </div>
        </section>

        {/* 3c. Phone Snatching Kit — Optional Device Metadata */}
        <form onSubmit={handleSaveDeviceMetadata} className="rounded-xl border border-subtle bg-surface p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-warning" aria-hidden="true" />
            <h2 className="text-base font-semibold text-ink">Phone Snatching Kit — Device Metadata</h2>
          </div>
          <p className="text-sm text-muted">
            Optional hardware details saved to your profile so a &quot;Device Snatched&quot; report instantly includes your model, carrier, and 15-digit IMEIs for CPLC (1102) and Police (15). Dial <code className="font-mono text-ink">*#06#</code> on your phone to view IMEIs.
          </p>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="device-model" className="block text-xs font-medium text-muted">
                Phone Model (optional)
              </label>
              <input
                id="device-model"
                type="text"
                value={deviceModel}
                onChange={(e) => setDeviceModel(e.target.value)}
                placeholder="e.g. Samsung A54 / iPhone 13"
                className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3 py-2 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>

            <div>
              <label htmlFor="device-imei1" className="block text-xs font-medium text-muted">
                IMEI 1 (15 digits)
              </label>
              <input
                id="device-imei1"
                type="text"
                inputMode="numeric"
                maxLength={17}
                value={deviceImei1}
                onChange={(e) => setDeviceImei1(normalizeImei(e.target.value))}
                placeholder="35XXXXXXXXXXXXX"
                className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3 py-2 font-mono text-sm text-ink tabular-nums placeholder:text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>

            <div>
              <label htmlFor="device-imei2" className="block text-xs font-medium text-muted">
                IMEI 2 (optional)
              </label>
              <input
                id="device-imei2"
                type="text"
                inputMode="numeric"
                maxLength={17}
                value={deviceImei2}
                onChange={(e) => setDeviceImei2(normalizeImei(e.target.value))}
                placeholder="35XXXXXXXXXXXXX"
                className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3 py-2 font-mono text-sm text-ink tabular-nums placeholder:text-faint focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>

            <div>
              <label htmlFor="device-carrier" className="block text-xs font-medium text-muted">
                SIM Carrier
              </label>
              <select
                id="device-carrier"
                value={deviceCarrier}
                onChange={(e) => setDeviceCarrier(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-subtle bg-canvas px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              >
                <option value="">Select carrier</option>
                {PAKISTAN_CARRIERS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {deviceMsg && (
            <p className={`text-xs ${deviceMsg.type === 'ok' ? 'text-healthy-text' : 'text-warning-text'}`}>
              {deviceMsg.text}
            </p>
          )}

          <button
            type="submit"
            data-testid="save-device-metadata-btn"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-accent bg-accent px-4 py-2 text-xs font-semibold text-accent-fg hover:bg-accent-hover cursor-pointer"
          >
            {deviceMsg?.type === 'ok' ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
            Save Device Metadata
          </button>
        </form>

        {/* 3d. PWA Installability & Opt-In Offline Cache */}
        <section className="rounded-xl border border-subtle bg-surface p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <Download className="h-4 w-4 text-accent" aria-hidden="true" />
                <h2 className="text-base font-semibold text-ink">Install Mehfooz App (PWA)</h2>
              </div>
              <p className="mt-1 text-sm text-muted">
                Install Mehfooz to your home screen for fast 1-tap emergency launch. Offline asset caching uses an opt-in network-first service worker so live deployments stay fresh.
              </p>
            </div>

            {pwa.isInstalled ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-healthy-border bg-healthy-soft px-3 py-1.5 text-xs font-semibold text-healthy-text">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Installed
              </span>
            ) : pwa.isInstallable ? (
              <button
                type="button"
                data-testid="pwa-install-btn"
                onClick={() => void pwa.install()}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-accent bg-accent px-4 py-2 text-xs font-semibold text-accent-fg hover:bg-accent-hover cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Install App
              </button>
            ) : (
              <span className="rounded-lg border border-subtle bg-canvas px-3 py-1.5 text-xs text-muted">
                {pwa.isIOS
                  ? 'iOS Safari: Share → Add to Home Screen'
                  : 'Browser Menu → Install App / Add to Home Screen'}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-subtle bg-canvas p-4">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-ink">Opt-In Offline Cache (Service Worker)</div>
              <p className="mt-0.5 text-xs text-muted">
                Caches manifest and app icons offline while keeping API routes and live bundles network-first. Leave off if debugging live preview updates.
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={swOptIn}
              data-testid="sw-optin-toggle"
              onClick={() => void handleToggleSwOptIn()}
              className={`min-h-[38px] rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                swOptIn
                  ? 'border-healthy bg-healthy text-[#03150E]'
                  : 'border-subtle bg-surface text-ink hover:bg-elevated'
              }`}
            >
              {swOptIn ? 'Offline Cache: ON' : 'Offline Cache: OFF'}
            </button>
          </div>
          {swStatusMsg ? <p className="text-xs text-muted">{swStatusMsg}</p> : null}
        </section>

        {/* 4. Collapsible Theme Switcher */}
        <section className="rounded-xl border border-subtle bg-surface overflow-hidden">
          <button
            type="button"
            data-testid="toggle-theme-section"
            aria-expanded={themeSectionOpen}
            onClick={() => setThemeSectionOpen((v) => !v)}
            className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left hover:bg-elevated/40 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <Palette className="h-4 w-4 text-accent" aria-hidden="true" />
              <div>
                <div className="text-sm font-semibold text-ink">Appearance &amp; Theme Switcher</div>
                <div className="text-xs text-muted">
                  Active: {THEME_OPTIONS.find((t) => t.id === themeId)?.name ?? 'Obsidian Cyan'}
                </div>
              </div>
            </div>
            <ChevronDown
              className={`h-4 w-4 text-muted transition-transform ${themeSectionOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>

          {themeSectionOpen && (
            <div className="border-t border-subtle p-6">
              <p className="text-xs text-muted">
                Red (#EF4444) is always reserved strictly for active SOS and covert duress alerts.
              </p>

              <div
                role="group"
                aria-label="Color theme selection"
                className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3"
              >
                {THEME_OPTIONS.map((option) => {
                  const selected = themeId === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={selected}
                      data-testid={`theme-option-${option.id}`}
                      onClick={() => onSelectTheme(option.id)}
                      className={`flex flex-col items-start rounded-lg border p-4 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                        selected
                          ? 'border-accent bg-accent-soft'
                          : 'border-subtle bg-canvas hover:bg-elevated hover:border-strong'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5" aria-hidden="true">
                          <span
                            className="h-3.5 w-3.5 rounded-sm border border-white/15"
                            style={{ backgroundColor: option.swatch.canvas }}
                          />
                          <span
                            className="h-3.5 w-3.5 rounded-sm border border-white/15"
                            style={{ backgroundColor: option.swatch.surface }}
                          />
                          <span
                            className="h-3.5 w-3.5 rounded-sm border border-white/15"
                            style={{ backgroundColor: option.swatch.accent }}
                          />
                        </div>
                        {selected ? (
                          <Check className="h-4 w-4 text-accent" aria-hidden="true" />
                        ) : null}
                      </div>
                      <div className={`mt-3 text-sm font-semibold ${selected ? 'text-accent' : 'text-ink'}`}>
                        {option.name}
                      </div>
                      <p className="mt-1 text-xs text-muted leading-relaxed">
                        {option.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* 5. Collapsible Technical Diagnostics (Queue, SHA-256, Backend Mode, Cache) */}
        <section className="rounded-xl border border-subtle bg-surface overflow-hidden">
          <button
            type="button"
            data-testid="toggle-diagnostics-section"
            aria-expanded={diagnosticsOpen}
            onClick={() => setDiagnosticsOpen((v) => !v)}
            className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left hover:bg-elevated/40 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <Cpu className="h-4 w-4 text-accent" aria-hidden="true" />
              <div>
                <div className="text-sm font-semibold text-ink">Technical Diagnostics &amp; Offline Queue</div>
                <div className="text-xs text-muted tabular-nums">
                  {dataBackendMode} · {queuedCount} queued · SHA-256 active
                </div>
              </div>
            </div>
            <ChevronDown
              className={`h-4 w-4 text-muted transition-transform ${diagnosticsOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>

          {diagnosticsOpen && (
            <div className="border-t border-subtle p-6 space-y-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-subtle bg-canvas p-3.5">
                  <div className="text-[11px] text-muted">Data Backend</div>
                  <div
                    data-testid="backend-mode-badge"
                    className={`mt-1 font-mono text-xs font-semibold ${
                      dataBackendMode === 'SUPABASE_LIVE' ? 'text-healthy-text' : 'text-warning-text'
                    }`}
                  >
                    {dataBackendMode}
                  </div>
                </div>

                <div className="rounded-lg border border-subtle bg-canvas p-3.5">
                  <div className="text-[11px] text-muted">Queued Offline Pings</div>
                  <div className="mt-1 font-mono text-xs font-semibold text-ink tabular-nums">
                    {queuedCount} pending ({isBrowserOnline ? 'Online' : 'Offline'})
                  </div>
                </div>

                <div className="rounded-lg border border-subtle bg-canvas p-3.5">
                  <div className="text-[11px] text-muted">PIN Hash Engine</div>
                  <div className="mt-1 font-mono text-xs font-semibold text-healthy-text">
                    SHA-256 ({hasWebCrypto ? 'Web Crypto API' : 'Pure-TS Fallback'})
                  </div>
                </div>

                <div className="rounded-lg border border-subtle bg-canvas p-3.5">
                  <div className="text-[11px] text-muted">Gemini &amp; Maps</div>
                  <div className="mt-1 font-mono text-xs font-semibold text-ink-secondary">
                    {apiStatus.geminiConfigured ? 'Gemini Live' : 'Offline Fallback'} ·{' '}
                    {apiStatus.mapsConfigured ? 'Google Maps' : 'Leaflet/OSM'}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-subtle bg-canvas p-4">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-ink">Network Drop Simulator</div>
                  <p className="mt-0.5 text-xs text-muted">
                    Simulate offline signal loss during SOS to test queued GPS storage and reconnect flush.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.networkDropSimulated}
                    onClick={() =>
                      onUpdateSettings({ networkDropSimulated: !settings.networkDropSimulated })
                    }
                    className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      settings.networkDropSimulated
                        ? 'border-warning bg-warning text-[#141002]'
                        : 'border-subtle bg-surface text-ink hover:bg-elevated'
                    }`}
                  >
                    {settings.networkDropSimulated ? (
                      <>
                        <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                        Offline Simulation: ON
                      </>
                    ) : (
                      <>
                        <Wifi className="h-3.5 w-3.5 text-healthy" aria-hidden="true" />
                        Offline Simulation: OFF
                      </>
                    )}
                  </button>

                  {queuedCount > 0 && !settings.networkDropSimulated && (
                    <button
                      type="button"
                      onClick={onFlushQueue}
                      className="min-h-[38px] rounded-lg border border-accent-border bg-accent-soft px-3.5 py-1.5 text-xs font-medium text-accent hover:bg-accent/20 cursor-pointer"
                    >
                      Flush Queue ({queuedCount})
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-subtle pt-4">
                <span className="text-xs text-muted">
                  {settings.citizenEmail
                    ? `Session: ${settings.citizenEmail}`
                    : 'Guest session stored locally on this device.'}
                </span>
                <button
                  type="button"
                  onClick={onClearLocalData}
                  className="inline-flex min-h-[36px] items-center gap-2 rounded-lg border border-subtle bg-canvas px-3.5 py-1.5 text-xs font-medium text-muted hover:border-warning-border hover:text-warning-text cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear Local Cache
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppHeader, type AppRoute } from './components/AppHeader';
import { ActiveTrackingBanner } from './components/ActiveTrackingBanner';
import { ProtectPage, type LiveGeoCoords } from './pages/ProtectPage';
import { AuthScreen } from './components/AuthScreen';
import { OnboardingScreen } from './components/OnboardingScreen';
import { COACH_DISMISSED_KEY } from './components/FirstTimeCoachBanner';
import { safeGetStorageItem, safeSetStorageItem } from './lib/storage';

const PinVerificationModal = lazy(() =>
  import('./components/PinVerificationModal').then((m) => ({ default: m.PinVerificationModal }))
);
const PhoneSnatchKitModal = lazy(() =>
  import('./components/PhoneSnatchKitModal').then((m) => ({ default: m.PhoneSnatchKitModal }))
);
const QuickSafetyDrawer = lazy(() =>
  import('./components/QuickSafetyDrawer').then((m) => ({ default: m.QuickSafetyDrawer }))
);
const SafetyAssistantDrawer = lazy(() =>
  import('./components/SafetyAssistantDrawer').then((m) => ({ default: m.SafetyAssistantDrawer }))
);
const ConsolePage = lazy(() =>
  import('./pages/ConsolePage').then((m) => ({ default: m.ConsolePage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const TrackPage = lazy(() =>
  import('./pages/TrackPage').then((m) => ({ default: m.TrackPage }))
);

import type {
  ApiStatus,
  AudioEvidence,
  AuthSessionState,
  DispatchBrief,
  GpsPing,
  HazardCategory,
  Incident,
  IncidentStatus,
  TrustedContact,
  UserSettings,
} from './types/mehfooz';
import {
  type MehfoozStoreState,
  appendAudioEvidence,
  appendGpsPing,
  cancelActiveIncidentSafely,
  checkEnteredPin,
  clearAllLocalData,
  completeOnboarding,
  createIncident,
  deleteContact,
  hydrateFromSupabase,
  insertPingRemote,
  loadStore,
  reportHazard,
  resolveHazard,
  saveDispatchBrief,
  startSafeWalk,
  stopSafeWalk,
  subscribeStore,
  subscribeSupabaseRealtime,
  transitionIncidentStatus,
  triggerDeviceSnatched,
  triggerDuressOnIncident,
  updatePins,
  updateSettings,
  upsertContact,
} from './lib/dataService';
import { createId } from './lib/crypto';
import {
  enqueueOfflinePing,
  flushOfflineQueue,
  hydrateOfflineQueue,
  loadOfflineQueue,
} from './lib/offlineQueue';
import { fetchApiStatus } from './services/geminiService';
import { isIncidentOpen } from './lib/stateMachine';
import { getDataBackendMode, getSupabaseClient } from './lib/supabaseClient';
import { type ThemeId, applyTheme, loadThemeId, saveThemeId } from './lib/theme';

function parseLocation(): { route: AppRoute; trackIncidentId: string; trackToken: string } {
  if (typeof window === 'undefined') {
    return { route: 'home', trackIncidentId: '', trackToken: '' };
  }
  const path = window.location.pathname;
  const search = new URLSearchParams(window.location.search);

  if (path.startsWith('/track/')) {
    const id = decodeURIComponent(path.replace('/track/', '').split('/')[0] || '');
    return {
      route: 'track',
      trackIncidentId: id,
      trackToken: search.get('token') || '',
    };
  }
  if (path === '/track') return { route: 'track', trackIncidentId: '', trackToken: '' };
  if (path === '/console') return { route: 'console', trackIncidentId: '', trackToken: '' };
  if (path === '/settings') return { route: 'settings', trackIncidentId: '', trackToken: '' };
  return { route: 'home', trackIncidentId: '', trackToken: '' };
}

function getInitialLocalSession(store: MehfoozStoreState): AuthSessionState | null {
  if (store.settings.isGuest && store.settings.citizenId) {
    return {
      userId: store.settings.citizenId,
      isAnonymous: true,
      provider: 'local_guest',
    };
  }
  if (!getSupabaseClient() && store.settings.onboardingCompleted && store.settings.citizenId) {
    return {
      userId: store.settings.citizenId,
      email: store.settings.citizenEmail || undefined,
      isAnonymous: store.settings.isGuest,
      provider: 'local_guest',
    };
  }
  return null;
}

export default function App() {
  const [store, setStore] = useState<MehfoozStoreState>(() => loadStore());
  const [authSession, setAuthSession] = useState<AuthSessionState | null>(() =>
    getInitialLocalSession(loadStore())
  );
  const [loc, setLoc] = useState(() => parseLocation());
  const [apiStatus, setApiStatus] = useState<ApiStatus>({
    geminiConfigured: false,
    mapsConfigured: false,
    mode: 'DEMO_LOCAL_MODE',
  });
  const dataBackendMode = getDataBackendMode();
  const [themeId, setThemeId] = useState<ThemeId>(() => loadThemeId());
  const [coachVisible, setCoachVisible] = useState<boolean>(
    () => safeGetStorageItem(COACH_DISMISSED_KEY) !== '1'
  );

  const handleSelectTheme = useCallback((next: ThemeId) => {
    const saved = saveThemeId(next);
    applyTheme(saved);
    setThemeId(saved);
  }, []);

  const handleDismissCoach = useCallback(() => {
    safeSetStorageItem(COACH_DISMISSED_KEY, '1');
    setCoachVisible(false);
  }, []);

  const handleShowCoach = useCallback(() => {
    safeSetStorageItem(COACH_DISMISSED_KEY, '0');
    setCoachVisible(true);
  }, []);

  const [queuedCount, setQueuedCount] = useState(() => loadOfflineQueue().length);
  const [isBrowserOnline, setIsBrowserOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [quickDrawerOpen, setQuickDrawerOpen] = useState(false);
  const [snatchModalIncidentId, setSnatchModalIncidentId] = useState<string | null>(null);
  const [duressNoticeBanner, setDuressNoticeBanner] = useState(false);
  const [cancelSuccessBanner, setCancelSuccessBanner] = useState(false);
  const [currentCoords, setCurrentCoords] = useState<LiveGeoCoords | null>(null);
  const [geoStatus, setGeoStatus] = useState<'pending' | 'granted' | 'denied'>('pending');

  const coordsRef = useRef<LiveGeoCoords | null>(currentCoords);
  coordsRef.current = currentCoords;
  const offlineSimRef = useRef(store.settings.networkDropSimulated);
  offlineSimRef.current = store.settings.networkDropSimulated;
  const onlineRef = useRef(isBrowserOnline);
  onlineRef.current = isBrowserOnline;

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.discreet = store.settings.womenSafetyMode ? 'true' : 'false';
    }
  }, [store.settings.womenSafetyMode]);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeStore((next) => {
      if (active) setStore(next);
    });

    void hydrateOfflineQueue()
      .then((q) => {
        if (active) setQueuedCount(q.length);
      })
      .catch(() => {});

    void fetchApiStatus()
      .then((status) => {
        if (active) setApiStatus(status);
      })
      .catch(() => {});

    const sb = getSupabaseClient();
    let authSub: { unsubscribe: () => void } | null = null;
    if (sb) {
      void sb.auth
        .getSession()
        .then(({ data }) => {
          if (!active || !data.session?.user) return;
          const user = data.session.user;
          setAuthSession({
            userId: user.id,
            email: user.email ?? undefined,
            isAnonymous: Boolean(user.is_anonymous),
            provider: 'supabase',
          });
          void hydrateFromSupabase(user.id, user.email ?? undefined).catch(() => {});
        })
        .catch(() => {});

      const { data: listener } = sb.auth.onAuthStateChange((_event, session) => {
        if (!active) return;
        if (session?.user) {
          setAuthSession({
            userId: session.user.id,
            email: session.user.email ?? undefined,
            isAnonymous: Boolean(session.user.is_anonymous),
            provider: 'supabase',
          });
          void hydrateFromSupabase(session.user.id, session.user.email ?? undefined).catch(() => {});
        } else {
          setAuthSession(null);
        }
      });
      authSub = listener.subscription;
    }

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      try {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            if (!active) return;
            setCurrentCoords({
              lat: Number(pos.coords.latitude.toFixed(6)),
              lng: Number(pos.coords.longitude.toFixed(6)),
              accuracy: pos.coords.accuracy || 10,
              source: 'gps',
            });
            setGeoStatus('granted');
          },
          () => {
            if (active) setGeoStatus('denied');
          },
          { enableHighAccuracy: true, maximumAge: 15_000, timeout: 7000 }
        );
      } catch {
        setGeoStatus('denied');
      }
    } else {
      setGeoStatus('denied');
    }

    const onPopState = () => setLoc(parseLocation());
    const onOnline = () => setIsBrowserOnline(true);
    const onOffline = () => setIsBrowserOnline(false);

    window.addEventListener('popstate', onPopState);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      active = false;
      unsubscribe();
      authSub?.unsubscribe();
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!authSession || authSession.provider !== 'supabase') return;
    let refreshTimer: number | null = null;
    const unsubscribe = subscribeSupabaseRealtime(() => {
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
      }
      refreshTimer = window.setTimeout(() => {
        void hydrateFromSupabase(authSession.userId, authSession.email).catch(() => {});
      }, 250);
    });
    return () => {
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
      }
      unsubscribe();
    };
  }, [authSession?.userId, authSession?.provider, authSession?.email]);

  const navigate = useCallback((route: AppRoute, pathOverride?: string) => {
    const path =
      pathOverride ??
      (route === 'home' ? '/' : route === 'track' ? '/track' : route === 'console' ? '/console' : '/settings');
    try {
      if (typeof window !== 'undefined') {
        window.history.pushState({}, '', path);
        window.scrollTo({ top: 0 });
      }
      setLoc(parseLocation());
    } catch {
      if (path.startsWith('/track/')) {
        const cleanPath = path.replace('/track/', '');
        const [idPart, queryPart = ''] = cleanPath.split('?');
        const token = new URLSearchParams(queryPart).get('token') || '';
        setLoc({
          route: 'track',
          trackIncidentId: decodeURIComponent(idPart || ''),
          trackToken: token,
        });
      } else {
        setLoc({ route, trackIncidentId: '', trackToken: '' });
      }
    }
  }, []);

  const handleOpenTrack = useCallback(
    (incident: Incident) => {
      navigate('track', `/track/${incident.id}?token=${encodeURIComponent(incident.shareToken)}`);
    },
    [navigate]
  );

  const deliverOrQueuePing = useCallback((incidentId: string, coords?: LiveGeoCoords) => {
    const point = coords ?? coordsRef.current;
    if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lng)) {
      return;
    }

    const ping: GpsPing = {
      id: createId('ping'),
      incidentId,
      lat: point.lat,
      lng: point.lng,
      accuracy: point.accuracy || 12,
      timestamp: new Date().toISOString(),
      source: 'gps',
    };

    const offline = offlineSimRef.current || !onlineRef.current;
    if (offline) {
      const nextQ = enqueueOfflinePing(ping);
      setQueuedCount(nextQ.length);
    } else {
      appendGpsPing(incidentId, ping);
    }
  }, []);

  const handleFlushQueue = useCallback(async () => {
    const result = await flushOfflineQueue(
      async (ping) => {
        const synced = appendGpsPing(ping.incidentId, ping);
        const remoteOk = await insertPingRemote(ping);
        return synced && remoteOk;
      },
      { ignoreBackoff: true }
    );
    setQueuedCount(result.remaining.length);
  }, []);

  useEffect(() => {
    if (isBrowserOnline && !store.settings.networkDropSimulated && queuedCount > 0) {
      const timer = window.setTimeout(() => {
        void handleFlushQueue();
      }, 350);
      return () => window.clearTimeout(timer);
    }
  }, [isBrowserOnline, store.settings.networkDropSimulated, queuedCount, handleFlushQueue]);

  const activeIncident = useMemo(
    () =>
      store.incidents.find(
        (i) => i.id === store.settings.activeIncidentId && isIncidentOpen(i.status)
      ) ?? null,
    [store.incidents, store.settings.activeIncidentId]
  );

  useEffect(() => {
    if (!activeIncident || activeIncident.gpsFrozen) return;

    let watchId: number | null = null;
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      try {
        watchId = navigator.geolocation.watchPosition(
          (pos) => {
            const nextCoords: LiveGeoCoords = {
              lat: Number(pos.coords.latitude.toFixed(6)),
              lng: Number(pos.coords.longitude.toFixed(6)),
              accuracy: pos.coords.accuracy || 10,
              source: 'gps',
            };
            setCurrentCoords(nextCoords);
            setGeoStatus('granted');
            deliverOrQueuePing(activeIncident.id, nextCoords);
          },
          () => {
            setGeoStatus('denied');
          },
          { enableHighAccuracy: true, maximumAge: 4000, timeout: 6000 }
        );
      } catch {
        setGeoStatus('denied');
      }
    }

    const periodicTimer = window.setInterval(() => {
      if (coordsRef.current) {
        deliverOrQueuePing(activeIncident.id, coordsRef.current);
      }
    }, 10_000);

    return () => {
      if (watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchId);
      }
      window.clearInterval(periodicTimer);
    };
  }, [activeIncident?.id, activeIncident?.gpsFrozen, deliverOrQueuePing]);

  useEffect(() => {
    const safeWalk = store.settings.safeWalk;
    if (!safeWalk || !safeWalk.active) return;

    const timer = window.setInterval(() => {
      if (Date.now() >= new Date(safeWalk.endsAt).getTime()) {
        const { state } = createIncident({
          trigger: 'SAFE_WALK_EXPIRED',
          note: `Safe Walk check-in expired en route to ${safeWalk.destinationLabel}.`,
          destinationLabel: safeWalk.destinationLabel,
          initialCoords: coordsRef.current,
        });
        setStore(state);
        setCancelSuccessBanner(false);
        setDuressNoticeBanner(false);
      }
    }, 400);

    return () => window.clearInterval(timer);
  }, [store.settings.safeWalk]);

  const handleSignOut = async () => {
    const sb = getSupabaseClient();
    if (sb) {
      try {
        await sb.auth.signOut();
      } catch {
        // Ignore network errors during sign out
      }
    }
    setAuthSession(null);
    setPinModalOpen(false);
    setCancelSuccessBanner(false);
    setDuressNoticeBanner(false);
    setStore(clearAllLocalData());
  };

  const handleTriggerSos = (note?: string) => {
    if (Date.now() < store.settings.sosCooldownUntil) return;
    setCancelSuccessBanner(false);
    setDuressNoticeBanner(false);
    const { state } = createIncident({
      trigger: 'MANUAL_SOS',
      note: note || 'Manual SOS emergency button activated.',
      initialCoords: coordsRef.current,
    });
    setStore(state);
  };

  const handleVerifyPin = async (digits: string): Promise<'CANCEL' | 'DURESS' | 'NONE'> => {
    const outcome = await checkEnteredPin(digits, store.settings);
    if (outcome === 'CANCEL') {
      const next = cancelActiveIncidentSafely(activeIncident?.id ?? null);
      setStore(next);
      setPinModalOpen(false);
      setDuressNoticeBanner(false);
      setCancelSuccessBanner(true);
      return 'CANCEL';
    }
    if (outcome === 'DURESS') {
      const next = triggerDuressOnIncident(activeIncident?.id ?? '');
      setStore(next);
      setPinModalOpen(false);
      setCancelSuccessBanner(false);
      setDuressNoticeBanner(true);
      return 'DURESS';
    }
    return 'NONE';
  };

  const handleTriggerDeviceSnatched = useCallback(() => {
    setCancelSuccessBanner(false);
    setDuressNoticeBanner(false);
    const { state, incident } = triggerDeviceSnatched({
      initialCoords: coordsRef.current,
    });
    setStore(state);
    setSnatchModalIncidentId(incident.id);
  }, []);

  const snatchModalIncident = useMemo(
    () =>
      snatchModalIncidentId
        ? store.incidents.find((i) => i.id === snatchModalIncidentId) ?? null
        : null,
    [store.incidents, snatchModalIncidentId]
  );

  const openDuressCount = useMemo(
    () => store.incidents.filter((i) => isIncidentOpen(i.status) && i.duressTriggered).length,
    [store.incidents]
  );

  const routeFallback = (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <div className="h-8 w-56 rounded bg-surface" />
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="h-80 rounded-xl border border-subtle bg-surface lg:col-span-8" />
        <div className="h-80 rounded-xl border border-subtle bg-surface lg:col-span-4" />
      </div>
    </div>
  );

  // Direct read-only /track/:id?token=... links remain viewable without requiring login
  if (loc.route === 'track' && loc.trackIncidentId && !authSession) {
    return (
      <div className="min-h-screen bg-canvas text-ink">
        <Suspense fallback={routeFallback}>
          <TrackPage
            incidentId={loc.trackIncidentId}
            token={loc.trackToken}
            incidents={store.incidents}
            onBack={() => navigate('home')}
            onSelectTrack={handleOpenTrack}
            onOpenManualLink={(id, tok) => navigate('track', `/track/${id}?token=${encodeURIComponent(tok)}`)}
          />
        </Suspense>
      </div>
    );
  }

  if (!authSession) {
    return (
      <AuthScreen
        onAuthenticated={(session) => {
          setAuthSession(session);
          if (session.provider === 'supabase' && !session.isAnonymous) {
            void hydrateFromSupabase(session.userId, session.email).catch(() => {});
          }
        }}
      />
    );
  }

  if (!store.settings.onboardingCompleted) {
    return (
      <OnboardingScreen
        session={authSession}
        onComplete={async (params) => {
          const next = await completeOnboarding({
            ...params,
            userId: authSession.userId,
            email: authSession.email,
            isGuest: authSession.isAnonymous,
          });
          setStore(next);
        }}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  const showAssistant = loc.route === 'home' || loc.route === 'track' || loc.route === 'console';

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <AppHeader
        activeRoute={loc.route}
        onNavigate={(route) => navigate(route)}
        openDuressCount={openDuressCount}
        hideDuressBadge={store.settings.duressCamouflageActive}
      />

      {activeIncident && !store.settings.duressCamouflageActive && (
        <ActiveTrackingBanner
          incident={activeIncident}
          queuedCount={queuedCount}
          offlineSimulated={store.settings.networkDropSimulated}
          isBrowserOnline={isBrowserOnline}
          discreetMode={store.settings.womenSafetyMode}
          onOpenPinModal={() => setPinModalOpen(true)}
          onViewTrack={() => handleOpenTrack(activeIncident)}
        />
      )}

      <main>
        {loc.route === 'home' && (
          <ProtectPage
            settings={store.settings}
            activeIncident={activeIncident}
            hazards={store.hazards}
            contacts={store.contacts}
            currentCoords={currentCoords}
            geoStatus={geoStatus}
            queuedCount={queuedCount}
            isBrowserOnline={isBrowserOnline}
            duressNoticeBanner={duressNoticeBanner}
            cancelSuccessBanner={cancelSuccessBanner}
            coachVisible={coachVisible}
            onDismissCoach={handleDismissCoach}
            onShowCoach={handleShowCoach}
            onOpenQuickDrawer={() => setQuickDrawerOpen(true)}
            onTriggerDeviceSnatched={handleTriggerDeviceSnatched}
            onOpenSnatchKitModal={() => {
              if (activeIncident) setSnatchModalIncidentId(activeIncident.id);
            }}
            onTriggerSos={handleTriggerSos}
            onStartSafeWalk={(durationSec, dest) => {
              setCancelSuccessBanner(false);
              setDuressNoticeBanner(false);
              setStore(startSafeWalk(durationSec, dest));
            }}
            onCancelSafeWalk={() => setStore(stopSafeWalk())}
            onRecordPingNow={() => {
              if (activeIncident && !activeIncident.gpsFrozen) {
                deliverOrQueuePing(activeIncident.id);
              }
            }}
            onOpenPinModal={() => setPinModalOpen(true)}
            onOpenTrack={handleOpenTrack}
            onSaveAudioEvidence={(evidence: AudioEvidence) => setStore(appendAudioEvidence(evidence))}
            onReportHazard={(params: {
              category: HazardCategory;
              title: string;
              description: string;
              lat: number;
              lng: number;
            }) => {
              const { state, result } = reportHazard(params);
              setStore(state);
              return result;
            }}
          />
        )}

        <Suspense fallback={routeFallback}>
          {loc.route === 'track' && (
            <TrackPage
              incidentId={loc.trackIncidentId}
              token={loc.trackToken}
              incidents={store.incidents}
              onBack={() => navigate('home')}
              onSelectTrack={handleOpenTrack}
              onOpenManualLink={(id, tok) =>
                navigate('track', `/track/${id}?token=${encodeURIComponent(tok)}`)
              }
            />
          )}

          {loc.route === 'console' && (
            <ConsolePage
              incidents={store.incidents}
              hazards={store.hazards}
              responderName={store.settings.responderName || store.settings.citizenName}
              dataBackendMode={dataBackendMode}
              onTransitionIncident={(incidentId: string, to: IncidentStatus, note: string) => {
                setStore(transitionIncidentStatus({ incidentId, to, note }));
              }}
              onSaveDispatchBrief={(incidentId: string, brief: DispatchBrief) => {
                setStore(saveDispatchBrief(incidentId, brief));
              }}
              onResolveHazard={(hazardId: string) => setStore(resolveHazard(hazardId))}
              onOpenTrack={handleOpenTrack}
            />
          )}

          {loc.route === 'settings' && (
            <SettingsPage
              settings={store.settings}
              contacts={store.contacts}
              apiStatus={apiStatus}
              dataBackendMode={dataBackendMode}
              queuedCount={queuedCount}
              isBrowserOnline={isBrowserOnline}
              onUpdateSettings={(patch: Partial<UserSettings>) => setStore(updateSettings(patch))}
              onUpdatePins={async (cancelPin: string, duressPin: string) => {
                setStore(await updatePins(cancelPin, duressPin));
              }}
              onUpsertContact={(contact: Omit<TrustedContact, 'id'> & { id?: string }) =>
                setStore(upsertContact(contact))
              }
              onDeleteContact={(contactId: string) => setStore(deleteContact(contactId))}
              onFlushQueue={() => void handleFlushQueue()}
              onSignOut={() => void handleSignOut()}
              themeId={themeId}
              onSelectTheme={handleSelectTheme}
              onClearLocalData={() => {
                setStore(clearAllLocalData());
                setQueuedCount(loadOfflineQueue().length);
              }}
            />
          )}
        </Suspense>
      </main>

      {showAssistant && (
        <Suspense fallback={null}>
          <SafetyAssistantDrawer
            routeContext={loc.route}
            geminiConfigured={apiStatus.geminiConfigured}
            isBrowserOnline={isBrowserOnline && !store.settings.networkDropSimulated}
            citizenName={store.settings.citizenName}
            primaryContact={store.contacts[0]}
            currentCoords={currentCoords}
          />
        </Suspense>
      )}

      {quickDrawerOpen && (
        <Suspense fallback={null}>
          <QuickSafetyDrawer
            open={quickDrawerOpen}
            womenSafetyMode={store.settings.womenSafetyMode}
            safeWalk={store.settings.safeWalk}
            hasActiveStolenIncident={Boolean(activeIncident?.gpsFrozen)}
            onClose={() => setQuickDrawerOpen(false)}
            onToggleWomenSafetyMode={() =>
              setStore(updateSettings({ womenSafetyMode: !store.settings.womenSafetyMode }))
            }
            onStartCommuteCheckIn={(durationSec, label) => {
              setCancelSuccessBanner(false);
              setDuressNoticeBanner(false);
              setStore(startSafeWalk(durationSec, label));
            }}
            onTriggerDeviceSnatched={handleTriggerDeviceSnatched}
            onOpenSnatchKitModal={() => {
              if (activeIncident) setSnatchModalIncidentId(activeIncident.id);
            }}
          />
        </Suspense>
      )}

      {snatchModalIncident && (
        <Suspense fallback={null}>
          <PhoneSnatchKitModal
            incident={snatchModalIncident}
            settings={store.settings}
            primaryContact={store.contacts[0]}
            onClose={() => setSnatchModalIncidentId(null)}
            onOpenTrack={(inc) => {
              setSnatchModalIncidentId(null);
              handleOpenTrack(inc);
            }}
          />
        </Suspense>
      )}

      {pinModalOpen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-canvas text-xs text-muted">
              Loading...
            </div>
          }
        >
          <PinVerificationModal
            onVerifyPin={handleVerifyPin}
            onClose={() => setPinModalOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}

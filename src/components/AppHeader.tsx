import { MapPin, Settings, Shield, Radio } from 'lucide-react';

export type AppRoute = 'home' | 'track' | 'console' | 'settings';

interface AppHeaderProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  openDuressCount: number;
  hideDuressBadge?: boolean;
}

const NAV_ITEMS: Array<{ route: AppRoute; label: string; icon: typeof Shield }> = [
  { route: 'home', label: 'Home', icon: Shield },
  { route: 'track', label: 'Track', icon: MapPin },
  { route: 'console', label: 'Console', icon: Radio },
  { route: 'settings', label: 'Settings', icon: Settings },
];

export function AppHeader({
  activeRoute,
  onNavigate,
  openDuressCount,
  hideDuressBadge = false,
}: AppHeaderProps) {
  const showDuressCounter = openDuressCount > 0 && (!hideDuressBadge || activeRoute === 'console');

  return (
    <>
      <header className="sticky top-0 z-30 h-14 border-b border-subtle bg-canvas/95 backdrop-blur-sm">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-8 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="text-lg font-semibold tracking-tight text-ink whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
          >
            Mehfooz
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {NAV_ITEMS.map(({ route, label }) => {
              const isActive = activeRoute === route;
              return (
                <button
                  key={route}
                  type="button"
                  onClick={() => onNavigate(route)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded ${
                    isActive ? 'text-accent' : 'text-muted hover:text-ink'
                  }`}
                  aria-current={isActive ? 'page' : undefined}
                >
                  {label}
                  {route === 'console' && showDuressCounter ? (
                    <span className="ml-1.5 font-mono text-xs font-semibold text-danger tabular-nums">
                      ({openDuressCount})
                    </span>
                  ) : null}
                  {isActive ? (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[17px] h-[2px] bg-accent"
                    />
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="hidden md:block text-xs text-muted tabular-nums">
            Pakistan Public Safety
          </div>
        </div>
      </header>

      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 inset-x-0 z-30 grid h-14 grid-cols-4 border-t border-subtle bg-canvas/95 backdrop-blur-sm md:hidden"
      >
        {NAV_ITEMS.map(({ route, label, icon: Icon }) => {
          const isActive = activeRoute === route;
          return (
            <button
              key={route}
              type="button"
              onClick={() => onNavigate(route)}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                isActive ? 'text-accent' : 'text-muted'
              }`}
              aria-current={isActive ? 'page' : undefined}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span className="whitespace-nowrap">{label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}

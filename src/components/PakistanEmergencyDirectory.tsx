import { Phone } from 'lucide-react';
import { PAKISTAN_EMERGENCY_SERVICES } from '../lib/pakistan';

interface PakistanEmergencyDirectoryProps {
  compact?: boolean;
}

export function PakistanEmergencyDirectory({ compact = false }: PakistanEmergencyDirectoryProps) {
  return (
    <section
      aria-label="Pakistan emergency helplines"
      className="rounded-xl border border-subtle bg-surface p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-ink">
            Pakistan Emergency Helplines
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Tap any verified service number to dial directly from your phone.
          </p>
        </div>
        <span className="font-mono text-[11px] font-medium text-healthy">
          PK Direct Dial
        </span>
      </div>

      <div
        className={`mt-4 grid grid-cols-1 gap-2.5 ${
          compact ? 'sm:grid-cols-1' : 'sm:grid-cols-2 lg:grid-cols-3'
        }`}
      >
        {PAKISTAN_EMERGENCY_SERVICES.map((service) => {
          const isPrimary = service.number === '1122' || service.number === '15';
          return (
            <a
              key={service.id}
              href={`tel:${service.number}`}
              className={`group flex min-h-[54px] items-center justify-between gap-4 rounded-lg border px-4 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                isPrimary
                  ? 'border-accent-border bg-accent-soft hover:bg-accent/20'
                  : 'border-subtle bg-canvas hover:bg-elevated hover:border-strong'
              }`}
            >
              <div className="min-w-0">
                <div className="text-sm font-medium text-ink">
                  {service.name}
                </div>
                <div className="text-xs text-muted">
                  {service.description}
                </div>
              </div>
              <div
                className={`flex shrink-0 items-center gap-1.5 font-mono text-sm font-semibold tabular-nums ${
                  isPrimary ? 'text-accent' : 'text-ink'
                }`}
              >
                <Phone
                  className={`h-3.5 w-3.5 ${
                    isPrimary ? 'text-accent' : 'text-muted group-hover:text-ink'
                  }`}
                  aria-hidden="true"
                />
                {service.number}
              </div>
            </a>
          );
        })}
      </div>
    </section>
  );
}

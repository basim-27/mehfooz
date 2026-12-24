import type { IncidentStatus } from '../types/mehfooz';

/**
 * Strict lifecycle transitions enforced in the Responder Console:
 * - CREATED -> ACK_BY_CONTACT -> DISPATCHED -> RESOLVED
 * - CREATED or ACK_BY_CONTACT -> FALSE_ALARM_REVIEW -> RESOLVED
 */
export const ALLOWED_TRANSITIONS: Record<IncidentStatus, IncidentStatus[]> = {
  CREATED: ['ACK_BY_CONTACT', 'FALSE_ALARM_REVIEW'],
  ACK_BY_CONTACT: ['DISPATCHED', 'FALSE_ALARM_REVIEW'],
  DISPATCHED: ['RESOLVED'],
  FALSE_ALARM_REVIEW: ['RESOLVED'],
  RESOLVED: [],
};

export const STATUS_LABELS: Record<IncidentStatus, string> = {
  CREATED: 'Created',
  ACK_BY_CONTACT: 'Acknowledged',
  DISPATCHED: 'Dispatched',
  FALSE_ALARM_REVIEW: 'False Alarm Review',
  RESOLVED: 'Resolved',
};

export function canTransitionIncident(from: IncidentStatus, to: IncidentStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function getAllowedNextStatuses(from: IncidentStatus): IncidentStatus[] {
  return ALLOWED_TRANSITIONS[from];
}

export function assertValidTransition(from: IncidentStatus, to: IncidentStatus): void {
  if (!canTransitionIncident(from, to)) {
    throw new Error(
      `Invalid state transition: ${from} -> ${to}. Allowed: ${ALLOWED_TRANSITIONS[from].join(', ') || 'none'}`
    );
  }
}

export function isIncidentOpen(status: IncidentStatus): boolean {
  return status !== 'RESOLVED';
}

export interface PrioritySortableIncident {
  id: string;
  status: IncidentStatus;
  duressTriggered: boolean;
  createdAt: string;
}

const STATUS_PRIORITY_WEIGHT: Record<IncidentStatus, number> = {
  CREATED: 4,
  ACK_BY_CONTACT: 3,
  DISPATCHED: 2,
  FALSE_ALARM_REVIEW: 1,
  RESOLVED: 0,
};

/**
 * Priority sorting for Responder Console:
 * 1. Open DURESS ALERT incidents pinned at very top
 * 2. Open incidents by urgency weight (CREATED > ACK > DISPATCHED > FALSE_ALARM_REVIEW)
 * 3. Most recent first within same priority
 * 4. Resolved incidents at the bottom
 */
export function sortIncidentsByPriority<T extends PrioritySortableIncident>(incidents: T[]): T[] {
  return [...incidents].sort((a, b) => {
    const aOpen = isIncidentOpen(a.status);
    const bOpen = isIncidentOpen(b.status);
    if (aOpen !== bOpen) return aOpen ? -1 : 1;

    const aDuress = aOpen && a.duressTriggered;
    const bDuress = bOpen && b.duressTriggered;
    if (aDuress !== bDuress) return aDuress ? -1 : 1;

    const weightDiff = STATUS_PRIORITY_WEIGHT[b.status] - STATUS_PRIORITY_WEIGHT[a.status];
    if (weightDiff !== 0) return weightDiff;

    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

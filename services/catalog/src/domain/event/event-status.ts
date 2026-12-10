// Ciclo de vida do evento, sem volta: DRAFT → PUBLISHED → CLOSED.

export const EVENT_STATUSES = ['DRAFT', 'PUBLISHED', 'CLOSED'] as const;

export type EventStatus = (typeof EVENT_STATUSES)[number];

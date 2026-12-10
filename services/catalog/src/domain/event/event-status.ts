// RASCUNHO = DRAFT, PUBLICADO = PUBLISHED, ENCERRADO = CLOSED (mapeamento de termos do plan).

export const EVENT_STATUSES = ['DRAFT', 'PUBLISHED', 'CLOSED'] as const;

export type EventStatus = (typeof EVENT_STATUSES)[number];

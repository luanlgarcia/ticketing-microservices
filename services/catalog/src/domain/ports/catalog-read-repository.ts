

// Dados crus: os valores derivados (disponível, à venda, esgotamento) são calculados

import { EventStatus } from "../event/event-status";

// pelas funções de lot-availability.ts, nunca pelo adaptador.
export interface LotReadModel {
    id: string;
    name: string;
    priceCents: number;
    totalQuantity: number;
    reserved: number;
    sold: number;
    salesStartsAt: Date;
    salesEndsAt: Date;
}

export interface EventReadModel {
    id: string;
    name: string;
    description: string | null;
    venue: string;
    startsAt: Date;
    status: EventStatus;
    //Ordenados por salesStartsAt e depois id.
    lots: LotReadModel[];
}

export interface EventListItem{
    id: string;
    name: string;
    venue: string;
    startsAt: Date;
    status: EventStatus;
}

export interface PageRequest {
    page: number;
    pageSize: number;
}

export interface OrganizerPageRequest extends PageRequest {
    status?: EventStatus;
}

export interface Page<T> {
    items: T[];
    hasNext: boolean;
}


/**
 * O que todo adaptador garante:
 * - listPublished e findPublishedById só devolvem eventos PUBLISHED;
 * - as listagens ordenam por startsAt e depois id;
 * - evento e lotes de uma consulta vêm de um mesmo instante;
 * - id que não é UUID devolve null.
 */
export interface CatalogReadRepository {
    listPublished(request: PageRequest): Promise<Page<EventListItem>>;
    findPublishedById(id: string): Promise<EventReadModel | null>;
    listForOrganizer(request: OrganizerPageRequest): Promise<Page<EventListItem>>;
    findByIdForOrganizer(id: string): Promise<EventReadModel | null>;
}
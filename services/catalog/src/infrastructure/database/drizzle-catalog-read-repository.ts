import { and, asc, eq, SQL } from 'drizzle-orm';
import {
  CatalogReadRepository,
  EventListItem,
  EventReadModel,
  OrganizerPageRequest,
  Page,
  PageRequest,
} from '../../domain/ports/catalog-read-repository';
import { Database } from './create-database';
import { events, lots } from './schema';
import { EventStatus } from '../../domain/event/event-status';
import { isUuid } from '../is-uuid';

const listColumns = {
  id: events.id,
  name: events.name,
  venue: events.venue,
  startsAt: events.startsAt,
  status: events.status,
};

const lotColumns = {
  id: lots.id,
  name: lots.name,
  priceCents: lots.priceCents,
  totalQuantity: lots.totalQuantity,
  reserved: lots.reserved,
  sold: lots.sold,
  salesStartsAt: lots.salesStartsAt,
  salesEndsAt: lots.salesEndsAt,
};

export class DrizzleCatalogReadRepository implements CatalogReadRepository {
  constructor(private readonly db: Database) {}

  listPublished(request: PageRequest): Promise<Page<EventListItem>> {
    return this.list(eq(events.status, 'PUBLISHED'), request);
  }

  findPublishedById(id: string): Promise<EventReadModel | null> {
    return this.findOne(id, 'PUBLISHED');
  }

  listForOrganizer({ status, ...request }: OrganizerPageRequest): Promise<Page<EventListItem>> {
    return this.list(status ? eq(events.status, status) : undefined, request);
  }

  findByIdForOrganizer(id: string): Promise<EventReadModel | null> {
    return this.findOne(id);
  }

  // Uma única instrução: o snapshot já é consistente.
  private async list(
    filter: SQL | undefined,
    { page, pageSize }: PageRequest,
  ): Promise<Page<EventListItem>> {
    // Uma linha a mais diz se há próxima página, sem COUNT.
    const rows = await this.db
      .select(listColumns)
      .from(events)
      .where(filter)
      .orderBy(asc(events.startsAt), asc(events.id))
      .limit(pageSize + 1)
      .offset((page - 1) * pageSize);
    return { items: rows.slice(0, pageSize), hasNext: rows.length > pageSize };
  }

  private async findOne(id: string, requiredStatus?: EventStatus): Promise<EventReadModel | null> {
    if (!isUuid(id)) {
      return null;
    }
    // Duas instruções no mesmo snapshot: nunca mistura evento e lotes de instantes diferentes.
    return this.db.transaction(
      async (tx) => {
        const condition = requiredStatus
          ? and(eq(events.id, id), eq(events.status, requiredStatus))
          : eq(events.id, id);
        const [event] = await tx.select().from(events).where(condition);
        if (!event) {
          return null;
        }
        const eventLots = await tx
          .select(lotColumns)
          .from(lots)
          .where(eq(lots.eventId, id))
          .orderBy(asc(lots.salesStartsAt), asc(lots.id));
        return { ...event, lots: eventLots };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
  }
}

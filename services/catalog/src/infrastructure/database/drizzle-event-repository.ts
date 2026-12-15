import { and, asc, eq } from 'drizzle-orm';
import { Event } from '../../domain/event/event';
import { Lot } from '../../domain/event/lot';
import { EventRepository } from '../../domain/ports/event-repository';
import { isUuid } from '../is-uuid';
import { Transaction } from './create-database';
import { EventRow, events, LotRow, lots } from './schema';

// O caminho do organizador nunca escreve reserved nem sold.
type OrganizerLotValues = Omit<typeof lots.$inferInsert, 'reserved' | 'sold'>;

function toAggregate(eventRow: EventRow, lotsRow: LotRow[]): Event {
  return Event.rehydrate({
    id: eventRow.id,
    name: eventRow.name,
    description: eventRow.description,
    venue: eventRow.venue,
    startsAt: eventRow.startsAt,
    status: eventRow.status,
    lots: lotsRow.map((row) => Lot.rehydrate(row)),
  });
}

export class DrizzleEventRepository implements EventRepository {
  constructor(private readonly tx: Transaction) {}

  async findByIdForUpdate(id: string): Promise<Event | null> {
    if (!isUuid(id)) {
      return null;
    }
    // Ordem de lock fixa, para evitar deadlock: evento primeiro, depois os lotes por id.
    const [eventRow] = await this.tx.select().from(events).where(eq(events.id, id)).for('update');
    if (!eventRow) {
      return null;
    }
    const lotRows = await this.tx
      .select()
      .from(lots)
      .where(eq(lots.eventId, id))
      .orderBy(asc(lots.id))
      .for('update');

    return toAggregate(eventRow, lotRows);
  }

  async save(event: Event): Promise<void> {
    const { description, id, name, startsAt, status, venue } = event;
    await this.tx
      .insert(events)
      .values({ id, name, description, venue, startsAt, status })
      .onConflictDoUpdate({
        target: events.id,
        set: { name, description, venue, startsAt, status },
      });

    for (const lot of event.lots) {
      const values: OrganizerLotValues = {
        id: lot.id,
        eventId: lot.eventId,
        name: lot.name,
        priceCents: lot.priceCents,
        totalQuantity: lot.totalQuantity,
        salesStartsAt: lot.salesStartsAt,
        salesEndsAt: lot.salesEndsAt,
      };
      await this.tx
        .insert(lots)
        .values(values)
        .onConflictDoUpdate({
          target: lots.id,
          set: {
            name: values.name,
            priceCents: values.priceCents,
            totalQuantity: values.totalQuantity,
            salesStartsAt: values.salesStartsAt,
            salesEndsAt: values.salesEndsAt,
          },
        });
    }

    for (const lotId of event.removedLotIds) {
      // Guarda adicional à regra do domínio: só apaga lote sem reserva nem venda.
      const removed = await this.tx
        .delete(lots)
        .where(
          and(eq(lots.id, lotId), eq(lots.eventId, id), eq(lots.reserved, 0), eq(lots.sold, 0)),
        )
        .returning({ id: lots.id });
      if (removed.length === 0) {
        // Defeito: o domínio deveria ter recusado antes. Sobe como 500 e desfaz a transação.
        throw new Error(`Lot ${lotId} was not removed by the guarded delete`);
      }
    }
  }

  async delete(id: string): Promise<void> {
    // Os lotes saem junto, pelo ON DELETE CASCADE.
    await this.tx.delete(events).where(eq(events.id, id));
  }
}

import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { EventStatus } from '../../domain/event/event-status';
import { sql } from 'drizzle-orm';

// Sem withTimezone, o Drizzle cria `timestamp` sem fuso.
const timestamptz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

// DDL não aceita parâmetro: nos CHECK, só colunas são interpoladas, e as constantes
// ficam escritas no texto do template.
export const events = pgTable(
  'events',
  {
    // Sem default no banco: o id vem do IdGenerator.
    id: uuid('id').primaryKey(),
    name: varchar('name', { length: 200 }).notNull(),
    description: varchar('description', { length: 5000 }),
    venue: varchar('venue', { length: 200 }).notNull(),
    startsAt: timestamptz('starts_at').notNull(),
    status: text('status').$type<EventStatus>().notNull(),
  },
  (table) => [
    check('events_status_check', sql`${table.status} IN ('DRAFT', 'PUBLISHED', 'CLOSED')`),
    index('events_status_starts_at_id_idx').on(table.status, table.startsAt, table.id),
    index('events_starts_at_id_idx').on(table.startsAt, table.id),
  ],
);

export const lots = pgTable(
  'lots',
  {
    id: uuid('id').primaryKey(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    priceCents: integer('price_cents').notNull(),
    totalQuantity: integer('total_quantity').notNull(),
    reserved: integer('reserved').notNull().default(0),
    sold: integer('sold').notNull().default(0),
    salesStartsAt: timestamptz('sales_starts_at').notNull(),
    salesEndsAt: timestamptz('sales_ends_at').notNull(),
  },
  (table) => [
    check('lots_price_cents_check', sql`${table.priceCents} > 0`),
    check('lots_total_quantity_check', sql`${table.totalQuantity} > 0`),
    check('lots_reserved_check', sql`${table.reserved} >= 0`),
    check('lots_sold_check', sql`${table.sold} >= 0`),
    check('lots_sales_window_check', sql`${table.salesStartsAt} < ${table.salesEndsAt}`),
    check('lots_stock_invariant', sql`${table.reserved} + ${table.sold} <= ${table.totalQuantity}`),
    index('lots_event_id_idx').on(table.eventId, table.id),
  ],
);

export type EventRow = typeof events.$inferSelect;
export type NewEventRow = typeof events.$inferInsert;
export type LotRow = typeof lots.$inferSelect;
export type NewLotRow = typeof lots.$inferInsert;

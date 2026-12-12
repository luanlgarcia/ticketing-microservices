import { Event, EventProps } from "../../../src/domain/event/event";
import { Lot, type LotProps } from "../../../src/domain/event/lot";
import { CatalogReadRepository, EventListItem, EventReadModel, OrganizerPageRequest, Page, PageRequest } from "../../../src/domain/ports/catalog-read-repository";
import { Clock } from "../../../src/domain/ports/clock";
import { EventRepository } from "../../../src/domain/ports/event-repository";
import { IdGenerator } from "../../../src/domain/ports/id-generator";
import { TransactionalRepositories, UnitOfWork } from "../../../src/domain/ports/unit-of-work";


// Substitutos em memória, só para os testes unitários dos casos de uso.
// Não substituem os testes de integração.


export class FixedClock implements Clock {
    constructor (private current: Date) {}

    now(): Date {
        return new Date(this.current.getTime());
    }

    set(instant: Date): void {
        this.current = instant;
    }
}

export class SequentialIdGenerator implements IdGenerator {
    private counter = 0;

    // UUIDs válidos e previsíveis: ...-000000000001, ...-000000000002 e assim por diante.
    next(): string {
        this.counter += 1;
        return `00000000-0000-4000-8000-${this.counter.toString().padStart(12, '0')}`;
    }
}

export interface StoredEvent extends EventProps {
    lots: LotProps[];
}


// O "banco" dos fakes. Guarda cópias, e ninguém de fora mexe nelas.
export class InMemoryCatalogStore {
    private events = new Map<string, StoredEvent>();

    seed(...events: StoredEvent[]): void {
        for (const event of events) {
            this.events.set(event.id, structuredClone(event));
        }
    }

    get(id: string): StoredEvent | undefined {
        const event = this.events.get(id);
        return event && structuredClone(event);
    }

    all(): StoredEvent[] {
        return [...this.events.values()].map((event) => structuredClone(event));
    }

    // Usados só pelo InMemoryUnitOfWork, para confirmar tudo de uma vez.
    stage(): Map<string, StoredEvent> {
        return new Map(this.events);
    }

    commit(staged: Map<string, StoredEvent>): void {
        this.events = staged;
    }
}

class InMemoryEventRepository implements EventRepository {
    constructor(private readonly staged: Map<string, StoredEvent>) {}

    async findByIdForUpdate(id: string): Promise<Event | null> {
        const stored = this.staged.get(id);
        if (!stored) {
            return null;
        }

        // Cópia nova a cada leitura: uma recusa no agregado não altera o que está guardado.
        const { lots, ...props } = structuredClone(stored);
        return Event.rehydrate({ ...props, lots: lots.map((lot) => Lot.rehydrate(lot)) });

    }

    async save(event: Event): Promise<void> {
        const previous = this.staged.get(event.id);
        const storedLot = (lotId: string) => previous?.lots.find((lot) => lot.id === lotId);

        for (const lotId of event.removedLotIds) {
            const removed = storedLot(lotId);
            if(removed && (removed.reserved > 0 || removed.sold > 0)) {
                throw new Error(`Lot ${lotId} was not removed: it has reservations or sales.`);
            }
        }

    const next: StoredEvent = {
      id: event.id,
      name: event.name,
      description: event.description,
      venue: event.venue,
      startsAt: event.startsAt,
      status: event.status,
      lots: event.lots.map((lot) => ({
        id: lot.id,
        eventId: lot.eventId,
        name: lot.name,
        priceCents: lot.priceCents,
        totalQuantity: lot.totalQuantity,
        // Como no repositório real, reserved e sold nunca vêm do agregado.
        reserved: storedLot(lot.id)?.reserved ?? 0,
        sold: storedLot(lot.id)?.sold ?? 0,
        salesStartsAt: lot.salesStartsAt,
        salesEndsAt: lot.salesEndsAt,
      })),
    };
     this.staged.set(event.id, structuredClone(next));
    }

    async delete(id: string): Promise<void> {
        this.staged.delete(id);
    }
}

export class InMemoryUnitOfWork implements UnitOfWork {
    constructor(readonly store: InMemoryCatalogStore) {}

    async run<T>(work: (repos: TransactionalRepositories) => Promise<T>): Promise<T> {
        const staged = this.store.stage();
        const result = await work({ events: new InMemoryEventRepository(staged) });
        // Só chega aqui se `work` não lançou: igual a um commit.
        this.store.commit(staged);
        return result;
    }
}

const compareIds = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function toReadModel({ lots, ...event}: StoredEvent): EventReadModel {
    const sortedLots = [ ...lots].sort(
        (a, b) => a.salesStartsAt.getTime() - b.salesStartsAt.getTime() || compareIds(a.id, b.id),
    );
    return {
        ...event,
        lots: sortedLots.map((lot) => ({
            id: lot.id,
            name: lot.name,
            priceCents: lot.priceCents,
            totalQuantity: lot.totalQuantity,
            reserved: lot.reserved,
            sold: lot.sold,
            salesStartsAt: lot.salesStartsAt,
            salesEndsAt: lot.salesEndsAt,
        })),
    };
}

function toListItem( { id, name, venue, startsAt, status }: StoredEvent): EventListItem {
    return { id, name, venue, startsAt, status };
}

function paginate<T>(items: T[], { page, pageSize }: PageRequest): Page<T> {
    const start = (page -1) * pageSize;
    return { items: items.slice(start, start + pageSize), hasNext: items.length > start + pageSize };
}

// Como no adaptador real, as consultas públicas só enxergam PUBLISHED.
export class InMemoryCatalogReadRepository implements CatalogReadRepository {
  constructor(private readonly store: InMemoryCatalogStore) {}

  async listPublished(request: PageRequest): Promise<Page<EventListItem>> {
    return paginate(this.sorted().filter((event) => event.status === 'PUBLISHED').map(toListItem), request);
  }

  async findPublishedById(id: string): Promise<EventReadModel | null> {
    const event = this.store.get(id);
    return event?.status === 'PUBLISHED' ? toReadModel(event) : null;
  }

  async listForOrganizer({ status, ...request }: OrganizerPageRequest): Promise<Page<EventListItem>> {
    const events = this.sorted().filter((event) => status === undefined || event.status === status);
    return paginate(events.map(toListItem), request);
  }

  async findByIdForOrganizer(id: string): Promise<EventReadModel | null> {
    const event = this.store.get(id);
    return event ? toReadModel(event) : null;
  }

  private sorted(): StoredEvent[] {
    return this.store.all().sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || compareIds(a.id, b.id));
  }
}

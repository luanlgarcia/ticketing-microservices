import { Event } from "../event/event";


export interface EventRepository {
// Carrega o evento e os lotes sob lock (evento primeiro, lotes por id). null se não existe.
    findByIdForUpdate(id: string): Promise<Event | null>;
// Grava o evento e sincroniza os lotes: insere, altera e apaga os de removedLotIds.
    save(event: Event): Promise<void>;
    delete(id: string): Promise<void>;
}
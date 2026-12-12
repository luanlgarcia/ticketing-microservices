import { EventRepository } from "./event-repository";


// Repositórios ligados à mesma transação.
export interface TransactionalRepsitories {
    events: EventRepository;
}

export interface UnitOfWork {
    // Tudo o que `work` faz pelos repositórios é confirmado junto, ou desfeito se ele lançar.
    run<T>(work: (repos: TransactionalRepsitories) => Promise<T>): Promise<T>;
}

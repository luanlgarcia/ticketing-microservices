import { TransactionalRepositories, UnitOfWork } from '../../domain/ports/unit-of-work';
import { Database } from './create-database';
import { DrizzleEventRepository } from './drizzle-event-repository';

export class DrizzleUnitOfWork implements UnitOfWork {
  constructor(private readonly db: Database) {}

  run<T>(work: (repos: TransactionalRepositories) => Promise<T>): Promise<T> {
    // READ COMMITTED + FOR UPDATE. Se `work` lançar, o Drizzle faz rollback.
    return this.db.transaction((tx) => work({ events: new DrizzleEventRepository(tx) }), {
      isolationLevel: 'read committed',
    });
  }
}

import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';

import * as schema from './schema';
import { Pool } from 'pg';

export type Database = NodePgDatabase<typeof schema>;
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export interface DatabaseHandle {
  db: Database;
  pool: Pool;
}

export interface PoolErrorLogger {
  error(object: object, message: string): void;
}

// O pool só conecta na primeira consulta: o serviço sobe mesmo com o banco fora.
export function createDatabase(databaseUrl: string, logger: PoolErrorLogger): DatabaseHandle {
  const pool = new Pool({ connectionString: databaseUrl });
  // Sem este listener, a queda de uma conexão ociosa derrubaria o processo.
  pool.on('error', (error) => {
    logger.error(
      { err: { type: error.name, message: error.message } },
      'database connection error',
    );
  });
  return { db: drizzle(pool, { schema }), pool };
}

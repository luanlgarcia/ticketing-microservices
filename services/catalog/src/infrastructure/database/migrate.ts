import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Client } from 'pg';
import { sql } from 'drizzle-orm';
import {
  ConfigValidationError,
  MigrateEnv,
  OutputStream,
  validateEnv,
  writeConfigError,
} from '../config/env';
import { createLogger } from '../observability/logger.module';

// Chave arbitrária e fixa do advisory lock: duas execuções simultâneas se enfileiram.
const MIGRATION_LOCK_KEY = 1_001_001;

// services/catalog/drizzle, tanto a partir de src/ (testes) quanto de dist/ (imagem).
const DEFAULT_MIGRATIONS_FOLDER = path.resolve(__dirname, '../../../drizzle');

export async function runMigrations(
  databaseUrl: string,
  migrationsFolder = DEFAULT_MIGRATIONS_FOLDER,
): Promise<void> {
  // Uma única conexão: o advisory lock é da sessão, e o migrator precisa rodar nela.
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  const db = drizzle(client);
  try {
    await db.execute(sql`select pg_advisory_lock(${MIGRATION_LOCK_KEY})`);
    await migrate(db, { migrationsFolder });
  } finally {
    try {
      await db.execute(sql`select pg_advisory_unlock(${MIGRATION_LOCK_KEY})`);
    } finally {
      await client.end();
    }
  }
}

export async function runMigrateCommand(
  env: Record<string, unknown>,
  stream: OutputStream = process.stdout,
): Promise<number> {
  let config: MigrateEnv;
  try {
    config = validateEnv(MigrateEnv, env);
  } catch (error) {
    if (error instanceof ConfigValidationError) {
      writeConfigError(error, stream);
      return 1;
    }
    throw error;
  }

  const logger = createLogger(config.LOG_LEVEL, stream);
  // Nenhuma linha leva DATABASE_URL: ela contém a senha do banco.
  logger.info('applying migrations');
  try {
    await runMigrations(config.DATABASE_URL);
    logger.info('migrations applied');
    return 0;
  } catch (error) {
    logger.error({ err: error }, 'migrations failed');
    return 1;
  }
}

// Entrypoint do catalog-migrate: `node dist/infrastructure/database/migrate.js`.
if (require.main === module) {
  void runMigrateCommand(process.env).then((code) => {
    // exitCode, e não process.exit: deixa o stdout terminar de escrever antes de sair.
    process.exitCode = code;
  });
}

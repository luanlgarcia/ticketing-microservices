import {
  CatalogEnv,
  ConfigValidationError,
  formatConfigError,
  MigrateEnv,
  validateEnv,
  writeConfigError,
} from '../../../../src/infrastructure/config/env';

const VALID_ENV: Record<string, string> = {
  PORT: '3000',
  DATABASE_URL: 'postgres://catalog:db-password-123@catalog-db:5432/catalog',
  RABBITMQ_URL: 'amqp://catalog:broker-password-456@rabbitmq:5672',
  ORGANIZER_API_KEY: 'organizer-key-with-at-least-32-chars',
  LOG_LEVEL: 'info',
};

function configErrorOf(run: () => unknown): ConfigValidationError {
  try {
    run();
  } catch (error) {
    if (error instanceof ConfigValidationError) {
      return error;
    }
    throw error;
  }
  throw new Error('Era esperado um ConfigValidationError');
}

describe('Service environment', () => {
  it('should be able to load a valid environment, converting PORT to a number', () => {
    const config = validateEnv(CatalogEnv, VALID_ENV);

    expect(config.PORT).toBe(3000);
    expect(config.ORGANIZER_API_KEY).toBe(VALID_ENV.ORGANIZER_API_KEY);
  });

  it.each(Object.keys(VALID_ENV))('should not be able to start without %s', (variable) => {
    const env = { ...VALID_ENV, [variable]: undefined };

    const error = configErrorOf(() => validateEnv(CatalogEnv, env));

    expect(error.problems).toEqual([{ variable, reason: 'is required' }]);
  });

  it.each([
    ['PORT', '70000'],
    ['PORT', 'porta-invalida'],
    ['DATABASE_URL', 'mysql://catalog:db-secret-789@catalog-db/catalog'],
    ['DATABASE_URL', 'banco-sem-url'],
    ['RABBITMQ_URL', 'http://catalog:broker-secret-012@rabbitmq'],
    ['ORGANIZER_API_KEY', 'curta-demais'],
    ['LOG_LEVEL', 'verbose-demais'],
  ])('should reject %s set to %s without leaking the value', (variable, value) => {
    const error = configErrorOf(() => validateEnv(CatalogEnv, { ...VALID_ENV, [variable]: value }));
    const line = formatConfigError(error);

    expect(error.problems).toHaveLength(1);
    expect(error.problems[0].variable).toBe(variable);
    expect(error.problems[0].reason).not.toBe('is required');
    expect(line).toContain(variable);
    expect(error.message).not.toContain(value);
    expect(line).not.toContain(value);
  });
});

describe('Migration environment', () => {
  const migrateEnv = { DATABASE_URL: VALID_ENV.DATABASE_URL, LOG_LEVEL: 'warn' };

  it('should require only DATABASE_URL and LOG_LEVEL', () => {
    expect(validateEnv(MigrateEnv, migrateEnv)).toMatchObject(migrateEnv);
  });

  it('should not be enough to start the service', () => {
    const error = configErrorOf(() => validateEnv(CatalogEnv, migrateEnv));

    expect(error.problems.map(({ variable }) => variable).sort()).toEqual([
      'ORGANIZER_API_KEY',
      'PORT',
      'RABBITMQ_URL',
    ]);
  });

  it('should not be able to migrate without DATABASE_URL', () => {
    const error = configErrorOf(() => validateEnv(MigrateEnv, { LOG_LEVEL: 'info' }));

    expect(error.problems).toEqual([{ variable: 'DATABASE_URL', reason: 'is required' }]);
  });
});

describe('Configuration error log line', () => {
  const error = new ConfigValidationError([
    { variable: 'ORGANIZER_API_KEY', reason: 'must have at least 32 characters' },
  ]);

  it('should be JSON with time, level, service and msg', () => {
    const line = JSON.parse(formatConfigError(error));

    expect(new Date(line.time).toISOString()).toBe(line.time);
    expect(line).toMatchObject({ level: 'fatal', service: 'catalog' });
    expect(line.msg).toContain('ORGANIZER_API_KEY must have at least 32 characters');
  });

  it('should be written to the given stream', () => {
    const written: string[] = [];

    writeConfigError(error, { write: (chunk: string) => written.push(chunk) });

    expect(written).toHaveLength(1);
    expect(written[0].endsWith('\n')).toBe(true);
    expect(JSON.parse(written[0]).problems).toEqual(error.problems);
  });
});

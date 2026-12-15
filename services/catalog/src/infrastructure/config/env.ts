import { plainToInstance, Transform, type ClassConstructor } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsUrl,
  Max,
  Min,
  MinLength,
  validateSync,
  type ValidationError,
} from 'class-validator';

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

// Cada variável tem só dois motivos possíveis: ausente, ou o seu motivo próprio.
// Nenhuma mensagem usa o valor recebido, para não expor chave nem senha.
const REQUIRED = 'is required';

// Variáveis do catalog-migrate.
export class MigrateEnv {
  @IsNotEmpty({ message: REQUIRED })
  @IsUrl(
    { protocols: ['postgres'], require_protocol: true, require_tld: false },
    { message: 'must be a postgres:// URL' },
  )
  DATABASE_URL!: string;

  @IsNotEmpty({ message: REQUIRED })
  @IsIn(LOG_LEVELS, { message: `must be one of ${LOG_LEVELS.join(', ')}` })
  LOG_LEVEL!: LogLevel;
}

// Variáveis do serviço: as do migrate e mais estas.
export class CatalogEnv extends MigrateEnv {
  @IsNotEmpty({ message: REQUIRED })
  @Transform(({ value }) =>
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value,
  )
  @IsInt({ message: 'must be an integer between 1 and 65535' })
  @Min(1, { message: 'must be an integer between 1 and 65535' })
  @Max(65535, { message: 'must be an integer between 1 and 65535' })
  PORT!: number;

  @IsNotEmpty({ message: REQUIRED })
  @IsUrl(
    { protocols: ['amqp'], require_protocol: true, require_tld: false },
    { message: 'must be an amqp:// URL' },
  )
  RABBITMQ_URL!: string;

  @IsNotEmpty({ message: REQUIRED })
  @MinLength(32, { message: 'must have at least 32 characters' })
  ORGANIZER_API_KEY!: string;
}

export interface ConfigProblem {
  variable: string;
  reason: string;
}

export class ConfigValidationError extends Error {
  constructor(readonly problems: ConfigProblem[]) {
    super(
      `Invalid configuration: ${problems.map(({ variable, reason }) => `${variable} ${reason}`).join('; ')}`,
    );
    this.name = 'ConfigValidationError';
  }
}

function toProblem(error: ValidationError): ConfigProblem {
  const constraints = error.constraints ?? {};
  const reason = constraints.isNotEmpty ?? Object.values(constraints)[0] ?? 'is invalid';
  return { variable: error.property, reason };
}

// Usada no boot, no catalog-migrate e no ConfigModule.forRoot({ validate }).
export function validateEnv<T extends object>(
  schema: ClassConstructor<T>,
  env: Record<string, unknown>,
): T {
  const config = plainToInstance(schema, env);
  const errors = validateSync(config);
  if (errors.length > 0) {
    throw new ConfigValidationError(errors.map(toProblem));
  }
  return config;
}

export interface OutputStream {
  write(chunk: string): unknown;
}

// A falha de configuração acontece antes de existir logger, mas sai no mesmo formato.
export function formatConfigError(error: ConfigValidationError): string {
  return JSON.stringify({
    time: new Date().toISOString(),
    level: 'fatal',
    service: 'catalog',
    msg: error.message,
    problems: error.problems,
  });
}

export function writeConfigError(
  error: ConfigValidationError,
  stream: OutputStream = process.stdout,
): void {
  stream.write(`${formatConfigError(error)}\n`);
}

import { DestinationStream, LoggerOptions, pino } from "pino";
import { CatalogEnv, LogLevel } from "../config/env";
import { CorrelationContext } from "./correlation-context";
import { DynamicModule } from "@nestjs/common";
import { LoggerModule } from "nestjs-pino";
import { ConfigService } from "@nestjs/config";


// Formato comum de toda linha: time ISO, level em texto, service, msg e correlationId.
function baseOptions(level: LogLevel): LoggerOptions{
    return {
        level,
        base: { service: 'catalog'},
        timestamp: pino.stdTimeFunctions.isoTime,
        formatters: {
            level: (label) => ({ level: label}),
        },
        // Única origem do correlationId: assim ele nunca aparece duas vezes na mesma linha.
        mixin: () => {
            const correlationId = CorrelationContext.get();
            return correlationId ? { correlationId } : {}
        },
        // Segunda barreira: os serializers abaixo já não registram headers.
        redact: {
            paths: ['req.headers["x-api-key"]', 'req.headers.authorization', 'headers["x-api-key"]', 'headers.authorization'],
            censor: '[REDACTED]',
        }

    }
}

// Logger fora do Nest: boot, catalog-migrate e testes.
export function createLogger(level: LogLevel, stream: DestinationStream = process.stdout): pino.Logger {
    return pino(baseOptions(level), stream)
}

function pathWithoutQuery(url: string | undefined): string {
    return (url ?? '').split('?')[0]
}

export function createLoggerModule(stream: DestinationStream = process.stdout): DynamicModule{
    return LoggerModule.forRootAsync({
        inject: [ConfigService],
        useFactory: (config: ConfigService<CatalogEnv, true>) => ({
            pinoHttp: [
                {
                ...baseOptions(config.get('LOG_LEVEL', {infer: true})),
                // Linha de acesso: só método, caminho sem query, status e duração.
                serializers: {
                    req: (req: {method: string; url: string}) => ({ method: req.method, path: pathWithoutQuery(req.url)}),
                    res: (res: {statusCode: number}) => ({ statusCode: res.statusCode}),
                },
                // Num 5xx, o pino-http juntaria um `err` genérico à linha de acesso; o erro real
                // é registrado pelo filtro de exceções.
                customErrorObject: (_req, _res, _error, value: { res: unknown; responseTime: number }) =>({
                    res: value.res,
                    responseTime: value.responseTime
                })
            },
            stream,
        ]
        })
    })
}
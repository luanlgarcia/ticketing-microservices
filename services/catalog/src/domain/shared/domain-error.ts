// Espelha o schema ErrorDetail de contracts/catalog-http.openapi.yaml.

export interface ErrorDetail {
    reason: string;
    field?: string;
    currentStatus?: string;
    lotIds?: string[];
    committed?: number;
}

export abstract class DomainError extends Error {
    abstract readonly code: string;
    readonly details: ErrorDetail[];

    protected constructor(message: string, details: ErrorDetail[] = []) {
        super(message);
        this.name = new.target.name;
        this.details = details;
    }
}


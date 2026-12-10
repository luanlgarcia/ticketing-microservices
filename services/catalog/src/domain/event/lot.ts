
export interface LotProps {
    id: string;
    eventId: string;
    name: string;
    priceCents: number;
    totalQuantity: number;
    reserved: number;
    sold: number;
    salesStartAt: Date;
    salesEndAt: Date;
}

export class Lot{
    // Não é readonly: a alteração de lote (T069) troca o estado inteiro.
    private constructor(private props: LotProps) {}

    // Reconstrói a partir do banco, sem revalidar: o que foi gravado já passou pelas regras.
    static rehydrate(props: LotProps): Lot {
        return new Lot({ ...props });
    }

    get id(): string {
        return this.props.id;
    }

    get eventId(): string {
        return this.props.eventId;
    }

    get name(): string {
        return this.props.name;
    }

    get priceCents(): number {
        return this.props.priceCents;
    }

    get totalQuantity(): number {
        return this.props.totalQuantity;
    }

    get reserved(): number {
        return this.props.reserved;
    }

    get sold(): number {
        return this.props.sold;
    }

    get salesStartAt(): Date {
        return this.props.salesStartAt;
    }

    get salesEndAt(): Date {
        return this.props.salesEndAt;
    }
}
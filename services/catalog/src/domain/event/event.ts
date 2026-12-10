import { EventStatus } from "./event-status";
import { Lot } from "./lot";


export interface EventProps {
    id: string;
    name: string;
    description: string | null;
    venue: string;
    startAt: Date;
    status: EventStatus;
}

export interface RehydrateEventProps extends EventProps {
    lots: readonly Lot[];
    // Só os testes do repositório passam este campo, enquanto removeLot (T069) não existe.
    removedLotIds?: readonly string[];
}

export class Event {
    private constructor(
        private props: EventProps,
        private lotList: Lot[],
        private readonly removed: string[],
    ) {}

    // Reconstrói a partir do banco, sem revalidar: o que foi gravado já passou pelas regras.
    static rehydrate({ lots, removedLotIds = [], ...props }: RehydrateEventProps): Event {
        return new Event({ ...props }, [...lots], [...removedLotIds]);
    }

    get id(): string {
        return this.props.id;
    }

    get name(): string {
        return this.props.name;
    }

    get description(): string | null {
        return this.props.description;
    }

    get venue(): string {
        return this.props.venue;
    }

    get startAt(): Date {
        return this.props.startAt;
    }

    get status(): EventStatus {
        return this.props.status;
    }

    get lots(): readonly Lot[] {
        return this.lotList;
    }

    // Ids dos lotes que removeLot tirou do agregado; o repositório apaga essas linhas no save.
    get removedLotIds(): readonly string[] {
        return this.removed;
    }

}
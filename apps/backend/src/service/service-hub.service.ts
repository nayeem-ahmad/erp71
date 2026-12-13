import { Injectable } from '@nestjs/common';

export interface ServiceHubSummary {
    open: number;
    assigned: number;
    inProgress: number;
    awaitingBill: number;
    closedToday: number;
}

@Injectable()
export class ServiceHubService {
    summary(_tenantId: string, _storeId?: string): ServiceHubSummary {
        return { open: 0, assigned: 0, inProgress: 0, awaitingBill: 0, closedToday: 0 };
    }
}

import { Injectable } from '@nestjs/common';
import { TenantContext } from '../database/tenant.decorator';
import { WorkOrdersService, ServiceHubSummary } from './work-orders.service';

export type { ServiceHubSummary };

@Injectable()
export class ServiceHubService {
    constructor(private readonly workOrders: WorkOrdersService) {}

    summary(tenant: TenantContext, storeId?: string): Promise<ServiceHubSummary> {
        return this.workOrders.summary(tenant, storeId);
    }
}

import { Controller, Get, Query, UseGuards, UseInterceptors } from '@nestjs/common';
import { StorePermission } from '@erp71/shared-types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TenantInterceptor } from '../database/tenant.interceptor';
import { Tenant, TenantContext } from '../database/tenant.decorator';
import { SubscriptionAccessGuard } from '../auth/subscription-access.guard';
import { RequiresFeature } from '../auth/subscription-access.decorator';
import { PlatformFeatureGuard } from '../platform-settings/platform-feature.guard';
import { RequiresPlatformFeature } from '../platform-settings/platform-feature.decorator';
import { StorePermissionGuard } from '../auth/store-permission.guard';
import { RequireAnyStorePermission } from '../auth/store-permission.decorator';
import { BranchScopeService } from '../database/branch-scope.service';
import { SERVICE_ANY } from '../auth/permission-sets';
import { ServiceHubService } from './service-hub.service';
import { WorkOrdersService } from './work-orders.service';

const ASSIGN_JOB = 'ASSIGN_SERVICE_JOB' as StorePermission;

@Controller('service')
@UseGuards(JwtAuthGuard, StorePermissionGuard, SubscriptionAccessGuard, PlatformFeatureGuard)
@RequiresFeature('premiumService')
@RequiresPlatformFeature('service')
@UseInterceptors(TenantInterceptor)
export class ServiceHubController {
    constructor(
        private readonly hub: ServiceHubService,
        private readonly workOrders: WorkOrdersService,
        private readonly branchScope: BranchScopeService,
    ) {}

    @RequireAnyStorePermission(...SERVICE_ANY)
    @Get()
    summary(
        @Tenant() tenant: TenantContext,
        @Query('storeId') storeId?: string,
    ) {
        return this.hub.summary(tenant, storeId);
    }

    @RequireAnyStorePermission(ASSIGN_JOB)
    @Get('technicians')
    async technicians(
        @Tenant() tenant: TenantContext,
        @Query('storeId') storeId?: string,
    ) {
        const resolved = await this.branchScope.resolveStoreId(tenant, storeId, {
            permissions: [ASSIGN_JOB],
        });
        return this.workOrders.listTechnicians(tenant, resolved ?? tenant.storeId);
    }
}

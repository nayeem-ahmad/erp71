import { Controller, Get, Query, UseGuards, UseInterceptors } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TenantInterceptor } from '../database/tenant.interceptor';
import { Tenant, TenantContext } from '../database/tenant.decorator';
import { SubscriptionAccessGuard } from '../auth/subscription-access.guard';
import { RequiresFeature } from '../auth/subscription-access.decorator';
import { PlatformFeatureGuard } from '../platform-settings/platform-feature.guard';
import { RequiresPlatformFeature } from '../platform-settings/platform-feature.decorator';
import { StorePermissionGuard } from '../auth/store-permission.guard';
import { RequireAnyStorePermission } from '../auth/store-permission.decorator';
import { SERVICE_ANY } from '../auth/permission-sets';
import { ServiceHubService } from './service-hub.service';

@Controller('service')
@UseGuards(JwtAuthGuard, StorePermissionGuard, SubscriptionAccessGuard, PlatformFeatureGuard)
@RequiresFeature('premiumService')
@RequiresPlatformFeature('service')
@UseInterceptors(TenantInterceptor)
export class ServiceHubController {
    constructor(private readonly hub: ServiceHubService) {}

    @RequireAnyStorePermission(...SERVICE_ANY)
    @Get()
    summary(
        @Tenant() tenant: TenantContext,
        @Query('storeId') storeId?: string,
    ) {
        return this.hub.summary(tenant.tenantId, storeId);
    }
}

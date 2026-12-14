import { Body, Controller, Param, Post, UseGuards, UseInterceptors } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TenantInterceptor } from '../database/tenant.interceptor';
import { Tenant, TenantContext } from '../database/tenant.decorator';
import { SubscriptionAccessGuard } from '../auth/subscription-access.guard';
import { RequiresFeature } from '../auth/subscription-access.decorator';
import { PlatformFeatureGuard } from '../platform-settings/platform-feature.guard';
import { RequiresPlatformFeature } from '../platform-settings/platform-feature.decorator';
import { StorePermissionGuard } from '../auth/store-permission.guard';
import { RequireAnyStorePermission } from '../auth/store-permission.decorator';
import { SERVICE_TECH, SERVICE_WRITE } from '../auth/permission-sets';
import { SparesService } from './spares.service';
import { IssueSparesDto, ReturnSparesDto } from './spares.dto';

@Controller('service/work-orders')
@UseGuards(JwtAuthGuard, StorePermissionGuard, SubscriptionAccessGuard, PlatformFeatureGuard)
@RequiresFeature('premiumService')
@RequiresPlatformFeature('service')
@UseInterceptors(TenantInterceptor)
export class SparesController {
    constructor(private readonly spares: SparesService) {}

    @RequireAnyStorePermission(...SERVICE_TECH, ...SERVICE_WRITE)
    @Post(':id/spares')
    issue(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Body() dto: IssueSparesDto,
    ) {
        return this.spares.issue(tenant, id, dto);
    }

    @RequireAnyStorePermission(...SERVICE_TECH, ...SERVICE_WRITE)
    @Post(':id/spares/:issueId/return')
    returnIssue(
        @Tenant() tenant: TenantContext,
        @Param('id') id: string,
        @Param('issueId') issueId: string,
        @Body() dto: ReturnSparesDto,
    ) {
        return this.spares.returnIssue(tenant, id, issueId, dto);
    }
}

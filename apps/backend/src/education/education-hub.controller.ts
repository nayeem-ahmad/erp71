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
import { BranchScopeService } from '../database/branch-scope.service';
import { EDUCATION_ANY } from '../auth/permission-sets';
import { loadAssignmentScope } from './education-access';
import { DatabaseService } from '../database/database.service';
import { EducationHubService } from './education-hub.service';

@Controller('education')
@UseGuards(JwtAuthGuard, StorePermissionGuard, SubscriptionAccessGuard, PlatformFeatureGuard)
@RequiresFeature('premiumEducation')
@RequiresPlatformFeature('education')
@UseInterceptors(TenantInterceptor)
export class EducationHubController {
    constructor(
        private readonly hub: EducationHubService,
        private readonly branchScope: BranchScopeService,
        private readonly db: DatabaseService,
    ) {}

    @RequireAnyStorePermission(...EDUCATION_ANY)
    @Get()
    async summary(@Tenant() tenant: TenantContext, @Query('storeId') storeId?: string) {
        const scope = await loadAssignmentScope(this.db, tenant);
        const resolved = scope.scoped
            ? undefined
            : await this.branchScope.resolveStoreId(tenant, storeId, { permissions: EDUCATION_ANY });
        return this.hub.summary(tenant, resolved);
    }
}

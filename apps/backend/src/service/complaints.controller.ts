import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, UseGuards, UseInterceptors } from '@nestjs/common';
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
import { SERVICE_READ, SERVICE_ANY } from '../auth/permission-sets';
import { StorePermission } from '@erp71/shared-types';
import { ComplaintsService } from './complaints.service';
import { CreateComplaintDto, ListComplaintsQueryDto } from './complaints.dto';

@Controller('service/complaints')
@UseGuards(JwtAuthGuard, StorePermissionGuard, SubscriptionAccessGuard, PlatformFeatureGuard)
@RequiresFeature('premiumService')
@RequiresPlatformFeature('service')
@UseInterceptors(TenantInterceptor)
export class ComplaintsController {
    constructor(
        private readonly complaints: ComplaintsService,
        private readonly branchScope: BranchScopeService,
    ) {}

    @RequireAnyStorePermission(StorePermission.CREATE_SERVICE_JOB)
    @Post()
    @HttpCode(HttpStatus.CREATED)
    create(@Tenant() tenant: TenantContext, @Body() dto: CreateComplaintDto) {
        return this.complaints.create(tenant, dto);
    }

    @RequireAnyStorePermission(...SERVICE_READ, ...SERVICE_ANY)
    @Get()
    async findAll(@Tenant() tenant: TenantContext, @Query() query: ListComplaintsQueryDto) {
        const storeId = await this.branchScope.resolveStoreId(tenant, query.storeId, {
            permissions: SERVICE_ANY,
        });
        return this.complaints.findAll(tenant, query, storeId);
    }

    @RequireAnyStorePermission(...SERVICE_READ, ...SERVICE_ANY)
    @Get(':id')
    findOne(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.complaints.findOne(tenant, id);
    }
}

import { Body, Controller, Get, Param, Post, Query, UseGuards, UseInterceptors } from '@nestjs/common';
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
import { EDUCATION_FEES_COLLECT, EDUCATION_FEES_READ } from '../auth/permission-sets';
import { FeesService } from './fees.service';
import {
    AdhocChargeDto,
    CollectFeesDto,
    DueSmsDto,
    IssueFeesDto,
    ListChargesQueryDto,
    ListReceiptsQueryDto,
} from './fees.dto';

@Controller('education')
@UseGuards(JwtAuthGuard, StorePermissionGuard, SubscriptionAccessGuard, PlatformFeatureGuard)
@RequiresFeature('premiumEducation')
@RequiresPlatformFeature('education')
@UseInterceptors(TenantInterceptor)
export class FeesController {
    constructor(
        private readonly fees: FeesService,
        private readonly branchScope: BranchScopeService,
    ) {}

    @RequireAnyStorePermission(...EDUCATION_FEES_READ)
    @Get('fees/charges')
    async listCharges(@Tenant() tenant: TenantContext, @Query() query: ListChargesQueryDto) {
        const storeId = await this.branchScope.resolveStoreId(tenant, query.storeId, {
            permissions: EDUCATION_FEES_READ,
        });
        return this.fees.listCharges(tenant, query, storeId);
    }

    @RequireAnyStorePermission(...EDUCATION_FEES_COLLECT)
    @Post('fees/issue')
    issue(@Tenant() tenant: TenantContext, @Body() dto: IssueFeesDto) {
        return this.fees.issue(tenant, dto);
    }

    @RequireAnyStorePermission(...EDUCATION_FEES_COLLECT)
    @Post('fees/charges')
    createCharge(@Tenant() tenant: TenantContext, @Body() dto: AdhocChargeDto) {
        return this.fees.createAdhoc(tenant, dto);
    }

    @RequireAnyStorePermission(...EDUCATION_FEES_COLLECT)
    @Post('fees/collect')
    collect(@Tenant() tenant: TenantContext, @Body() dto: CollectFeesDto) {
        return this.fees.collect(tenant, dto);
    }

    @RequireAnyStorePermission(...EDUCATION_FEES_READ)
    @Get('fees/receipts')
    async listReceipts(@Tenant() tenant: TenantContext, @Query() query: ListReceiptsQueryDto) {
        const storeId = await this.branchScope.resolveStoreId(tenant, query.storeId, {
            permissions: EDUCATION_FEES_READ,
        });
        return this.fees.listReceipts(tenant, query, storeId);
    }

    @RequireAnyStorePermission(StorePermission.WAIVE_EDUCATION_FEE)
    @Post('fees/charges/:id/waive')
    waive(@Tenant() tenant: TenantContext, @Param('id') id: string) {
        return this.fees.waive(tenant, id);
    }

    @RequireAnyStorePermission(...EDUCATION_FEES_COLLECT)
    @Post('fees/due-sms')
    dueSms(@Tenant() tenant: TenantContext, @Body() dto: DueSmsDto) {
        return this.fees.dueSms(tenant, dto.chargeIds);
    }
}
